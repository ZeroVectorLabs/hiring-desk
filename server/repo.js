// Data access layer. Every query that returns candidate data goes through a
// scope check so hiring managers only ever see candidates for their own jobs.
import fs from 'node:fs';
import path from 'node:path';
import { db, tx } from './db.js';
import { config } from './config.js';
import { encrypt, decrypt, blindIndex, normEmail, normPhone } from './crypto.js';
import { today, nowIso, addDays, daysBetween, STAGES, ALL_STAGES, SOURCES, HttpError } from './util.js';

export const getSetting = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? '';
export const setSetting = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));
export function publicSettings() {
  const months = getSetting('retention_months');
  const company = getSetting('company_name');
  return {
    company_name: company,
    retention_months: Number(months),
    reminder_time: getSetting('reminder_time'),
    consent_version: getSetting('consent_version'),
    consent_text: getSetting('consent_text').replaceAll('{company}', company).replaceAll('{months}', months),
    consent_text_raw: getSetting('consent_text'),
    registration_open: getSetting('registration_open') === 'true',
    allowed_domains: getSetting('allowed_domains'),
  };
}

// ---------- scope ----------
function scope(user, alias = 'j') {
  if (user.role === 'manager') return { sql: ` AND ${alias}.hiring_manager_id = ?`, args: [user.id] };
  return { sql: '', args: [] };
}

// ---------- jobs ----------
export function listJobs(user, { includeClosed = true } = {}) {
  const s = scope(user);
  return db.prepare(`
    SELECT j.*, u.name AS manager_name,
      (SELECT COUNT(*) FROM candidates c WHERE c.job_id = j.id AND c.anonymized_at IS NULL) AS candidates,
      (SELECT COUNT(*) FROM candidates c WHERE c.job_id = j.id AND c.stage = 'New' AND c.anonymized_at IS NULL) AS new_count
    FROM jobs j LEFT JOIN users u ON u.id = j.hiring_manager_id
    WHERE 1=1 ${includeClosed ? '' : "AND j.status = 'open'"} ${s.sql}
    ORDER BY (j.status = 'open') DESC, j.opened_at DESC`).all(...s.args)
    .map((j) => ({ ...j, days_open: daysBetween(j.opened_at, j.closed_at || today()) }));
}
export function openJobsPublic() {
  return db.prepare("SELECT id, title, slug, department FROM jobs WHERE status = 'open' ORDER BY title").all();
}
export function getJobBySlug(slug) { return db.prepare("SELECT id, title, slug, department, status FROM jobs WHERE slug = ?").get(slug); }
export function assertJobAccess(user, jobId) {
  const s = scope(user);
  const j = db.prepare(`SELECT j.* FROM jobs j WHERE j.id = ? ${s.sql}`).get(jobId, ...s.args);
  if (!j) throw new HttpError(404, 'Job not found');
  return j;
}

// ---------- candidates ----------
function shape(c, full = false) {
  const out = {
    id: c.id, job_id: c.job_id, job_title: c.job_title, full_name: c.full_name,
    email: decrypt(c.email_enc), phone: decrypt(c.phone_enc),
    experience: c.experience, expected_salary: c.expected_salary, earliest_start: c.earliest_start,
    source: c.source, stage: c.stage, next_follow_up: c.next_follow_up,
    interviewer: c.interviewer, interview_at: c.interview_at, score: c.score,
    applied_at: c.applied_at, updated_at: c.updated_at, contacted_at: c.contacted_at, hired_at: c.hired_at,
    duplicate_of: c.duplicate_of, has_cv: !!c.cv_file, cv_scan: c.cv_scan, anonymized: !!c.anonymized_at,
  };
  if (full) {
    out.notes = decrypt(c.notes_enc);
    out.cv_name = decrypt(c.cv_name_enc);
    out.cv_size = c.cv_size;
    out.consent_version = c.consent_version;
    out.consent_at = c.consent_at;
    out.history = db.prepare(`SELECT h.from_stage, h.to_stage, h.changed_at, u.name AS by_name FROM stage_history h LEFT JOIN users u ON u.id = h.changed_by WHERE candidate_id = ? ORDER BY h.changed_at DESC, h.id DESC`).all(c.id);
    if (c.duplicate_of) {
      out.duplicates = db.prepare(`SELECT c.id, c.full_name, c.stage, c.applied_at, j.title AS job_title FROM candidates c JOIN jobs j ON j.id = c.job_id WHERE (c.id = ? OR c.duplicate_of = ?) AND c.id != ?`).all(c.duplicate_of, c.duplicate_of, c.id);
    }
  }
  return out;
}

