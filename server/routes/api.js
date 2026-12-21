// Staff API. Every route below /api (except session/login/setup) requires a signed-in user.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { config } from '../config.js';
import { hashPassword, decryptBuffer } from '../crypto.js';
import { audit, login, createSession, destroySession, requireAuth, requireRole, passwordProblem } from '../auth.js';
import * as repo from '../repo.js';
import { buildDigest, sendDigest, runRetention } from '../services/jobs.js';
import { str, intOrNull, dateOrNull, slugify, today, HttpError, ALL_STAGES, STAGES, EXIT_STAGES, SOURCES } from '../util.js';

export const api = express.Router();
api.use(express.json({ limit: '100kb' }));

const staff = requireRole('admin', 'recruiter');
const admin = requireRole('admin');
const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

// ---------- session ----------
api.get('/session', (req, res) => {
  res.json({
    needsSetup: userCount() === 0,
    user: req.user || null,
    csrf: req.user ? req.csrf : null,
    settings: req.user ? repo.publicSettings() : null,
    stages: STAGES, exitStages: EXIT_STAGES, sources: SOURCES,
    publicUrl: config.publicUrl,
    applyTemplate: `${config.publicUrl}/#/apply/{slug}`,
    reminders: { email: !!config.smtp.host, teams: !!config.teamsWebhook, clamav: !!config.clamscanPath },
    registrationOpen: repo.getSetting('registration_open') === 'true',
    pendingUsers: req.user?.role === 'admin' ? db.prepare('SELECT COUNT(*) AS n FROM users WHERE pending = 1').get().n : 0,
  });
});

