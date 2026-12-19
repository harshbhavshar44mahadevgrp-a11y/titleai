-- TITLEMATRIX.AI — sign-in, admins and report quota.
-- Run once in Supabase: Dashboard -> SQL Editor -> paste this file -> Run.
--
-- Rules enforced here, in the database, so nothing in the browser can get around them:
--   * an ADMIN (email listed in public.app_admins, email confirmed) can run unlimited reports;
--   * any other signed-in user gets ONE completed report. A run that fails before the report is
--     written does not count, but at most 3 runs may be started in total, so failed or abandoned
--     runs cannot be used to keep scanning for free;
--   * every scan request belongs to a run: it must be the caller's own run, still open, started
--     within the last 60 minutes, and under the run's request ceiling.
-- Users can READ their own runs and nothing else. Rows change only through the functions below.

-- ── admins ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.app_admins (
    email text primary key
);
alter table public.app_admins enable row level security;
-- No policies on purpose: the list can be read or changed only from the SQL editor / service role.

-- ── one row per report run ─────────────────────────────────────────────────────────────
create table if not exists public.report_runs (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references auth.users(id) on delete cascade,
    started_at  timestamptz not null default now(),
    closed_at   timestamptz,                 -- set when the final report request starts
    completed   boolean not null default false, -- set only after a report was produced
    calls       integer not null default 0
);
create index if not exists report_runs_user_idx on public.report_runs (user_id);
alter table public.report_runs enable row level security;
drop policy if exists "read own runs" on public.report_runs;
create policy "read own runs" on public.report_runs for select to authenticated using (auth.uid() = user_id);

-- ── helpers ────────────────────────────────────────────────────────────────────────────
-- Admin = an email in app_admins whose address the auth server has confirmed (Google sign-in
-- confirms it). Read from auth.users, not from the token's user_metadata, which a user can edit.
create or replace function public.is_app_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1
        from auth.users u
        join public.app_admins a on lower(a.email) = lower(u.email)
        where u.id = auth.uid() and u.email_confirmed_at is not null
    )
$$;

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
    from public.report_runs where user_id = uid;
    return json_build_object(
        'is_admin', adm,
        'reports_used', done,
        'runs_started', started,
        'free_limit', 1,
        'can_start', adm or (done < 1 and started < 3)
    );
end $$;

create or replace function public.start_report_run() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    done integer;
    started integer;
    rid uuid;
begin
    if uid is null then raise exception 'not_authenticated'; end if;
    -- One start at a time per user, so two tabs cannot both pass the check below.
    perform pg_advisory_xact_lock(hashtext(uid::text));
    if not public.is_app_admin() then
        select count(*) filter (where completed), count(*) into done, started
        from public.report_runs where user_id = uid;
        if done >= 1 or started >= 3 then raise exception 'quota_exceeded'; end if;
    end if;
    insert into public.report_runs (user_id) values (uid) returning id into rid;
    return rid;
end $$;

-- Every scan / report request spends one call of the caller's open run. p_close = true for the
-- final report request: the run then accepts no further requests.
create or replace function public.use_report_run(p_run uuid, p_close boolean default false) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    r public.report_runs;
    ceiling integer;
begin
    if uid is null then raise exception 'not_authenticated'; end if;
    select * into r from public.report_runs where id = p_run and user_id = uid for update;
    if not found then raise exception 'run_not_found'; end if;
    if r.closed_at is not null then raise exception 'run_closed'; end if;
    if r.started_at < now() - interval '60 minutes' then raise exception 'run_expired'; end if;
    ceiling := case when public.is_app_admin() then 1000 else 150 end;
    if r.calls >= ceiling then raise exception 'run_call_limit'; end if;
    update public.report_runs
       set calls = calls + 1,
           closed_at = case when p_close then now() else null end
     where id = p_run;
    return true;
end $$;

-- Called by the server after a report was actually produced. Only this counts against the quota.
create or replace function public.complete_report_run(p_run uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
    update public.report_runs set completed = true
     where id = p_run and user_id = auth.uid() and closed_at is not null and not completed;
    return found;
end $$;

revoke all on function public.is_app_admin()                 from public, anon;
revoke all on function public.report_quota()                 from public, anon;
revoke all on function public.start_report_run()             from public, anon;
revoke all on function public.use_report_run(uuid, boolean)  from public, anon;
revoke all on function public.complete_report_run(uuid)      from public, anon;
grant execute on function public.is_app_admin()                to authenticated;
grant execute on function public.report_quota()                to authenticated;
grant execute on function public.start_report_run()            to authenticated;
grant execute on function public.use_report_run(uuid, boolean) to authenticated;
grant execute on function public.complete_report_run(uuid)     to authenticated;

-- ── make yourself admin (replace the address, then run this line) ─────────────────────
-- insert into public.app_admins (email) values ('your-admin-address@gmail.com') on conflict do nothing;