export function listCandidates(user, f = {}) {
  const s = scope(user);
  const where = ['c.anonymized_at IS NULL'];
  const args = [];
  if (f.job) { where.push('c.job_id = ?'); args.push(Number(f.job)); }
  if (f.stage === 'active') where.push(`c.stage NOT IN ('Hired','Rejected','Withdrawn')`);
  else if (f.stage && ALL_STAGES.includes(f.stage)) { where.push('c.stage = ?'); args.push(f.stage); }
  if (f.source && SOURCES.includes(f.source)) { where.push('c.source = ?'); args.push(f.source); }
  if (f.q) { where.push('c.full_name LIKE ?'); args.push('%' + String(f.q).slice(0, 60).replace(/[%_]/g, '') + '%'); }
  const rows = db.prepare(`SELECT c.*, j.title AS job_title FROM candidates c JOIN jobs j ON j.id = c.job_id
     WHERE ${where.join(' AND ')} ${s.sql} ORDER BY c.applied_at DESC LIMIT 1000`).all(...args, ...s.args);
  return rows.map((r) => shape(r));
}

export function getCandidate(user, id) {
  const s = scope(user);
  const c = db.prepare(`SELECT c.*, j.title AS job_title FROM candidates c JOIN jobs j ON j.id = c.job_id WHERE c.id = ? ${s.sql}`).get(Number(id), ...s.args);
  if (!c) throw new HttpError(404, 'Candidate not found');
  return c;
}
export const candidateView = (user, id) => shape(getCandidate(user, id), true);

export function createCandidate(d) {
  const eIdx = blindIndex(normEmail(d.email));
  const pIdx = blindIndex(normPhone(d.phone));
  const dup = db.prepare('SELECT id, duplicate_of FROM candidates WHERE (email_idx = ? OR phone_idx = ?) AND anonymized_at IS NULL ORDER BY id LIMIT 1').get(eIdx, pIdx);
  const now = nowIso();
  return tx(() => {
    const r = db.prepare(`INSERT INTO candidates (job_id, full_name, email_enc, phone_enc, email_idx, phone_idx, experience, expected_salary,
      earliest_start, source, cv_file, cv_name_enc, cv_mime, cv_size, cv_scan, consent_version, consent_at, stage, next_follow_up, duplicate_of, applied_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'New',?,?,?,?)`).run(
      d.job_id, d.full_name, encrypt(d.email), encrypt(d.phone), eIdx, pIdx, d.experience, d.expected_salary,
      d.earliest_start, d.source, d.cv_file, encrypt(d.cv_name), d.cv_mime, d.cv_size, d.cv_scan, d.consent_version, now,
      today(), dup ? (dup.duplicate_of || dup.id) : null, now, now);
    const id = Number(r.lastInsertRowid);
    db.prepare('INSERT INTO stage_history (candidate_id, from_stage, to_stage, changed_by, changed_at) VALUES (?,?,?,?,?)').run(id, null, 'New', null, now);
    return { id, duplicate: !!dup };
  });
}

