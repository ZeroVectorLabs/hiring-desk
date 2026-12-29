-- =====================================================================
-- Hiring Desk — Supabase database (for the GitHub Pages version)
-- Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to re-run: it creates what is missing and replaces functions/policies.
--
-- Security model (ISO 27001 A.5.15 / A.8.3, PDPA):
--  * Every table has Row Level Security. The browser only ever holds the
--    public "anon" key; what a person can read or change is decided HERE.
--  * Staff sign in with Supabase Auth. New sign-ups are PENDING and see
--    nothing until an admin approves them and picks a role.
--  * Hiring managers only see candidates for jobs assigned to them.
--  * Candidates (the public) can only call submit_application() and upload
--    a CV into a write-only folder. They can never read anything.
--  * Business rules (stage history, follow-ups, audit trail) run in
--    triggers, so they cannot be skipped from the browser.
--  * Supabase encrypts the database and file storage at rest (AES-256).
-- =====================================================================

-- ---------- tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null,
  role text not null default 'manager' check (role in ('admin','recruiter','manager')),
  active boolean not null default false,
  pending boolean not null default true,
  requested_note text,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists public.jobs (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 2 and 100),
  slug text not null unique,
  department text,
  salary_min integer, salary_max integer,
  skills text,
  hiring_manager_id uuid references public.profiles(id) on delete set null,
  status text not null default 'open' check (status in ('open','closed','filled')),
  opened_at date not null default current_date,
  closed_at date
);

create table if not exists public.candidates (
  id bigint generated always as identity primary key,
  job_id bigint not null references public.jobs(id),
  full_name text not null,
  email text, phone text,
  experience text, expected_salary integer, earliest_start date,
  source text not null,
  cv_path text, cv_name text, cv_scan text not null default 'unscanned',
  consent_version text, consent_at timestamptz,
  stage text not null default 'New' check (stage in ('New','Contacted','Interview scheduled','Interviewed','Offer sent','Hired','Rejected','Withdrawn')),
  next_follow_up date,
  interviewer text, interview_at text,
  score smallint check (score is null or score between 1 and 10),
  notes text not null default '',
  duplicate_of bigint,
  applied_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contacted_at timestamptz, hired_at timestamptz,
  anonymized_at timestamptz
);
create index if not exists candidates_job_idx on public.candidates(job_id);
create index if not exists candidates_email_idx on public.candidates(lower(email));

create table if not exists public.stage_history (
  id bigint generated always as identity primary key,
  candidate_id bigint not null references public.candidates(id) on delete cascade,
  from_stage text, to_stage text not null,
  changed_by uuid, changed_at timestamptz not null default now()
);
create index if not exists stage_history_cand_idx on public.stage_history(candidate_id);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid, user_email text,
  action text not null, entity text, entity_id text, detail text
);

create table if not exists public.settings (key text primary key, value text);
create table if not exists public.templates (key text primary key, name text not null, subject text, body text not null);

insert into public.settings(key, value) values
  ('company_name', 'Our Company'), ('retention_months', '12'), ('reminder_time', '08:00'),
  ('consent_version', '2026-12-v1'), ('registration_open', 'true'), ('allowed_domains', ''),
  ('consent_text', 'I agree that {company} may collect, use and store the personal data in this application and my CV for the purpose of recruitment for this and similar positions, for up to {months} months, in line with the Personal Data Protection Act B.E. 2562 (PDPA). I can ask to see, correct or delete my data at any time by contacting the HR team. (Wording to be confirmed by HR/legal.)')
on conflict (key) do nothing;

insert into public.templates(key, name, subject, body) values
 ('invite','Interview invite','Interview invitation – {position}', E'Hi {name},\n\nThank you for applying for the {position} role at {company}. We would like to invite you to an interview on {interview_date}.\n\nPlease reply to confirm this time works for you.\n\nBest regards,\n{sender}'),
 ('reject','Polite rejection','Your application – {position}', E'Hi {name},\n\nThank you for your interest in the {position} role at {company} and for the time you spent with us. After careful consideration we have decided to move forward with other candidates.\n\nWe wish you every success in your search.\n\nBest regards,\n{sender}'),
 ('offer','Job offer','Job offer – {position}', E'Hi {name},\n\nWe are delighted to offer you the position of {position} at {company}. Your formal offer letter with salary, start date and conditions will follow.\n\nPlease let us know if you have any questions.\n\nBest regards,\n{sender}'),
 ('followup','Check interest','Your application – {position}', E'Hi {name},\n\nThanks for applying for {position} at {company}. Are you available for a short call this week to talk about the role, your expected salary and availability?\n\nBest regards,\n{sender}')
