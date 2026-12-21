-- Hiring Desk — Supabase (Postgres) schema for the next phase.
-- Mirrors the local SQLite schema in server/db.js, plus Row Level Security so
-- hiring managers can only read candidates for their own jobs, enforced by the database.
-- Run in the Supabase SQL editor. Choose a region close to Thailand (e.g. ap-southeast-1 Singapore)
-- and record it in your PDPA record of processing (cross-border transfer, PDPA s.28).

create extension if not exists pgcrypto;

create type user_role as enum ('admin', 'recruiter', 'manager');
create type job_status as enum ('open', 'closed', 'filled');

-- Staff profiles (linked to Supabase Auth users; enable MFA in Auth settings)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role user_role not null default 'manager',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.jobs (
  id bigint generated always as identity primary key,
  title text not null,
  slug text not null unique,
  department text,
  salary_min integer, salary_max integer,
  skills text,
  hiring_manager_id uuid references public.profiles(id) on delete set null,
  status job_status not null default 'open',
  opened_at date not null default current_date,
  closed_at date
);

create table public.candidates (
  id bigint generated always as identity primary key,
  job_id bigint not null references public.jobs(id),
  full_name text not null,
  -- Encrypted by the server (AES-256-GCM) before insert; the database never sees plain contacts.
  email_enc text, phone_enc text,
  email_idx text, phone_idx text,   -- HMAC blind indexes for duplicate detection
  experience text, expected_salary integer, earliest_start date,
  source text not null,
  cv_path text,                     -- object path in the private 'cvs' storage bucket
  cv_name_enc text, cv_mime text, cv_size integer,
  cv_scan text not null default 'unscanned',
  consent_version text, consent_at timestamptz,
  stage text not null default 'New' check (stage in ('New','Contacted','Interview scheduled','Interviewed','Offer sent','Hired','Rejected','Withdrawn')),
  next_follow_up date,
  interviewer text, interview_at timestamp,
  score smallint check (score between 1 and 10),
  notes_enc text,
  duplicate_of bigint,
  applied_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contacted_at timestamptz, hired_at timestamptz,
  anonymized_at timestamptz
);
create index on public.candidates (job_id);
create index on public.candidates (stage);
create index on public.candidates (email_idx);
create index on public.candidates (phone_idx);

create table public.stage_history (
  id bigint generated always as identity primary key,
  candidate_id bigint not null references public.candidates(id) on delete cascade,
  from_stage text, to_stage text not null,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid, user_email text,
  action text not null, entity text, entity_id bigint,
  ip inet, detail jsonb
);

create table public.settings (key text primary key, value text);
create table public.templates (key text primary key, name text not null, subject text, body text not null);

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.candidates enable row level security;
alter table public.stage_history enable row level security;
alter table public.audit_log enable row level security;
alter table public.settings enable row level security;
alter table public.templates enable row level security;

create or replace function public.my_role() returns user_role
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() and active $$;

create policy "staff read own profile or admins all" on public.profiles for select
  using (id = auth.uid() or public.my_role() = 'admin');
create policy "admins manage profiles" on public.profiles for all
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

create policy "jobs visible by role" on public.jobs for select
  using (public.my_role() in ('admin','recruiter') or hiring_manager_id = auth.uid());
create policy "recruiters manage jobs" on public.jobs for all
  using (public.my_role() in ('admin','recruiter')) with check (public.my_role() in ('admin','recruiter'));

create policy "candidates visible by role" on public.candidates for select
  using (public.my_role() in ('admin','recruiter')
         or exists (select 1 from public.jobs j where j.id = job_id and j.hiring_manager_id = auth.uid()));
create policy "recruiters update candidates" on public.candidates for update
  using (public.my_role() in ('admin','recruiter'));
create policy "managers score own candidates" on public.candidates for update
  using (exists (select 1 from public.jobs j where j.id = job_id and j.hiring_manager_id = auth.uid()));
-- No insert policy for anon: public applications go through the server (service role) only,
-- which validates the file and encrypts contacts first.

create policy "history follows candidate visibility" on public.stage_history for select
  using (exists (select 1 from public.candidates c where c.id = candidate_id));

create policy "admins read audit" on public.audit_log for select using (public.my_role() = 'admin');
-- No update/delete policies on audit_log: append-only.
revoke update, delete on public.audit_log from authenticated, anon;

create policy "staff read settings" on public.settings for select using (public.my_role() is not null);
create policy "admins write settings" on public.settings for all using (public.my_role() = 'admin');
create policy "staff read templates" on public.templates for select using (public.my_role() is not null);
create policy "recruiters write templates" on public.templates for all using (public.my_role() in ('admin','recruiter'));

-- ---------- Storage: private CV bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 10485760, array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
-- No storage policies for anon/authenticated: only the server (service role) reads and writes CVs,
-- and hands staff a short-lived signed URL after checking access and writing an audit entry.
