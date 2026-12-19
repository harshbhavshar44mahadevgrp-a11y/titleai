-- TITLEMATRIX.AI — the app's own tables, for a NEW Supabase project.
-- Run once in Supabase: Dashboard -> SQL Editor -> paste this file -> Run.
-- Then run 20261219000000_auth_usage.sql (sign-in quota and admins).
--
-- Row Level Security is ON for every table: a signed-in user sees only their own rows. The report
-- API writes reports with the service-role key (server only), which bypasses RLS.

-- ── reports: one row per generated report ─────────────────────────────────────────────
create table if not exists public.reports (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null references auth.users(id) on delete cascade,
    case_type         text,
    applicant_name    text,
    bank_name         text,
    property_address  text,
    app_id            text,
    verdict           text,        -- CLEAR | CLEAR SUBJECT TO | NOT CLEAR | PENDING
    report_html       text,
    created_at        timestamptz not null default now()
);
create index if not exists reports_user_idx on public.reports (user_id, created_at desc);
alter table public.reports enable row level security;
drop policy if exists "read own reports" on public.reports;
create policy "read own reports" on public.reports for select to authenticated using (auth.uid() = user_id);

-- ── cases: the Cases page ─────────────────────────────────────────────────────────────
create table if not exists public.cases (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
    title       text not null,
    location    text,
    status      text default 'active',
    risk_level  text default 'pending',
    completion  integer default 0,
    created_at  timestamptz not null default now()
);
alter table public.cases enable row level security;
drop policy if exists "read own cases" on public.cases;
drop policy if exists "add own cases" on public.cases;
create policy "read own cases" on public.cases for select to authenticated using (auth.uid() = user_id);
create policy "add own cases"  on public.cases for insert to authenticated with check (auth.uid() = user_id);

-- ── feedback: the Feedback page (write-only for users) ────────────────────────────────
create table if not exists public.feedback (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid references auth.users(id) on delete set null,
    user_email  text,
    type        text,
    message     text,
    rating      integer,
    created_at  timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "send feedback" on public.feedback;
create policy "send feedback" on public.feedback for insert to authenticated
    with check (user_id is null or auth.uid() = user_id);

-- ── user_plans: paid plans (written by the server / you, read by the user) ────────────
create table if not exists public.user_plans (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references auth.users(id) on delete cascade,
    plan_name   text not null,
    created_at  timestamptz not null default now()
);
alter table public.user_plans enable row level security;
drop policy if exists "read own plan" on public.user_plans;
create policy "read own plan" on public.user_plans for select to authenticated using (auth.uid() = user_id);
