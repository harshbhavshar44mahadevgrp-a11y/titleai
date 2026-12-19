-- TITLEMATRIX.AI — report detail, stored documents, versions and free revisions.
-- Safe to run more than once. Run after 20261218235900_app_tables.sql and 20261219000000_auth_usage.sql.
--
-- Sized for the Supabase FREE plan (500 MB database, 1 GB file storage):
--   * uploaded files live in Storage, not in tables; an identical file is stored once (path = its hash);
--   * each user may hold at most 200 MB of files (change user_storage_limit() below to raise it);
--   * each report keeps its last 5 versions (pruned by the server);
--   * what was READ from a document is kept as text (a few KB), so an unchanged document is never
--     sent to the AI model again when a report is re-generated.

-- ── reports: one row per case; it always shows the latest version ──────────────────────
alter table public.reports add column if not exists version    integer     not null default 1;
alter table public.reports add column if not exists summary    jsonb;        -- verdict, the five checks, conditions
alter table public.reports add column if not exists form       jsonb;        -- the case details the user typed
alter table public.reports add column if not exists updated_at timestamptz not null default now();

-- ── every version of a report (the last 5 are kept) ────────────────────────────────────
create table if not exists public.report_versions (
    id          uuid primary key default gen_random_uuid(),
    report_id   uuid not null references public.reports(id) on delete cascade,
    user_id     uuid not null references auth.users(id) on delete cascade,
    version     integer not null,
    verdict     text,
    summary     jsonb,
    report_html text,
    usage       jsonb,                          -- AI tokens this version cost
    created_at  timestamptz not null default now(),
    unique (report_id, version)
);
alter table public.report_versions enable row level security;
drop policy if exists "read own report versions" on public.report_versions;
create policy "read own report versions" on public.report_versions for select to authenticated using (auth.uid() = user_id);

-- ── the documents behind a report ──────────────────────────────────────────────────────
create table if not exists public.report_documents (
    id            uuid primary key default gen_random_uuid(),
    report_id     uuid not null references public.reports(id) on delete cascade,
    user_id       uuid not null references auth.users(id) on delete cascade,
    name          text not null,
    kind          text not null,               -- the document type the user chose (ec, revenue, sale_deed …)
    reader        text not null,               -- which reader it went to (ec, revenue, release, auto)
    pages         integer,
    size_bytes    bigint,
    sha256        text,
    storage_path  text,                        -- null = the file itself could not be stored
    facts         jsonb,                       -- what was read from it; reused when the report is re-generated
    created_at    timestamptz not null default now()
);
create index if not exists report_documents_report_idx on public.report_documents (report_id);
create index if not exists report_documents_user_path_idx on public.report_documents (user_id, storage_path);
alter table public.report_documents enable row level security;
drop policy if exists "read own report documents" on public.report_documents;
create policy "read own report documents" on public.report_documents for select to authenticated using (auth.uid() = user_id);
-- No insert/update/delete policies on either table: rows are written by the server only.

-- ── file storage: a private bucket, one folder per user ────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 52428800)          -- 50 MB per file (the free plan's ceiling)
on conflict (id) do update set public = false, file_size_limit = 52428800;

create or replace function public.user_storage_limit() returns bigint
language sql immutable as $$ select 209715200::bigint $$;   -- 200 MB per user

-- How much the caller already stores. SECURITY DEFINER so the storage policy below can call it.
create or replace function public.user_storage_bytes() returns bigint
language sql stable security definer set search_path = '' as $$
    select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint
    from storage.objects o
    where o.bucket_id = 'documents' and (storage.foldername(o.name))[1] = auth.uid()::text
$$;
revoke all on function public.user_storage_bytes() from public, anon;
grant execute on function public.user_storage_bytes() to authenticated;

drop policy if exists "documents: read own"   on storage.objects;
drop policy if exists "documents: add own"    on storage.objects;
drop policy if exists "documents: delete own" on storage.objects;
create policy "documents: read own" on storage.objects for select to authenticated
    using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documents: add own" on storage.objects for insert to authenticated
    with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text
                and public.user_storage_bytes() < public.user_storage_limit());
create policy "documents: delete own" on storage.objects for delete to authenticated
    using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- ── free revisions: re-generating an existing report does not use the quota ────────────
alter table public.report_runs add column if not exists report_id uuid references public.reports(id) on delete set null;

-- The old no-argument version must go first, or a call without arguments would be ambiguous.
drop function if exists public.start_report_run();
create or replace function public.start_report_run(p_report uuid default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    done integer;
    started integer;
    revisions integer;
    rid uuid;
begin
    if uid is null then raise exception 'not_authenticated'; end if;
    perform pg_advisory_xact_lock(hashtext(uid::text));

    if p_report is not null then
        -- A revision of the caller's own report: free, but capped so one free report cannot be
        -- turned into unlimited new ones by swapping every document.
        if not exists (select 1 from public.reports r where r.id = p_report and r.user_id = uid) then
            raise exception 'report_not_found';
        end if;
        if not public.is_app_admin() then
            select count(*) into revisions from public.report_runs where user_id = uid and report_id = p_report;
            if revisions >= 20 then raise exception 'revision_limit'; end if;
        end if;
        insert into public.report_runs (user_id, report_id) values (uid, p_report) returning id into rid;
        return rid;
    end if;

    if not public.is_app_admin() then
        select count(*) filter (where completed), count(*) into done, started
        from public.report_runs where user_id = uid and report_id is null;
        if done >= 1 or started >= 3 then raise exception 'quota_exceeded'; end if;
    end if;
    insert into public.report_runs (user_id) values (uid) returning id into rid;
    return rid;
end $$;
revoke all on function public.start_report_run(uuid) from public, anon;
grant execute on function public.start_report_run(uuid) to authenticated;

-- The quota counts NEW reports only (revisions carry a report_id).
create or replace function public.report_quota() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    adm boolean;
    done integer;
    started integer;
begin
    if uid is null then raise exception 'not_authenticated'; end if;
    adm := public.is_app_admin();
    select count(*) filter (where completed), count(*) into done, started
    from public.report_runs where user_id = uid and report_id is null;
    return json_build_object(
        'is_admin', adm,
        'reports_used', done,
        'runs_started', started,
        'free_limit', 1,
        'can_start', adm or (done < 1 and started < 3),
        'storage_used', public.user_storage_bytes(),
        'storage_limit', public.user_storage_limit()
    );
end $$;