on conflict (key) do nothing;

-- ---------- helpers ----------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() and active and not pending $$;

create or replace function public.setting(k text) returns text
language sql stable security definer set search_path = public as
$$ select value from public.settings where key = k $$;

create or replace function public.write_audit(p_action text, p_entity text, p_entity_id text, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log(user_id, user_email, action, entity, entity_id, detail)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_action, p_entity, p_entity_id, left(p_detail, 1000));
end $$;

-- Staff can add "viewed" / "downloaded" / "exported" entries for records they can see.
create or replace function public.log_event(p_action text, p_entity text, p_entity_id text, p_detail text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Not allowed'; end if;
  if p_action not in ('candidate.viewed','candidate.cv_downloaded','candidate.exported','report.viewed','auth.login','auth.logout') then
    raise exception 'Unknown action'; end if;
  perform public.write_audit(p_action, p_entity, p_entity_id, p_detail);
  if p_action = 'auth.login' then
    perform set_config('hd.bypass', 'on', true);
    update public.profiles set last_login_at = now() where id = auth.uid();
    perform set_config('hd.bypass', 'off', true);
  end if;
end $$;

create or replace function public.needs_setup() returns boolean
language sql stable security definer set search_path = public as
$$ select not exists (select 1 from public.profiles) $$;

-- ---------- sign-up: first person becomes admin, everyone else waits for approval ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first boolean := not exists (select 1 from public.profiles);
        domains text[]; dom text := lower(split_part(new.email, '@', 2));
begin
  if not first then
    if coalesce(public.setting('registration_open'), 'true') <> 'true' then
      raise exception 'Registration is closed. Ask your HR administrator for access.';
    end if;
    select array_remove(array_agg(trim(both ' @' from d)), '') into domains
      from unnest(string_to_array(lower(coalesce(public.setting('allowed_domains'), '')), ',')) d;
    if domains is not null and array_length(domains, 1) > 0 and not dom = any(domains) then
      raise exception 'Please use your company email address.';
    end if;
  end if;
  insert into public.profiles(id, email, name, role, active, pending, requested_note)
  values (new.id, lower(new.email), coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)),
          case when first then 'admin' else 'manager' end, first, not first, left(new.raw_user_meta_data->>'note', 200));
  if first and nullif(new.raw_user_meta_data->>'company', '') is not null then
    update public.settings set value = new.raw_user_meta_data->>'company' where key = 'company_name';
  end if;
  insert into public.audit_log(user_id, user_email, action, entity, entity_id)
  values (new.id, lower(new.email), case when first then 'setup.admin_created' else 'user.registration_requested' end, 'user', new.id::text);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- candidate rules (run for every change, whoever makes it) ----------
create or replace function public.candidate_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := public.my_role();
begin
  if current_setting('hd.bypass', true) = 'on' then return new; end if;
  if old.anonymized_at is not null then raise exception 'This candidate was anonymised.'; end if;
  if r = 'manager' and (new.stage is distinct from old.stage or new.next_follow_up is distinct from old.next_follow_up
     or new.job_id is distinct from old.job_id or new.full_name is distinct from old.full_name or new.email is distinct from old.email
     or new.phone is distinct from old.phone) then
    raise exception 'Hiring managers can add scores, notes and interview details only.';
  end if;
  -- fields nobody may change from the browser
  new.applied_at := old.applied_at; new.consent_at := old.consent_at; new.consent_version := old.consent_version;
  new.cv_path := old.cv_path; new.source := old.source; new.duplicate_of := old.duplicate_of;
  if new.stage is distinct from old.stage then
    insert into public.stage_history(candidate_id, from_stage, to_stage, changed_by) values (old.id, old.stage, new.stage, auth.uid());
    if new.stage = 'Contacted' and old.contacted_at is null then new.contacted_at := now(); end if;
    if new.stage = 'Contacted' and new.next_follow_up is null then new.next_follow_up := current_date + 3; end if;
    if new.stage = 'Hired' then
      new.hired_at := now();
      update public.jobs set status = 'filled', closed_at = current_date where id = new.job_id and status = 'open';
    end if;
    if new.stage in ('Hired','Rejected','Withdrawn') and new.next_follow_up is not distinct from old.next_follow_up then new.next_follow_up := null; end if;
  end if;
  new.updated_at := now();
  perform public.write_audit('candidate.updated', 'candidate', old.id::text,
    case when new.stage is distinct from old.stage then old.stage || ' → ' || new.stage else null end);
  return new;
