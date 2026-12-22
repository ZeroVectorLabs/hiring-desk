# Hiring Desk — recruitment tracker

**Live app:** https://zerovectorlabs.github.io/hiring-desk/ (GitHub Pages + Supabase database).
The first person to open it creates the admin account.

## Two ways to run it

| | Online (GitHub Pages + Supabase) | Local server |
|---|---|---|
| Where data lives | Supabase project `hiring-desk`, Singapore region | `data/` folder on one computer |
| Candidates can apply from their phones | Yes | Only on the same computer/network |
| Access rules | Row Level Security in the database (`supabase/schema.sql`) | Node server checks |
| Daily email/Teams reminder | Not yet (the Today page is the reminder) | Yes |
| Field-level encryption | Supabase encrypts disk + files at rest (AES-256) | AES-256-GCM per field + files |

## GitHub Pages + Supabase setup (one time)

1. **Database** — already created: run `supabase/schema.sql` in Supabase → SQL Editor if you ever start a new project.
2. **Connection** — `web/public/config.json` holds the project URL and the *publishable* key. These are meant to be public;
   the database rules decide what anyone can see. Never put the `service_role` key here.
3. **Supabase → Authentication → URL Configuration**: set **Site URL** to `https://zerovectorlabs.github.io/hiring-desk/`
   and add the same address under **Redirect URLs** (needed for email confirmation and password-reset links).
4. **Supabase → Authentication → Emails → SMTP Settings**: add your Microsoft 365 / Outlook SMTP details. Supabase's built-in
   email only sends a few messages per hour and only to your Supabase team members, so colleagues' confirmation emails need this.
   (Alternative: turn off "Confirm email" under Authentication → Providers → Email — every account still needs your approval.)
5. **GitHub → Settings → Pages**: Source *Deploy from a branch*, branch `gh-pages`, folder `/ (root)`. The workflow in
   `.github/workflows/pages.yml` rebuilds and republishes the site on every push to `main`.
6. Open the live link and create the admin account (the first login).
7. **Adding HR colleagues:** Settings → **Add an HR colleague** (name + email), then send them the set-up link
   (`…/hiring-desk/#/register`, the app gives you a ready message). Only emails you add can create a login; everyone else is refused by the database.

Note: free Supabase projects pause after a week with no activity; opening the dashboard resumes them. The Pro plan doesn't pause.

A fictional, browser-only demo can still be built with `npx ng build --configuration pages-demo` (in `web/`).

One place for every candidate: an application link candidates fill in themselves, a one-click
pipeline, a daily "who needs a reply" list, and hiring reports that update themselves.
Runs **locally** on one computer. Built to move to **Supabase** later.

## Run it

Needs **Node.js 22.13 or newer** (https://nodejs.org → LTS).

```bash
npm install
npm run build      # builds the Angular frontend (once, and after updates)
npm start
```

Open **http://localhost:3000**. The first time, it asks you to create the admin account.

### Accounts for colleagues

- **Sign-up page**: colleagues open `http://localhost:3000/#/register` (or "Create an account" on the sign-in page) and request access.
- The request waits: they **cannot sign in or see anything** until an admin approves it in **Settings → Access requests** and picks their role
  (Hiring manager = only their own jobs, Recruiter = all jobs, Admin = everything). Declined requests are deleted.
- In Settings you can turn sign-up off, or allow only your company email domain (e.g. `siamsupply.co.th`).
- Admins can still add users directly with **Add user**.

### Try it with demo data first (optional)

```bash
npm run seed:demo     # fictional people only; works on an empty database
npm start
```
Sign in as `nida@example.com` / `demo-password-2026` (admin) or `arisa@example.com` (hiring manager).
**Delete the `data` folder** before using it for real.

## Daily use

| Page | What it's for |
|---|---|
| **Today** | Overdue follow-ups, replies due today, new applicants not yet contacted, interviews this week. Change a step from the dropdown; WhatsApp in one tap; "+2d" pushes a follow-up. Copy the application link. |
| **Candidates** | Everyone, filter by job / step / source. Click a name for details, CV, notes, score, message templates, history, export/erase. |
| **Jobs** | Open/close jobs. Each job has its own application link. |
| **Reports** | Funnel, sources (and which lead to hires), pipeline per job, CVs this week/month, open jobs, time to hire. **Save as PDF** to send to your manager. |
| **Messages** | Interview invite, rejection, offer, check-interest templates. |
| **Settings** (admin) | Company name, consent text, retention months, reminder time, users and roles. |
| **Audit log** (admin) | Who looked at or changed what, and when. |

Moving someone to **Contacted** sets a follow-up 3 days later automatically, so nobody is forgotten.
Moving someone to **Hired** marks the job as filled.

## Daily reminders (email / Teams)

Copy `.env.example` to `.env` and fill either:
- **Email**: `SMTP_HOST=smtp.office365.com`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (IT may need to allow SMTP AUTH for that mailbox), or
- **Teams**: `TEAMS_WEBHOOK_URL` from a Teams Workflow "When a Teams webhook request is received → post to channel".

It sends every morning at the time set in Settings. The message includes names and jobs only.

## Important limit of the local version

`localhost` only works **on this computer**. Candidates on their phones cannot open the
application link until the app is hosted at a real address with HTTPS (set `PUBLIC_URL` and `HOST`),
or moved to the Supabase phase. Until then you can test the form yourself at `/apply`.

## Frontend (Angular)

- `npm run dev:web` — Angular dev server on :4200 (proxies `/api` to the Node server on :3000).
- `npm run build` — production build into `web/dist`, served by the Node server.
- `npm run build:pages` — the **GitHub Pages app** into `web/dist-pages`, connected to Supabase
  (`src/app/core/supabase-backend.ts`). `.github/workflows/pages.yml` publishes it to the `gh-pages` branch on every push.

## Security & privacy

See **[docs/SECURITY.md](docs/SECURITY.md)** — ISO 27001/27701 and PDPA mapping, and the checklist
for HR/legal and IT. Key points: contacts, notes and CVs are encrypted; managers only see their own
jobs; consent is versioned; unhired candidates are anonymised after the retention period; every
access is logged; no AI and no outside services.

**Back up the `data` folder and the key `data/.master.key` separately.** Lose the key = lose the data.

## Project layout

```
server/            Node + Express API
  db.js            schema (SQLite built into Node)
  repo.js          all data access + role scoping  ← swap this for Supabase
  crypto.js        AES-256-GCM, HMAC, scrypt
  auth.js          sessions, CSRF, lockout, audit
  routes/          staff API, public apply API
  services/        file checks / virus scan, reminders, retention
web/               Angular 22 frontend (standalone components, signals, no CDN)
  src/app/core/    API client, demo backend for GitHub Pages, icons, helpers
  src/app/pages/   Today, Candidates, Jobs, Reports, Messages, Settings, Audit, Apply, Sign-in/up
supabase/schema.sql  Postgres schema with Row Level Security + private CV bucket
docs/SECURITY.md
scripts/seed-demo.js
```

## Next phase: Supabase

1. Create a project (region `ap-southeast-1`), run `supabase/schema.sql`, enable MFA in Auth.
2. Replace the functions in `server/repo.js` with Supabase queries (server uses the service-role key,
   keeps encrypting contacts before insert) and store CVs in the private `cvs` bucket with signed URLs.
3. Get IT/HR approval: the brief asks for data to stay in Microsoft 365, so Supabase is a change.