export function updateCandidate(user, id, patch) {
  const c = getCandidate(user, id);
  if (c.anonymized_at) throw new HttpError(409, 'This candidate was anonymised.');
  const sets = []; const args = []; const changed = [];
  const isManager = user.role === 'manager';
  const allowed = isManager ? ['score', 'notes', 'interviewer', 'interview_at'] : ['stage', 'next_follow_up', 'interviewer', 'interview_at', 'score', 'notes', 'job_id'];
  const now = nowIso();
  for (const [k, v] of Object.entries(patch)) {
    if (!allowed.includes(k)) continue;
    if (k === 'notes') { sets.push('notes_enc = ?'); args.push(encrypt(v)); }
    else { sets.push(`${k} = ?`); args.push(v); }
    changed.push(k);
  }
  if (patch.stage && patch.stage !== c.stage && !isManager) {
    if (patch.stage === 'Contacted' && !c.contacted_at) { sets.push('contacted_at = ?'); args.push(now); }
    if (patch.stage === 'Hired') { sets.push('hired_at = ?'); args.push(now); }
    if (['Hired', 'Rejected', 'Withdrawn'].includes(patch.stage) && !('next_follow_up' in patch)) { sets.push('next_follow_up = NULL'); }
    // Moving to "Contacted" with no follow-up date: default to 3 days later so nobody is forgotten.
    if (patch.stage === 'Contacted' && !('next_follow_up' in patch) && !c.next_follow_up) { sets.push('next_follow_up = ?'); args.push(addDays(today(), 3)); }
  }
  if (patch.job_id) assertJobAccess(user, patch.job_id);
  if (!sets.length) return { changed: [] };
  sets.push('updated_at = ?'); args.push(now);
  tx(() => {
    db.prepare(`UPDATE candidates SET ${sets.join(', ')} WHERE id = ?`).run(...args, c.id);
    if (patch.stage && patch.stage !== c.stage && !isManager) {
      db.prepare('INSERT INTO stage_history (candidate_id, from_stage, to_stage, changed_by, changed_at) VALUES (?,?,?,?,?)').run(c.id, c.stage, patch.stage, user.id, now);
      if (patch.stage === 'Hired') {
        const open = db.prepare("SELECT status FROM jobs WHERE id = ?").get(c.job_id);
        if (open?.status === 'open') db.prepare("UPDATE jobs SET status = 'filled', closed_at = ? WHERE id = ?").run(today(), c.job_id);
      }
    }
  });
  return { changed, from: c.stage };
}

// Right to erasure / retention: remove personal data, keep anonymous stats.
export function anonymize(id) {
  const c = db.prepare('SELECT * FROM candidates WHERE id = ?').get(id);
  if (!c || c.anonymized_at) return false;
  if (c.cv_file) {
    const p = path.join(config.cvDir, path.basename(c.cv_file));
    try { const sz = fs.statSync(p).size; fs.writeFileSync(p, Buffer.alloc(sz)); fs.unlinkSync(p); } catch {}
  }
  db.prepare(`UPDATE candidates SET full_name = 'Anonymised candidate', email_enc = NULL, phone_enc = NULL, email_idx = NULL, phone_idx = NULL,
    expected_salary = NULL, earliest_start = NULL, cv_file = NULL, cv_name_enc = NULL, cv_mime = NULL, cv_size = NULL,
    interviewer = NULL, notes_enc = NULL, next_follow_up = NULL, duplicate_of = NULL, anonymized_at = ? WHERE id = ?`).run(nowIso(), id);
  return true;
}

export function exportCandidate(user, id) {
  const v = candidateView(user, id);
  delete v.duplicates;
  return { exported_at: nowIso(), purpose: 'Data subject access request (PDPA s.30)', candidate: v };
}

// ---------- today's to-do ----------
export function todo(user) {
  const s = scope(user);
  const t = today();
  const base = `SELECT c.*, j.title AS job_title FROM candidates c JOIN jobs j ON j.id = c.job_id WHERE c.anonymized_at IS NULL
    AND c.stage NOT IN ('Hired','Rejected','Withdrawn') ${s.sql}`;
  const overdue = db.prepare(`${base} AND c.stage != 'New' AND c.next_follow_up < ? ORDER BY c.next_follow_up`).all(...s.args, t).map((r) => shape(r));
  const dueToday = db.prepare(`${base} AND c.stage != 'New' AND c.next_follow_up = ? ORDER BY c.full_name`).all(...s.args, t).map((r) => shape(r));
  const fresh = db.prepare(`${base} AND c.stage = 'New' ORDER BY c.applied_at`).all(...s.args).map((r) => shape(r));
  const upcoming = db.prepare(`${base} AND c.interview_at >= ? AND c.interview_at < ? ORDER BY c.interview_at`).all(...s.args, t, addDays(t, 8)).map((r) => shape(r));
  return { date: t, overdue, dueToday, fresh, upcoming };
}