end $$;
drop trigger if exists candidate_rules on public.candidates;
create trigger candidate_rules before update on public.candidates for each row execute function public.candidate_rules();

-- ---------- public application (the only thing anonymous visitors can do) ----------
create or replace function public.public_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'company_name', public.setting('company_name'),
    'consent_version', public.setting('consent_version'),
    'consent_text', replace(replace(public.setting('consent_text'), '{company}', public.setting('company_name')), '{months}', public.setting('retention_months')),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'slug', slug, 'department', department) order by title) from public.jobs where status = 'open'), '[]'::jsonb),
    'sources', jsonb_build_array('WhatsApp','Email','JobsDB','LinkedIn','Facebook','Friend','Other'),
    'experience', jsonb_build_array('Less than 1 year','1–3 years','3–5 years','5–10 years','10+ years'),
    'max_upload_mb', 10,
    'registration_open', public.setting('registration_open') = 'true')
$$;

create or replace function public.submit_application(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare j public.jobs; dup bigint; new_id bigint; e text := lower(trim(p->>'email')); ph text := trim(p->>'phone');
begin
  select * into j from public.jobs where slug = p->>'job' and status = 'open';
  if j.id is null then raise exception 'This job is no longer open.'; end if;
  if length(trim(coalesce(p->>'full_name', ''))) < 2 or length(p->>'full_name') > 120 then raise exception 'Please enter your full name.'; end if;
  if ph !~ '^[+0-9][0-9 ()-]{6,29}$' then raise exception 'Please enter a valid phone number.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(e) > 160 then raise exception 'Please enter a valid email address.'; end if;
  if not (p->>'experience') = any(array['Less than 1 year','1–3 years','3–5 years','5–10 years','10+ years']) then raise exception 'Please choose your years of experience.'; end if;
  if not (p->>'source') = any(array['WhatsApp','Email','JobsDB','LinkedIn','Facebook','Friend','Other']) then raise exception 'Please tell us how you heard about the job.'; end if;
  if (p->>'consent') is distinct from 'yes' then raise exception 'Please tick the consent box to apply.'; end if;
  if (p->>'consent_version') is distinct from public.setting('consent_version') then raise exception 'The consent text has changed. Please reload the page.'; end if;
  if (p->>'cv_path') !~ '^applications/[0-9a-f-]{36}\.(pdf|doc|docx)$' then raise exception 'Please attach your CV (PDF or Word).'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'cvs' and name = p->>'cv_path') then raise exception 'Your CV did not upload. Please try again.'; end if;
  if exists (select 1 from public.candidates where cv_path = p->>'cv_path') then raise exception 'This CV was already used. Please upload it again.'; end if;
  -- simple flood protection: at most 30 applications per job per hour
  if (select count(*) from public.candidates where job_id = j.id and applied_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many applications right now. Please try again later.'; end if;
  select coalesce(duplicate_of, id) into dup from public.candidates
    where anonymized_at is null and (lower(email) = e or regexp_replace(phone, '\D', '', 'g') = regexp_replace(ph, '\D', '', 'g')) order by id limit 1;
  insert into public.candidates(job_id, full_name, email, phone, experience, expected_salary, earliest_start, source, cv_path, cv_name,
    consent_version, consent_at, duplicate_of)
  values (j.id, left(trim(p->>'full_name'), 120), e, left(ph, 30), p->>'experience',
    nullif(regexp_replace(coalesce(p->>'expected_salary', ''), '\D', '', 'g'), '')::int,
    nullif(p->>'earliest_start', '')::date, p->>'source', p->>'cv_path', left(p->>'cv_name', 120), p->>'consent_version', now(), dup)
  returning id into new_id;
  insert into public.stage_history(candidate_id, from_stage, to_stage) values (new_id, null, 'New');
  insert into public.audit_log(action, entity, entity_id, detail) values ('candidate.applied', 'candidate', new_id::text, j.title);
  return new_id;
end $$;

-- ---------- right to erasure & retention ----------
create or replace function public.erase_candidate(p_id bigint, p_reason text default 'Candidate request') returns text
language plpgsql security definer set search_path = public as $$
declare path text;
begin
  if public.my_role() not in ('admin','recruiter') then raise exception 'Not allowed'; end if;
  select cv_path into path from public.candidates where id = p_id and anonymized_at is null;
  perform set_config('hd.bypass', 'on', true);
  update public.candidates set full_name = 'Anonymised candidate', email = null, phone = null, expected_salary = null, earliest_start = null,
    cv_path = null, cv_name = null, interviewer = null, notes = '', next_follow_up = null, duplicate_of = null, anonymized_at = now()
    where id = p_id and anonymized_at is null;
  perform set_config('hd.bypass', 'off', true);
  perform public.write_audit('candidate.erased', 'candidate', p_id::text, p_reason);
  return path; -- the app then deletes this file through the Storage API
end $$;

create or replace function public.run_retention() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n integer := 0; c record; months int := coalesce(public.setting('retention_months'), '12')::int; paths text[] := '{}';
begin
  if public.my_role() is distinct from 'admin' and auth.uid() is not null then raise exception 'Not allowed'; end if;
  perform set_config('hd.bypass', 'on', true);
  for c in select id, cv_path from public.candidates where anonymized_at is null and stage <> 'Hired' and updated_at < now() - make_interval(months => months) loop
    if c.cv_path is not null then paths := paths || c.cv_path; end if;
    update public.candidates set full_name = 'Anonymised candidate', email = null, phone = null, expected_salary = null, earliest_start = null,
      cv_path = null, cv_name = null, interviewer = null, notes = '', next_follow_up = null, duplicate_of = null, anonymized_at = now() where id = c.id;
    n := n + 1;
  end loop;
  perform set_config('hd.bypass', 'off', true);
  insert into public.audit_log(user_id, action, entity, detail) values (auth.uid(), 'retention.anonymised', 'system', n || ' candidates, ' || months || ' months');
  return jsonb_build_object('anonymised', n, 'paths', to_jsonb(paths)); -- the app deletes these files through the Storage API
end $$;

-- Settings: admins only; changing the consent wording creates a new consent version.
create or replace function public.save_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Not allowed'; end if;
  foreach k in array array['company_name','retention_months','reminder_time','registration_open','allowed_domains'] loop
    if p ? k then update public.settings set value = p->>k where key = k; end if;
  end loop;
  if p ? 'consent_text' and (p->>'consent_text') is distinct from public.setting('consent_text') then
    update public.settings set value = p->>'consent_text' where key = 'consent_text';
    update public.settings set value = to_char(now(), 'YYYY-MM-DD-HH24MISS') where key = 'consent_version';
  end if;
  perform public.write_audit('settings.updated', 'settings', null, null);
end $$;

create or replace function public.approve_user(p_id uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Not allowed'; end if;
  perform set_config('hd.bypass', 'on', true);
  update public.profiles set pending = false, active = true, role = coalesce(nullif(p_role, ''), 'manager') where id = p_id and pending;
  perform set_config('hd.bypass', 'off', true);
  perform public.write_audit('user.approved', 'user', p_id::text, p_role);
end $$;

create or replace function public.decline_user(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Not allowed'; end if;
  delete from auth.users where id = p_id and exists (select 1 from public.profiles where id = p_id and pending);
  perform public.write_audit('user.declined', 'user', p_id::text, null);
end $$;

create or replace function public.profile_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('hd.bypass', true) = 'on' then return new; end if;
  if new.id = auth.uid() and (new.role <> old.role or new.active <> old.active) then raise exception 'You cannot change your own access.'; end if;
  new.email := old.email; new.pending := old.pending; new.created_at := old.created_at;
  perform public.write_audit('user.updated', 'user', old.id::text, case when new.role <> old.role then 'role ' || new.role when new.active <> old.active then case when new.active then 'restored' else 'access removed' end end);
  return new;
end $$;
drop trigger if exists profile_guard on public.profiles;
create trigger profile_guard before update on public.profiles for each row execute function public.profile_guard();

create or replace function public.job_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.write_audit(case when tg_op = 'INSERT' then 'job.created' else 'job.updated' end, 'job', new.id::text, new.title); return new; end $$;
drop trigger if exists job_audit on public.jobs;
create trigger job_audit after insert or update on public.jobs for each row execute function public.job_audit();

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.candidates enable row level security;
alter table public.stage_history enable row level security;
alter table public.audit_log enable row level security;
alter table public.settings enable row level security;
alter table public.templates enable row level security;

drop policy if exists p_profiles_read on public.profiles;
create policy p_profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() in ('admin','recruiter'));
drop policy if exists p_profiles_admin on public.profiles;
create policy p_profiles_admin on public.profiles for update to authenticated using (public.my_role() = 'admin');

drop policy if exists p_jobs_read on public.jobs;
create policy p_jobs_read on public.jobs for select to authenticated
  using (public.my_role() in ('admin','recruiter') or (public.my_role() = 'manager' and hiring_manager_id = auth.uid()));
drop policy if exists p_jobs_write on public.jobs;
create policy p_jobs_write on public.jobs for insert to authenticated with check (public.my_role() in ('admin','recruiter'));
drop policy if exists p_jobs_update on public.jobs;
create policy p_jobs_update on public.jobs for update to authenticated using (public.my_role() in ('admin','recruiter'));

drop policy if exists p_cand_read on public.candidates;
create policy p_cand_read on public.candidates for select to authenticated
  using (public.my_role() in ('admin','recruiter') or exists (select 1 from public.jobs j where j.id = job_id and j.hiring_manager_id = auth.uid() and public.my_role() = 'manager'));
drop policy if exists p_cand_update on public.candidates;
create policy p_cand_update on public.candidates for update to authenticated
  using (public.my_role() in ('admin','recruiter') or exists (select 1 from public.jobs j where j.id = job_id and j.hiring_manager_id = auth.uid() and public.my_role() = 'manager'));

drop policy if exists p_hist_read on public.stage_history;
create policy p_hist_read on public.stage_history for select to authenticated
  using (exists (select 1 from public.candidates c where c.id = candidate_id));

drop policy if exists p_audit_read on public.audit_log;
create policy p_audit_read on public.audit_log for select to authenticated using (public.my_role() = 'admin');

drop policy if exists p_settings_read on public.settings;
create policy p_settings_read on public.settings for select to authenticated using (public.my_role() is not null);

drop policy if exists p_tpl_read on public.templates;
create policy p_tpl_read on public.templates for select to authenticated using (public.my_role() is not null);
drop policy if exists p_tpl_write on public.templates;
create policy p_tpl_write on public.templates for update to authenticated using (public.my_role() in ('admin','recruiter'));

-- No insert/delete policies on candidates, audit_log, stage_history, settings: only the functions above write them.
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
revoke insert, update, delete on public.candidates, public.stage_history, public.settings from anon;

-- Functions the public may call (nothing else is reachable without signing in)
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.public_info() to anon, authenticated;
grant execute on function public.submit_application(jsonb) to anon, authenticated;
grant execute on function public.needs_setup() to anon, authenticated;
-- Internal helpers and trigger functions are never callable through the API.
revoke execute on function public.write_audit(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.setting(text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.candidate_rules() from public, anon, authenticated;
revoke execute on function public.profile_guard() from public, anon, authenticated;
revoke execute on function public.job_audit() from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- ---------- private CV storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 10485760, array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists cv_upload on storage.objects;
create policy cv_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'cvs' and name ~ '^applications/[0-9a-f-]{36}\.(pdf|doc|docx)$');
drop policy if exists cv_read on storage.objects;
create policy cv_read on storage.objects for select to authenticated
  using (bucket_id = 'cvs' and exists (select 1 from public.candidates c where c.cv_path = storage.objects.name));
drop policy if exists cv_delete on storage.objects;
create policy cv_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cvs' and public.my_role() in ('admin','recruiter'));
-- No update policy: an uploaded CV can never be replaced.

-- ---------- optional: automatic retention every night (needs the pg_cron extension) ----------
-- create extension if not exists pg_cron;
-- select cron.schedule('hiring-desk-retention', '0 2 * * *', $$ select public.run_retention() $$);

-- =====================================================================
-- HR-only access (applied as migration "hr_only_invites"):
-- no public sign-up; an HR admin adds a colleague's email in Settings → HR team,
-- and only those emails can create a login (active straight away).
-- In Supabase → Authentication: Site URL = the GitHub Pages address, and
-- "Confirm email" is off (the invite list is the gate).
-- =====================================================================
create table if not exists public.staff_invites (
  email text primary key,
  name text not null,
  role text not null default 'recruiter' check (role in ('admin','recruiter')),
  invited_by uuid references public.profiles(id) on delete set null,
  invited_at timestamptz not null default now(),
  used_at timestamptz
);
alter table public.staff_invites enable row level security;
drop policy if exists p_invites_admin on public.staff_invites;
create policy p_invites_admin on public.staff_invites for select to authenticated using (public.my_role() = 'admin');
revoke insert, update, delete on public.staff_invites from anon, authenticated;
update public.settings set value = 'false' where key = 'registration_open';

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first boolean := not exists (select 1 from public.profiles);
        inv public.staff_invites;
begin
  if not first then
    select * into inv from public.staff_invites
      where email = lower(new.email) and used_at is null and invited_at > now() - interval '30 days';
    if inv.email is null then
      raise exception 'This email has not been added by your HR administrator.';
    end if;
    update public.staff_invites set used_at = now() where email = inv.email;
  end if;
  insert into public.profiles(id, email, name, role, active, pending)
  values (new.id, lower(new.email),
          coalesce(inv.name, nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)),
          case when first then 'admin' else inv.role end, true, false);
  if first and nullif(new.raw_user_meta_data->>'company', '') is not null then
    update public.settings set value = new.raw_user_meta_data->>'company' where key = 'company_name';
  end if;
  insert into public.audit_log(user_id, user_email, action, entity, entity_id)
  values (new.id, lower(new.email), case when first then 'setup.admin_created' else 'user.account_created' end, 'user', new.id::text);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.invite_staff(p_email text, p_name text, p_role text default 'recruiter') returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Not allowed'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Please enter a valid email address.'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Please enter their name.'; end if;
  if exists (select 1 from public.profiles where email = e) then raise exception 'This person already has a login.'; end if;
  insert into public.staff_invites(email, name, role, invited_by) values (e, trim(p_name), coalesce(nullif(p_role, ''), 'recruiter'), auth.uid())
  on conflict (email) do update set name = excluded.name, role = excluded.role, invited_by = excluded.invited_by, invited_at = now(), used_at = null;
  perform public.write_audit('user.invited', 'user', e, p_role);
end $$;

create or replace function public.remove_invite(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Not allowed'; end if;
  delete from public.staff_invites where email = lower(trim(p_email)) and used_at is null;
  perform public.write_audit('user.invite_removed', 'user', lower(trim(p_email)), null);
end $$;
revoke execute on function public.invite_staff(text, text, text) from public, anon;
revoke execute on function public.remove_invite(text) from public, anon;
grant execute on function public.invite_staff(text, text, text) to authenticated;
grant execute on function public.remove_invite(text) to authenticated;

-- =====================================================================
-- Talent pool + HR CV upload (applied as migration "talent_pool_and_staff_upload").
-- Candidates with job_id null are in the talent pool. HR uploads CVs into pool/…,
-- confirms the candidate sent the CV themselves (consent_basis), marks which jobs a
-- person fits (candidate_fits) and moves them into a job's pipeline (move_to_job).
-- See the live project for the full function bodies: add_candidate, set_fits, move_to_job.
-- =====================================================================

-- Delete (applied as migration "delete_candidate_and_job"):
-- delete_candidate(id) permanently removes a candidate + history + fits, returns the CV path (app deletes the file);
-- delete_job(id) moves the job's candidates to the talent pool, then deletes the job. Both admin/recruiter only, audited.

-- =====================================================================
-- Dec 2026 (migrations "phone_screening_target_days_keep_for_later", "log_cv_viewed"):
--  * candidates.screen_at (phone screen time) and the stage 'Phone screening' between Contacted and Interview scheduled
--  * jobs.target_days (target time to fill, default 30) for the On time / Slow / Can't fill on time label
--  * move_to_pool(id): take a candidate out of a job and keep the CV in the talent pool (admin/recruiter, audited)
--  * log_event accepts 'candidate.cv_viewed' (CV opened inside the app)
-- =====================================================================
-- Dec 2026 (migration "phone_screen_result"): candidates.screen_note (short result, max 1000 chars) and
-- candidates.screen_outcome ('continue' | 'stop'); hiring managers can't change phone-screen fields (candidate_rules).
