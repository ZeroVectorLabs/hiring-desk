# Hiring Desk — recruitment tracker

**Live demo:** https://zerovectorlabs.github.io/hiring-desk/ — fictional data that stays in your browser
(admin `nida@example.com` / `demo-password-2026`).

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
- `npm run build:pages` — the **GitHub Pages demo** into `web/dist-pages`: the same app, but a small demo
  backend runs inside the browser with fictional data (nothing is sent anywhere; CV files are never read).
  `.github/workflows/pages.yml` publishes it automatically to the `gh-pages` branch on every push.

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
