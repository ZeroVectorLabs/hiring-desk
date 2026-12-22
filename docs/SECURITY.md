# Security & privacy design

Hiring Desk handles CVs and contact details, which are personal data under Thailand's
**PDPA (B.E. 2562)**. The design follows **ISO/IEC 27001:2022** (information security) and
**ISO/IEC 27701** (privacy information management). This document maps what the app does to
those controls, and lists what the company still has to do itself.

> The software supports compliance; it does not make the company compliant on its own.
> Consent wording and retention periods must be confirmed by HR/legal (as the brief says).

## What the app does

| Area | How it is handled | ISO 27001:2022 Annex A / 27701 |
|---|---|---|
| Who can see data | Roles: **Admin**, **Recruiter** (all jobs), **Hiring manager** (only candidates of jobs assigned to them). Checked on every query on the server, not just hidden in the screen. | A.5.15 Access control, A.5.18 Access rights, A.8.3 Information access restriction |
| Registration | Self sign-up creates a **disabled, pending** account with no role; an admin must approve it and choose the role (least privilege). Optional company-domain restriction, sign-up can be switched off, rate limit + bot trap, same response whether or not an email already exists (no account discovery). Declined requests are deleted. All requests, approvals and declines are audited. | A.5.16 Identity management, A.5.18 Access rights, A.8.2 Privileged access |
| Sign-in | Passwords hashed with scrypt; 12+ characters; account locks for 15 min after 5 wrong attempts; per-IP rate limit; sessions end after 30 min idle / 8 h max; cookie is HttpOnly + SameSite=Strict (+ Secure on HTTPS). | A.5.17 Authentication information, A.8.5 Secure authentication |
| Encryption at rest | Candidate email, phone, notes and CV file name are encrypted with **AES-256-GCM**. CV files are encrypted on disk with random names, outside the web folder. Separate keys are derived for encryption and hashing. | A.8.24 Use of cryptography; 27701 7.4.x |
| Duplicates without plain data | Duplicate check uses a keyed hash (HMAC) of email/phone, so it works without storing them in plain text. | A.8.11 Data masking |
| Safe uploads | Only PDF/DOC/DOCX, checked by file content (not the name). PDFs with scripts/embedded files are flagged. Optional ClamAV virus scan; infected files are refused. Max 10 MB. CVs are always downloaded (never opened in the browser) and only after an access check. Candidates can submit but can never list or read anything. | A.8.7 Protection against malware, A.8.26 Application security requirements |
| Consent | Required tick box. The exact consent **version** and **time** are stored with each candidate. Changing the wording creates a new version. | PDPA s.19; 27701 7.2.3–7.2.4 |
| Data minimisation | Only the fields in the brief. Form warns candidates not to include ID numbers or health data. Daily reminder contains names and job only — no phone, email or CV. | PDPA s.22; 27701 7.4.1 |
| Retention | Candidates **not hired** are anonymised automatically after the set number of months without activity (default 12): name, contacts, notes and CV are deleted (file overwritten, then removed); anonymous numbers stay for reports. | PDPA s.33/37(3); 27701 7.4.7 |
| Data subject rights | One click **Export their data** (JSON) and **Erase personal data** on each candidate. | PDPA s.30–33; 27701 7.3.x |
| Audit trail | Every sign-in, failed sign-in, view, CV download, change, export, erase, setting change and reminder is logged. The log is **append-only** (database triggers block edits/deletes for 3 years). Admins can read it. | A.8.15 Logging, A.8.16 Monitoring |
| Web security | Strict Content-Security-Policy (no third-party scripts or fonts, no inline script or `<style>` blocks; only `style=` attributes are allowed, which Angular uses for layout), no framing, no MIME sniffing, no referrer, CSRF token on every change, all user text rendered as text (no HTML injection), generic error messages (no internals leaked), `noindex`. | A.8.26, A.8.28 Secure coding |
| Online version (Pages + Supabase) | The browser holds only the publishable key. **Row Level Security** on every table decides access: anonymous visitors can only call `submit_application()` and upload into a write-only CV folder; pending accounts see nothing; hiring managers see only their jobs; only admins read the audit log. Stage history, follow-up defaults, audit entries and the "managers can't change steps" rule run in **database triggers**, so they can't be skipped. Internal helper functions are not callable through the API. CVs sit in a **private** bucket (10 MB, PDF/Word only, never overwritten). Tested against the live project with a rolled-back test transaction. Supabase encrypts data at rest (AES-256) and in transit (TLS). Data region: Singapore (ap-southeast-1) — record this cross-border transfer in your ROPA (PDPA s.28) and sign Supabase's DPA. | A.5.15, A.8.3, A.5.23 Cloud services |
| Reading uploaded CVs | When HR uploads CVs, name/phone/email/experience/skills are read from each PDF or Word file **inside the browser** (pdf.js, plain text matching). No AI and no outside service sees the CV; HR reviews every field before saving. Scanned (image-only) CVs and old .doc files are not read. | Data minimisation, A.5.34 |
| No AI / no third parties | No AI service reads candidate data. The app calls no outside service except the email/Teams reminder you configure. | Brief requirement; A.5.19–5.20 Supplier relationships |
| Network exposure | Listens on `127.0.0.1` only by default: nobody else on the network can reach it. | A.8.20 Network security |

## What the company still needs to do

1. **HR/legal**: approve the consent text and the retention period (Settings page).
2. **Record of processing (ROPA)**: add "Recruitment" — purpose, data, retention, who has access (PDPA s.39).
3. **Back up** the `data` folder **and** the encryption key (`data/.master.key` or `MASTER_KEY`), stored separately. Without the key, data cannot be recovered. Encrypt the laptop disk (BitLocker / FileVault).
4. **Before candidates can reach it from the internet** (the local version only works on this computer), host it behind **HTTPS** (set `PUBLIC_URL=https://…`, which turns on Secure cookies and HSTS), or move to the Supabase phase. IT should approve hosting.
5. Turn on **ClamAV** (`CLAMSCAN_PATH`) once hosted.
6. Give hiring managers the **Hiring manager** role so they see only their own jobs.
7. Review the audit log monthly; remove access for people who leave.
8. Have a breach plan: PDPA requires notifying the PDPC within **72 hours** of becoming aware of a breach that is a risk to people.

## Brief requirement: "data stays in our Microsoft 365"

This version keeps all data **on the company computer** that runs it (nothing goes to any outside
service). The planned Supabase phase stores data with Supabase instead of Microsoft 365 — that is a
change to the brief's rule and needs IT/HR approval, a data processing agreement with Supabase, and
a cross-border transfer check (PDPA s.28). See `supabase/schema.sql` for the database with
Row Level Security ready for that step.
