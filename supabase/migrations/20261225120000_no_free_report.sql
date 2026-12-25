-- TITLEMATRIX.AI — no free report. An account may generate only what an admin has added to it
-- (report_packs). Admins stay unlimited, and revisions of an existing report are unchanged.
-- Safe to run more than once. To give every account a free report again, add it back here.
create or replace function public.report_allowance(p_uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
    select greatest(coalesce((select sum(reports) from public.report_packs where user_id = p_uid), 0), 0)::integer
$$;
revoke all on function public.report_allowance(uuid) from public, anon, authenticated;

-- The two functions below are as in 20261221000000_admin_memberships.sql, except: the cap on
-- unfinished runs is 4 + allowance (was 3 + allowance). The allowance dropped by one, so this keeps
-- that cap where it was for customers who have a pack. And free_limit is 0.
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
        if done >= allowed or (started - done) >= 4 + allowed then raise exception 'quota_exceeded'; end if;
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
        'free_limit', 0,
        'allowance', allowed,
        'remaining', greatest(allowed - done, 0),
        'plan_name', m.plan_name,
        'suspended', coalesce(m.suspended, false),
        'can_start', adm or (not coalesce(m.suspended, false) and done < allowed and (started - done) < 4 + allowed),
        'storage_used', public.user_storage_bytes(),
        'storage_limit', public.user_storage_limit()
    );
end $$;
revoke all on function public.report_quota() from public, anon;
grant execute on function public.report_quota() to authenticated;