api.post('/setup', express.json(), (req, res, next) => {
  try {
    if (userCount() > 0) throw new HttpError(403, 'Setup already completed.');
    const { name, email, password, company } = req.body || {};
    const p = passwordProblem(password); if (p) throw new HttpError(400, p);
    if (!/^[^\s@]+@[^\s@]+$/.test(email || '')) throw new HttpError(400, 'Enter a valid email.');
    const r = db.prepare("INSERT INTO users (email, name, role, password_hash) VALUES (?,?,'admin',?)").run(str(email, 160), str(name, 80) || 'Admin', hashPassword(password));
    if (company) repo.setSetting('company_name', str(company, 80));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    createSession(res, user);
    req.user = user; audit(req, 'setup.admin_created', 'user', user.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

const loginHits = new Map();
api.post('/login', (req, res, next) => {
  const now = Date.now();
  const l = (loginHits.get(req.ip) || []).filter((t) => now - t < 900000);
  if (l.length >= 20) return next(new HttpError(429, 'Too many sign-in attempts. Wait 15 minutes.'));
  l.push(now); loginHits.set(req.ip, l);
  const r = login(req.body?.email, req.body?.password);
  if (!r.ok) { audit({ ip: req.ip, user: r.userId ? { id: r.userId } : null }, 'auth.login_failed', 'user', r.userId ?? null, { email: str(req.body?.email, 80) }); return next(new HttpError(401, r.error)); }
  createSession(res, r.user);
  req.user = r.user; audit(req, 'auth.login', 'user', r.user.id);
  res.json({ ok: true });
});

// Self-registration. The account is created disabled and "pending"; an admin must approve it and
// choose its role. Same answer whether or not the email exists, so it can't be used to find accounts.
const regHits = new Map();
api.post('/register', (req, res, next) => {
  try {
    const now = Date.now();
    const l = (regHits.get(req.ip) || []).filter((t) => now - t < 3600000);
    if (l.length >= 5) throw new HttpError(429, 'Too many requests. Please try again later.');
    l.push(now); regHits.set(req.ip, l);
    if (repo.getSetting('registration_open') !== 'true') throw new HttpError(403, 'Registration is closed. Ask your HR administrator for access.');
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // honeypot
    const name = str(b.name, 80), email = str(b.email, 160).toLowerCase();
    if (name.length < 2) throw new HttpError(400, 'Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Please enter a valid work email.');
    const domains = repo.getSetting('allowed_domains').split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
    if (domains.length && !domains.includes(email.split('@')[1])) throw new HttpError(400, `Please use your company email (${domains.map((d) => '@' + d).join(', ')}).`);
    const p = passwordProblem(b.password); if (p) throw new HttpError(400, p);
    if (!db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      const r = db.prepare("INSERT INTO users (email, name, role, password_hash, active, pending, requested_note) VALUES (?,?,'manager',?,0,1,?)")
        .run(email, name, hashPassword(b.password), str(b.note, 200) || null);
      audit({ ip: req.ip }, 'user.registration_requested', 'user', Number(r.lastInsertRowid), { email });
    } else {
      audit({ ip: req.ip }, 'user.registration_duplicate', 'user', null, { email });
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});

api.post('/logout', (req, res) => { if (req.user) audit(req, 'auth.logout', 'user', req.user.id); destroySession(req, res); res.json({ ok: true }); });

api.use(requireAuth);

api.post('/me/password', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!login(u.email, req.body?.current).ok) throw new HttpError(400, 'Current password is incorrect.');
  const p = passwordProblem(req.body?.next); if (p) throw new HttpError(400, p);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(req.body.next), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  audit(req, 'auth.password_changed', 'user', u.id);
  createSession(res, u);
  res.json({ ok: true });
});

// ---------- today ----------
api.get('/today', (req, res) => res.json(repo.todo(req.user)));
api.get('/digest', staff, (req, res) => res.json(buildDigest()));
api.post('/digest/send', staff, async (req, res, next) => {
  try {
    if (!config.smtp.host && !config.teamsWebhook) throw new HttpError(400, 'Email or Teams is not set up yet. See README → Daily reminders.');
    audit(req, 'reminder.manual_send');
    res.json(await sendDigest());
  } catch (e) { next(e); }
});

// ---------- candidates ----------
api.get('/candidates', (req, res) => res.json(repo.listCandidates(req.user, req.query)));

api.get('/candidates/:id', (req, res) => {
  const c = repo.candidateView(req.user, req.params.id);
  audit(req, 'candidate.viewed', 'candidate', c.id);
  res.json(c);
});

api.patch('/candidates/:id', (req, res) => {
  const b = req.body || {};
  const patch = {};
  if ('stage' in b) { if (!ALL_STAGES.includes(b.stage)) throw new HttpError(400, 'Unknown stage'); patch.stage = b.stage; }
  if ('next_follow_up' in b) patch.next_follow_up = dateOrNull(b.next_follow_up);
  if ('interviewer' in b) patch.interviewer = str(b.interviewer, 80) || null;
  if ('interview_at' in b) { const v = str(b.interview_at, 16); if (v && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v)) throw new HttpError(400, 'Invalid interview date'); patch.interview_at = v || null; }
  if ('score' in b) patch.score = intOrNull(b.score, 1, 10);
  if ('notes' in b) patch.notes = str(b.notes, 5000);
  if ('job_id' in b) patch.job_id = intOrNull(b.job_id, 1);
  const r = repo.updateCandidate(req.user, req.params.id, patch);
  if (r.changed.length) audit(req, 'candidate.updated', 'candidate', Number(req.params.id), { fields: r.changed, ...(patch.stage ? { stage: `${r.from} → ${patch.stage}` } : {}) });
  res.json(repo.candidateView(req.user, req.params.id));
});

api.get('/candidates/:id/cv', (req, res) => {
  const c = repo.getCandidate(req.user, req.params.id);
  if (!c.cv_file) throw new HttpError(404, 'No CV on file');
  if (c.cv_scan === 'infected') throw new HttpError(403, 'File blocked by virus scan');
  const buf = decryptBuffer(fs.readFileSync(path.join(config.cvDir, path.basename(c.cv_file))));
  const ext = c.cv_mime === 'application/pdf' ? 'pdf' : c.cv_mime === 'application/msword' ? 'doc' : 'docx';
  const safeName = `CV-${c.full_name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '_') || c.id}.${ext}`;
  audit(req, 'candidate.cv_downloaded', 'candidate', c.id);
  res.setHeader('Content-Type', c.cv_mime);
  res.setHeader('Content-Disposition', `attachment; filename="cv-${c.id}.${ext}"; filename*=UTF-8''${encodeURIComponent(safeName)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
});

api.get('/candidates/:id/export', staff, (req, res) => {
  const data = repo.exportCandidate(req.user, req.params.id);
  audit(req, 'candidate.exported', 'candidate', Number(req.params.id));
  res.setHeader('Content-Disposition', `attachment; filename="candidate-${req.params.id}-data.json"`);
  res.json(data);
});

api.post('/candidates/:id/erase', staff, (req, res) => {
  const c = repo.getCandidate(req.user, req.params.id);
  repo.anonymize(c.id);
  audit(req, 'candidate.erased', 'candidate', c.id, { reason: str(req.body?.reason, 200) || 'Manual erase' });
  res.json({ ok: true });
});

// ---------- jobs ----------
api.get('/jobs', (req, res) => res.json(repo.listJobs(req.user)));

function jobFields(b) {
  const f = {
    title: str(b.title, 100), department: str(b.department, 80) || null,
    salary_min: intOrNull(b.salary_min, 0, 10_000_000), salary_max: intOrNull(b.salary_max, 0, 10_000_000),
    skills: str(b.skills, 1000) || null, hiring_manager_id: intOrNull(b.hiring_manager_id, 1),
  };
  if (f.title.length < 2) throw new HttpError(400, 'Please give the job a title.');
  if (f.salary_min && f.salary_max && f.salary_min > f.salary_max) throw new HttpError(400, 'Minimum salary is higher than maximum.');
  return f;
}

api.post('/jobs', staff, (req, res) => {
  const f = jobFields(req.body || {});
  let slug = slugify(f.title), i = 1;
  while (db.prepare('SELECT 1 FROM jobs WHERE slug = ?').get(slug)) slug = `${slugify(f.title)}-${++i}`;
  const r = db.prepare('INSERT INTO jobs (title, slug, department, salary_min, salary_max, skills, hiring_manager_id, opened_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(f.title, slug, f.department, f.salary_min, f.salary_max, f.skills, f.hiring_manager_id, dateOrNull(req.body.opened_at) || today());
  audit(req, 'job.created', 'job', Number(r.lastInsertRowid), { title: f.title });
  res.json({ id: Number(r.lastInsertRowid), slug });
});

api.patch('/jobs/:id', staff, (req, res) => {
  const j = repo.assertJobAccess(req.user, Number(req.params.id));
  const b = req.body || {};
  if ('status' in b) {
    if (!['open', 'closed', 'filled'].includes(b.status)) throw new HttpError(400, 'Unknown status');
    db.prepare('UPDATE jobs SET status = ?, closed_at = ? WHERE id = ?').run(b.status, b.status === 'open' ? null : today(), j.id);
  } else {
    const f = jobFields({ ...j, ...b });
    db.prepare('UPDATE jobs SET title=?, department=?, salary_min=?, salary_max=?, skills=?, hiring_manager_id=? WHERE id=?')
      .run(f.title, f.department, f.salary_min, f.salary_max, f.skills, f.hiring_manager_id, j.id);
  }
  audit(req, 'job.updated', 'job', j.id, { fields: Object.keys(b) });
  res.json({ ok: true });
});

// ---------- reports ----------
api.get('/reports', (req, res) => { audit(req, 'report.viewed'); res.json(repo.reports(req.user)); });

// ---------- templates ----------
api.get('/templates', (req, res) => res.json(db.prepare('SELECT * FROM templates ORDER BY rowid').all()));
api.put('/templates/:key', staff, (req, res) => {
  const r = db.prepare('UPDATE templates SET name = ?, subject = ?, body = ? WHERE key = ?')
    .run(str(req.body?.name, 60), str(req.body?.subject, 150), str(req.body?.body, 4000), req.params.key);
  if (!r.changes) throw new HttpError(404, 'Template not found');
  audit(req, 'template.updated', 'template', null, { key: req.params.key });
  res.json({ ok: true });
});

// ---------- users (admin) ----------
api.get('/users/managers', staff, (req, res) =>
  res.json(db.prepare("SELECT id, name, role FROM users WHERE active = 1 ORDER BY name").all()));
api.get('/users', admin, (req, res) =>
  res.json(db.prepare('SELECT id, email, name, role, active, pending, requested_note, last_login_at, created_at FROM users ORDER BY pending DESC, name').all()));
api.post('/users', admin, (req, res) => {
  const b = req.body || {};
  if (!['admin', 'recruiter', 'manager'].includes(b.role)) throw new HttpError(400, 'Choose a role');
  if (!/^[^\s@]+@[^\s@]+$/.test(b.email || '')) throw new HttpError(400, 'Enter a valid email');
  const p = passwordProblem(b.password); if (p) throw new HttpError(400, p);
  try {
    const r = db.prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?,?,?,?)').run(str(b.email, 160), str(b.name, 80), b.role, hashPassword(b.password));
    audit(req, 'user.created', 'user', Number(r.lastInsertRowid), { role: b.role });
  } catch { throw new HttpError(409, 'A user with this email already exists'); }
  res.json({ ok: true });
});
api.post('/users/:id/approve', admin, (req, res) => {
  const id = Number(req.params.id);
  const role = ['admin', 'recruiter', 'manager'].includes(req.body?.role) ? req.body.role : 'manager';
  const r = db.prepare('UPDATE users SET pending = 0, active = 1, role = ? WHERE id = ? AND pending = 1').run(role, id);
  if (!r.changes) throw new HttpError(404, 'No pending request found');
  audit(req, 'user.approved', 'user', id, { role });
  res.json({ ok: true });
});
api.post('/users/:id/decline', admin, (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT email FROM users WHERE id = ? AND pending = 1').get(id);
  if (!u) throw new HttpError(404, 'No pending request found');
  db.prepare('DELETE FROM users WHERE id = ?').run(id); // data minimisation: nothing kept for declined requests
  audit(req, 'user.declined', 'user', id);
  res.json({ ok: true });
});

api.patch('/users/:id', admin, (req, res) => {
  const id = Number(req.params.id); const b = req.body || {};
  if (id === req.user.id && (b.active === false || (b.role && b.role !== 'admin'))) throw new HttpError(400, 'You cannot remove your own admin access.');
  if ('role' in b && ['admin', 'recruiter', 'manager'].includes(b.role)) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(b.role, id);
  if ('active' in b) { db.prepare('UPDATE users SET active = ? WHERE id = ?').run(b.active ? 1 : 0, id); if (!b.active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); }
  if (b.password) { const p = passwordProblem(b.password); if (p) throw new HttpError(400, p); db.prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(hashPassword(b.password), id); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); }
  audit(req, 'user.updated', 'user', id, { fields: Object.keys(b).filter((k) => k !== 'password').concat(b.password ? ['password_reset'] : []) });
  res.json({ ok: true });
});

// ---------- settings (admin) ----------
api.get('/settings', admin, (req, res) => res.json(repo.publicSettings()));
api.put('/settings', admin, (req, res) => {
  const b = req.body || {};
  if ('company_name' in b) repo.setSetting('company_name', str(b.company_name, 80));
  if ('retention_months' in b) repo.setSetting('retention_months', intOrNull(b.retention_months, 1, 60));
  if ('registration_open' in b) repo.setSetting('registration_open', b.registration_open ? 'true' : 'false');
  if ('allowed_domains' in b) repo.setSetting('allowed_domains', str(b.allowed_domains, 300).toLowerCase().replace(/[^a-z0-9.,\- ]/g, ''));
  if ('reminder_time' in b) { if (!/^\d{2}:\d{2}$/.test(b.reminder_time)) throw new HttpError(400, 'Invalid time'); repo.setSetting('reminder_time', b.reminder_time); }
  if ('consent_text' in b && str(b.consent_text, 3000) !== repo.getSetting('consent_text')) {
    repo.setSetting('consent_text', str(b.consent_text, 3000));
    repo.setSetting('consent_version', `${today()}-${Date.now().toString(36)}`); // new version for every wording change
  }
  audit(req, 'settings.updated', 'settings', null, { fields: Object.keys(b) });
  res.json(repo.publicSettings());
});
api.post('/retention/run', admin, (req, res) => { const n = runRetention(); audit(req, 'retention.manual_run', null, null, { anonymised: n }); res.json({ anonymised: n }); });

// ---------- audit log (admin) ----------
api.get('/audit', admin, (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  res.json(db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit));
});
