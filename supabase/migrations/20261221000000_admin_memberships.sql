-- TITLEMATRIX.AI — the admin panel: memberships, prepaid report packs, editable prices, per-customer
-- AI models, and a log of every admin action. Safe to run more than once.
-- Run after 20261220000000_cases_documents_versions.sql.
--
-- How a customer's allowance works (there is no payment gateway, so admins sell packs by hand):
--   allowance = 1 free report + every prepaid pack an admin has added (report_packs.reports)
--   a NEW report may start while (completed new reports) < allowance and the account is not
--   suspended. Revisions stay free (capped at 20 per report, as before). Admins are unlimited.
-- Customers can READ their own membership and packs; only the server (service role, after the
-- is_app_admin() check in app/api/admin) writes them.

-- ── one membership per customer ───────────────────────────────────────────────────────
create table if not exists public.memberships (
    user_id      uuid primary key references auth.users(id) on delete cascade,
    plan_name    text,                         -- a price_tiers.name; null = no plan yet
    suspended    boolean not null default false,
    read_model   text,                         -- null = the server default (TITLE_READ_MODEL)
    write_model  text,                         -- null = the server default (TITLE_WRITE_MODEL)
    scan_model   text,                         -- null = the server default (TITLE_SCAN_MODEL)
    note         text,
    updated_at   timestamptz not null default now(),
    updated_by   text
);
alter table public.memberships enable row level security;
drop policy if exists "read own membership" on public.memberships;
create policy "read own membership" on public.memberships for select to authenticated using (auth.uid() = user_id);

-- Plans given before this migration (user_plans, the latest per customer) carry over.
insert into public.memberships (user_id, plan_name)
select distinct on (user_id) user_id, plan_name from public.user_plans order by user_id, created_at desc
on conflict (user_id) do nothing;

-- ── prepaid packs: each sale (or correction) an admin records ─────────────────────────
create table if not exists public.report_packs (
    id               uuid primary key default gen_random_uuid(),
    user_id          uuid not null references auth.users(id) on delete cascade,
    reports          integer not null check (reports <> 0),   -- negative = a correction
    price_per_report integer not null default 0 check (price_per_report >= 0),
    plan_name        text,
    note             text,
    created_at       timestamptz not null default now(),
    created_by       text
);
create index if not exists report_packs_user_idx on public.report_packs (user_id, created_at desc);
alter table public.report_packs enable row level security;
drop policy if exists "read own packs" on public.report_packs;
create policy "read own packs" on public.report_packs for select to authenticated using (auth.uid() = user_id);

-- ── the price list, editable from the admin panel ─────────────────────────────────────
create table if not exists public.price_tiers (
    name        text primary key,
    range_label text not null,
    price       integer not null check (price >= 0),
    includes    text not null default '',
    sort        integer not null default 0,
    updated_at  timestamptz not null default now()
);
alter table public.price_tiers enable row level security;
drop policy if exists "anyone reads prices" on public.price_tiers;
create policy "anyone reads prices" on public.price_tiers for select to anon, authenticated using (true);
insert into public.price_tiers (name, range_label, price, includes, sort) values
    ('Starter',         '1 – 100',   999, 'All five case types · print or save as PDF · email support', 1),
    ('Professional',    '101 – 200', 899, 'Everything in Starter · priority support · report history', 2),
    ('Enterprise',      '201 – 500', 799, 'Everything in Professional · dedicated support · custom letterhead', 3),
    ('High enterprise', '501 – 999', 699, 'Everything in Enterprise · dedicated manager · priority API access', 4)
on conflict (name) do nothing;

-- ── every admin action, kept ──────────────────────────────────────────────────────────
create table if not exists public.admin_log (
    id          bigserial primary key,
    at          timestamptz not null default now(),
    admin_email text,
    action      text not null,
    target      text,
    detail      jsonb
);
alter table public.admin_log enable row level security;
-- No policies on purpose: written and read only by the server with the service role.

-- ── allowance ─────────────────────────────────────────────────────────────────────────
create or replace function public.report_allowance(p_uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
    select 1 + coalesce((select sum(reports) from public.report_packs where user_id = p_uid), 0)::integer
$$;
revoke all on function public.report_allowance(uuid) from public, anon, authenticated;

create or replace function public.start_report_run(p_report uuid default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    adm boolean;
    done integer;
    started integer;
    allowed integer;
    revisions integer;
    rid uuid;
begin
    if uid is null then raise exception 'not_authenticated'; end if;
    perform pg_advisory_xact_lock(hashtext(uid::text));
    adm := public.is_app_admin();

    if not adm and exists (select 1 from public.memberships m where m.user_id = uid and m.suspended) then
        raise exception 'account_suspended';
    end if;

    if p_report is not null then
        -- A revision of the caller's own report: free, but capped.
        if not exists (select 1 from public.reports r where r.id = p_report and r.user_id = uid) then
            raise exception 'report_not_found';
        end if;
        if not adm then
            select count(*) into revisions from public.report_runs where user_id = uid and report_id = p_report;
            if revisions >= 20 then raise exception 'revision_limit'; end if;
        end if;
        insert into public.report_runs (user_id, report_id) values (uid, p_report) returning id into rid;
        return rid;
    end if;

    if not adm then
        select count(*) filter (where completed), count(*) into done, started
        from public.report_runs where user_id = uid and report_id is null;
        allowed := public.report_allowance(uid);
        -- runs that never finished are capped too, so abandoned runs cannot be used to scan for free
        if done >= allowed or (started - done) >= 3 + allowed then raise exception 'quota_exceeded'; end if;
    end if;
    insert into public.report_runs (user_id) values (uid) returning id into rid;
    return rid;
end $$;
revoke all on function public.start_report_run(uuid) from public, anon;
grant execute on function public.start_report_run(uuid) to authenticated;

create or replace function public.report_quota() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    adm boolean;
    done integer;
    started integer;
    allowed integer;
    m public.memberships;
begin
    if uid is null then raise exception 'not_authenticated'; end if;
    adm := public.is_app_admin();
    select count(*) filter (where completed), count(*) into done, started
    from public.report_runs where user_id = uid and report_id is null;
    allowed := public.report_allowance(uid);
    select * into m from public.memberships where user_id = uid;
    return json_build_object(
        'is_admin', adm,
        'reports_used', done,
        'runs_started', started,
        'free_limit', 1,
        'allowance', allowed,
        'remaining', greatest(allowed - done, 0),
        'plan_name', m.plan_name,
        'suspended', coalesce(m.suspended, false),
        'can_start', adm or (not coalesce(m.suspended, false) and done < allowed and (started - done) < 3 + allowed),
        'storage_used', public.user_storage_bytes(),
        'storage_limit', public.user_storage_limit()
    );
end $$;
revoke all on function public.report_quota() from public, anon;
grant execute on function public.report_quota() to authenticated;

-- ── roles ─────────────────────────────────────────────────────────────────────────────
insert into public.app_admins (email) values ('mayankravalworks@gmail.com') on conflict do nothing;
delete from public.app_admins where lower(email) = 'harshbhavshar44.mahadevgrp@gmail.com';