// ---------- reports ----------
export function reports(user) {
  const s = scope(user);
  const t = today();
  const weekStart = addDays(t, -6);
  const monthStart = t.slice(0, 8) + '01';
  const jobs = listJobs(user);

  const cand = db.prepare(`SELECT c.id, c.job_id, c.stage, c.source, c.applied_at, c.hired_at FROM candidates c JOIN jobs j ON j.id = c.job_id WHERE 1=1 ${s.sql}`).all(...s.args);
  const local = (iso) => today(new Date(iso));

  const pipeline = jobs.filter((j) => j.status === 'open' || cand.some((c) => c.job_id === j.id)).map((j) => {
    const row = { job_id: j.id, title: j.title, status: j.status };
    for (const st of [...STAGES, 'Rejected', 'Withdrawn']) row[st] = cand.filter((c) => c.job_id === j.id && c.stage === st).length;
    return row;
  });

  const received = jobs.map((j) => ({
    title: j.title,
    week: cand.filter((c) => c.job_id === j.id && local(c.applied_at) >= weekStart).length,
    month: cand.filter((c) => c.job_id === j.id && local(c.applied_at) >= monthStart).length,
    total: cand.filter((c) => c.job_id === j.id).length,
  })).filter((r) => r.total > 0);

  const sources = SOURCES.map((src) => {
    const all = cand.filter((c) => c.source === src);
    const reached = all.filter((c) => db.prepare("SELECT 1 FROM stage_history WHERE candidate_id = ? AND to_stage IN ('Interview scheduled','Interviewed')").get(c.id)).length;
    const hired = all.filter((c) => c.stage === 'Hired').length;
    return { source: src, total: all.length, interviewed: reached, hired, hire_rate: all.length ? +(hired / all.length * 100).toFixed(1) : 0 };
  }).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);

  const tth = cand.filter((c) => c.stage === 'Hired' && c.hired_at).map((c) => {
    const j = jobs.find((x) => x.id === c.job_id);
    const firstCv = cand.filter((x) => x.job_id === c.job_id).map((x) => x.applied_at).sort()[0];
    return { title: j?.title, opened_at: j?.opened_at, hired_on: local(c.hired_at),
      days_from_open: daysBetween(j?.opened_at, local(c.hired_at)), days_from_first_cv: daysBetween(local(firstCv), local(c.hired_at)) };
  }).sort((a, b) => b.hired_on.localeCompare(a.hired_on));

  const funnel = STAGES.map((st, i) => ({
    stage: st,
    count: cand.filter((c) => {
      const reachedIdx = Math.max(...db.prepare('SELECT to_stage FROM stage_history WHERE candidate_id = ?').all(c.id).map((h) => STAGES.indexOf(h.to_stage)));
      return reachedIdx >= i;
    }).length,
  }));

  const active = cand.filter((c) => !['Hired', 'Rejected', 'Withdrawn'].includes(c.stage)).length;
  return {
    generated_at: nowIso(), date: t,
    kpis: {
      open_jobs: jobs.filter((j) => j.status === 'open').length,
      active_candidates: active,
      cvs_this_week: cand.filter((c) => local(c.applied_at) >= weekStart).length,
      cvs_this_month: cand.filter((c) => local(c.applied_at) >= monthStart).length,
      hires_this_year: cand.filter((c) => c.hired_at && local(c.hired_at).slice(0, 4) === t.slice(0, 4)).length,
      avg_time_to_hire: tth.length ? Math.round(tth.reduce((a, b) => a + b.days_from_open, 0) / tth.length) : null,
    },
    pipeline, received, sources, time_to_hire: tth, funnel,
    open_jobs: jobs.filter((j) => j.status === 'open').map((j) => ({ title: j.title, opened_at: j.opened_at, days_open: j.days_open, candidates: j.candidates, manager: j.manager_name })),
  };
}
