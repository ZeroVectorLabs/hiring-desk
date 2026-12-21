// Local database (SQLite, built into Node). All SQL lives in repo.js so the
// storage can be swapped for Supabase/Postgres later (see supabase/schema.sql).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { config } from './config.js';

export const db = new DatabaseSync(config.dbFile);
try { fs.chmodSync(config.dbFile, 0o600); } catch {}

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA secure_delete = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','recruiter','manager')),
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  department TEXT,
  salary_min INTEGER,
  salary_max INTEGER,
  skills TEXT,
  hiring_manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','filled')),
  opened_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY,
  job_id INTEGER NOT NULL REFERENCES jobs(id),
  full_name TEXT NOT NULL,
  email_enc TEXT, phone_enc TEXT,
  email_idx TEXT, phone_idx TEXT,
  experience TEXT,
  expected_salary INTEGER,
  earliest_start TEXT,
  source TEXT NOT NULL,
  cv_file TEXT, cv_name_enc TEXT, cv_mime TEXT, cv_size INTEGER,
  cv_scan TEXT NOT NULL DEFAULT 'unscanned',
  consent_version TEXT, consent_at TEXT,
  stage TEXT NOT NULL DEFAULT 'New',
  next_follow_up TEXT,
  interviewer TEXT, interview_at TEXT,
  score INTEGER CHECK (score IS NULL OR score BETWEEN 1 AND 10),
  notes_enc TEXT,
  duplicate_of INTEGER,
  applied_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  contacted_at TEXT, hired_at TEXT,
  anonymized_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_cand_job ON candidates(job_id);
CREATE INDEX IF NOT EXISTS idx_cand_stage ON candidates(stage);
CREATE INDEX IF NOT EXISTS idx_cand_email ON candidates(email_idx);
CREATE INDEX IF NOT EXISTS idx_cand_phone ON candidates(phone_idx);

CREATE TABLE IF NOT EXISTS stage_history (
  id INTEGER PRIMARY KEY,
  candidate_id INTEGER NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  from_stage TEXT, to_stage TEXT NOT NULL,
  changed_by INTEGER, changed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  user_id INTEGER, user_email TEXT,
  action TEXT NOT NULL, entity TEXT, entity_id INTEGER,
  ip TEXT, detail TEXT
);
-- Audit log is append-only: block edits and deletes at the database level.
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
WHEN OLD.at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 years')
BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS templates (
  key TEXT PRIMARY KEY, name TEXT NOT NULL, subject TEXT, body TEXT NOT NULL
);
`);

// Migration: self-registration requests wait for admin approval.
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('pending')) db.exec('ALTER TABLE users ADD COLUMN pending INTEGER NOT NULL DEFAULT 0');
if (!userCols.includes('requested_note')) db.exec('ALTER TABLE users ADD COLUMN requested_note TEXT');

const defaults = {
  registration_open: 'true',
  allowed_domains: '',
  company_name: 'Our Company',
  retention_months: '12',
  reminder_time: '08:00',
  consent_version: '2026-12-v1',
  consent_text:
    'I agree that {company} may collect, use and store the personal data in this application and my CV for the purpose of recruitment for this and similar positions, for up to {months} months, in line with the Personal Data Protection Act B.E. 2562 (PDPA). I can ask to see, correct or delete my data at any time by contacting the HR team. (Wording to be confirmed by HR/legal.)',
};
const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(defaults)) insSetting.run(k, v);

const tpl = db.prepare('INSERT OR IGNORE INTO templates (key, name, subject, body) VALUES (?, ?, ?, ?)');
tpl.run('invite', 'Interview invite', 'Interview invitation – {position}',
  'Hi {name},\n\nThank you for applying for the {position} role at {company}. We would like to invite you to an interview on {interview_date}.\n\nPlease reply to confirm this time works for you.\n\nBest regards,\n{sender}');
tpl.run('reject', 'Polite rejection', 'Your application – {position}',
  'Hi {name},\n\nThank you for your interest in the {position} role at {company} and for the time you spent with us. After careful consideration we have decided to move forward with other candidates.\n\nWe wish you every success in your search.\n\nBest regards,\n{sender}');
tpl.run('offer', 'Job offer', 'Job offer – {position}',
  'Hi {name},\n\nWe are delighted to offer you the position of {position} at {company}. Your formal offer letter with salary, start date and conditions will follow.\n\nPlease let us know if you have any questions.\n\nBest regards,\n{sender}');
tpl.run('followup', 'Check interest', 'Your application – {position}',
  'Hi {name},\n\nThanks for applying for {position} at {company}. Are you available for a short call this week to talk about the role, your expected salary and availability?\n\nBest regards,\n{sender}');

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
