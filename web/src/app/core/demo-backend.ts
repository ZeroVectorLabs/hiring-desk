// GitHub Pages demo: a tiny copy of the server API that runs inside the browser.
// All data is FICTIONAL and lives only in this browser's localStorage. Nothing is sent anywhere,
// and CV files chosen on the demo form are never read or stored (only their name).
import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, delay, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { STAGES, ALL_STAGES, CLOSED, localDate, plusDays, jobPace, fmtDate } from './util';

const KEY = 'hiring-desk-demo-v3';
const PW = 'demo-password-2026';
const SOURCES = ['WhatsApp', 'Email', 'JobsDB', 'LinkedIn', 'Facebook', 'Friend', 'Other'];
const EXPERIENCE = ['Less than 1 year', '1–3 years', '3–5 years', '5–10 years', '10+ years'];

class Fail extends Error { constructor(public status: number, msg: string) { super(msg); } }

let db: any;

function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage may be unavailable */ } }
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* ignore */ }
  return seed();
}
/** A small, valid one-page PDF (plain ASCII text) for the demo CV viewer. */
function demoPdf(lines: [number, string][]) {
  const esc = (t: string) => t.replace(/[–—]/g, '-').normalize('NFKD').replace(/[^\x20-\x7E]/g, '').replace(/([\\()])/g, '\\$1');
  let y = 790; const ops = ['BT'];
  for (const [size, text] of lines) { ops.push(`/F1 ${size} Tf 1 0 0 1 56 ${y} Tm (${esc(text)}) Tj`); y -= size + 10; }
  ops.push('ET'); const stream = ops.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  return out + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
}

export function resetDemo() { db = seed(); save(); }

const now = () => new Date().toISOString();
const daysBetween = (a: string, b: string) => Math.round((+new Date(b) - +new Date(a)) / 86400000);
const isoAt = (date: string, h: number) => new Date(`${date}T${String(h).padStart(2, '0')}:15:00`).toISOString();
const id = (k: string) => (db.seq[k] = (db.seq[k] || 0) + 1);

function seed() {
  const T = localDate();
  db = { seq: {}, users: [], jobs: [], candidates: [], history: [], audit: [], fits: [], me: null, templates: [], settings: {
    company_name: 'Siam Supply Co. (demo)', retention_months: 12, reminder_time: '08:00', consent_version: '2026-12-v1',
    registration_open: true, allowed_domains: '',
    consent_text_raw: 'I agree that {company} may collect, use and store the personal data in this application and my CV for the purpose of recruitment for this and similar positions, for up to {months} months, in line with the Personal Data Protection Act B.E. 2562 (PDPA). I can ask to see, correct or delete my data at any time by contacting the HR team. (Wording to be confirmed by HR/legal.)',
  } };
  const user = (email: string, name: string, role: string) => { const u = { id: id('u'), email, name, role, active: true, pending: false, requested_note: null, created_at: now(), last_login_at: null }; db.users.push(u); return u.id; };
  const hr = user('nida@example.com', 'Nida Srisuk', 'admin');
  const sales = user('arisa@example.com', 'Arisa Thongdee', 'manager');
  const ops = user('krit@example.com', 'Krit Boonmee', 'manager');
  const job = (title: string, department: string, salary_min: number, salary_max: number, hiring_manager_id: number, ago: number, status = 'open', closedAgo: number | null = null, skills = '') => {
    const j = { id: id('j'), title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), department, salary_min, salary_max, skills, hiring_manager_id, status, opened_at: plusDays(-ago, T), closed_at: closedAgo === null ? null : plusDays(-closedAgo, T) };
    db.jobs.push(j); return j.id;
  };
  const jS = job('Sales Executive', 'Sales', 22000, 30000, sales, 26, 'open', null, 'B2B sales experience\nDriving licence\nGood English');
  const jW = job('Warehouse Supervisor', 'Operations', 25000, 32000, ops, 41, 'open', null, 'Team leadership\nWMS / Excel\nForklift licence a plus');
  const jA = job('Accounting Officer', 'Finance', 20000, 26000, hr, 12, 'open', null, 'Accounting degree\nExpress / SAP B1\nThai tax basics');
  const jC = job('Customer Service Rep', 'Sales', 16000, 20000, sales, 70, 'filled', 29);
  const people: any[] = [
    ['Somchai Jaidee', jS, 'WhatsApp', '1–3 years', 25000, 0, 'New'], ['Pimchanok Wongsa', jS, 'JobsDB', '3–5 years', 28000, 0, 'New'],
    ['Thanawat Chaiyo', jA, 'LinkedIn', '1–3 years', 23000, 1, 'New'], ['Kanokwan Saelim', jW, 'Facebook', '5–10 years', 31000, 1, 'New'],
    ['Natthaphon Rattana', jS, 'Friend', '1–3 years', 24000, 2, 'New'], ['Siriporn Kaewmanee', jA, 'JobsDB', '3–5 years', 25000, 6, 'Contacted', -2],
    ['Apichat Suwan', jW, 'WhatsApp', '5–10 years', 30000, 9, 'Contacted', -1], ['Ploy Chantarasorn', jS, 'LinkedIn', '3–5 years', 29000, 5, 'Contacted', 0],
    ['Wichai Phromma', jW, 'Email', '3–5 years', 28000, 11, 'Interviewed', 0], ['Ratchanee Boonyarit', jS, 'JobsDB', '1–3 years', 23000, 8, 'Contacted', 2],
    ['Chatchai Inthara', jS, 'WhatsApp', '3–5 years', 27000, 14, 'Interview scheduled', 3, { iv: 1, who: 'Arisa Thongdee' }],
    ['Malee Srisawat', jW, 'Friend', '10+ years', 32000, 18, 'Interview scheduled', 4, { iv: 2, who: 'Krit Boonmee' }],
    ['Jirayu Phanthong', jA, 'Email', '1–3 years', 21000, 7, 'Interview scheduled', 5, { iv: 4, who: 'Nida Srisuk' }],
    ['Sasithorn Meesuk', jS, 'Facebook', '1–3 years', 24000, 19, 'Interviewed', 1, { score: 8 }],
    ['Teerawat Nakorn', jW, 'JobsDB', '5–10 years', 33000, 25, 'Offer sent', 2, { score: 9 }],
    ['Orawan Pongsri', jS, 'JobsDB', 'Less than 1 year', 18000, 20, 'Rejected'], ['Kittipong Saetang', jW, 'Facebook', '1–3 years', 22000, 30, 'Withdrawn'],
    ['Nattaya Kongkaew', jA, 'JobsDB', 'Less than 1 year', 17000, 10, 'Rejected'], ['Prasert Wongchai', jC, 'WhatsApp', '1–3 years', 18000, 66, 'Hired', null, { score: 8 }],
    ['Duangjai Thipsuwan', jC, 'JobsDB', '1–3 years', 19000, 64, 'Rejected', null, { score: 6 }], ['Anucha Sombat', jC, 'Friend', 'Less than 1 year', 16000, 60, 'Rejected'],
    ['Wanida Chaiyasit', jS, 'WhatsApp', '3–5 years', 26000, 4, 'Contacted', 1],
    ['Rattana Somboon', jA, 'JobsDB', '3–5 years', 23000, 6, 'Phone screening', 2, { sc: 1 }],
    ['Thanakorn Ruangrit', jW, 'WhatsApp', '1–3 years', 21000, 8, 'Phone screening', 3, { sc: -1 }],
  ];
  people.forEach(([name, job_id, source, experience, salary, ago, stage, fu, x = {}], i) => {
    const applied = isoAt(plusDays(-ago, T), 9 + (i % 8));
    const c: any = { id: id('c'), job_id, full_name: name, email: `${name.split(' ')[0].toLowerCase()}.demo${i + 1}@example.com`, phone: `08${String(10000000 + (i + 1) * 7919).slice(0, 8)}`,
      experience, expected_salary: salary, earliest_start: plusDays(30, T), source, cv_name: `${name.replace(' ', '_')}_CV.pdf`, cv_scan: 'unscanned',
      consent_version: '2026-12-v1', consent_at: applied, stage: 'New', next_follow_up: null, interviewer: null, interview_at: null, score: x.score ?? null,
      notes: '', duplicate_of: null, applied_at: applied, updated_at: applied, contacted_at: null, hired_at: null, anonymized_at: null };
    db.candidates.push(c);
    db.history.push({ candidate_id: c.id, from_stage: null, to_stage: 'New', by: null, changed_at: applied });
    const target = STAGES.indexOf(stage);
    const path = stage === 'Rejected' || stage === 'Withdrawn' ? STAGES.slice(1, ago > 15 ? 4 : 2).concat(stage) : STAGES.slice(1, target + 1);
    let prev = 'New';
    path.forEach((st, k) => {
      const at = isoAt(plusDays(-ago + Math.min(ago, Math.round((k + 1) * ago / (path.length + 1))), T), 10 + k);
      db.history.push({ candidate_id: c.id, from_stage: prev, to_stage: st, by: hr, changed_at: at });
      if (st === 'Contacted') c.contacted_at = at; if (st === 'Hired') c.hired_at = at; c.updated_at = at; prev = st;
    });
    c.stage = stage; c.next_follow_up = fu === undefined || fu === null ? null : plusDays(fu, T);
    c.interviewer = x.who ?? (target >= STAGES.indexOf('Interview scheduled') ? 'Arisa Thongdee' : null);
    c.screen_at = x.sc !== undefined ? `${plusDays(x.sc, T)}T${15 + x.sc}:30` : null;
    c.interview_at = x.iv ? `${plusDays(x.iv, T)}T${10 + x.iv}:00` : null;
  });
  [['Kannika Phrommin', 'Sales, English, B2B', '3–5 years', [jS]], ['Surasak Thongchai', 'Warehouse, forklift licence', '5–10 years', [jW]], ['Lalita Wongkham', 'Accounting, SAP B1', '1–3 years', [jA]], ['Pornthip Saengdao', 'Customer service, Thai/English', '1–3 years', []]]
    .forEach(([name, tags, exp, fit]: any, k) => {
      const t = isoAt(plusDays(-40 - k * 9, T), 10);
      const c: any = { id: id('c'), job_id: null, full_name: name, email: null, phone: `08${String(20000000 + k * 3571).slice(0, 8)}`, experience: exp, expected_salary: null, earliest_start: null,
        source: 'Old CV', cv_name: name.replace(' ', '_') + '.pdf', cv_scan: 'unscanned', tags, consent_version: 'staff-upload', consent_basis: 'CV sent by the candidate (Old CV); confirmed by HR on upload', consent_at: t,
        stage: 'New', next_follow_up: null, interviewer: null, interview_at: null, score: null, notes: '', duplicate_of: null, applied_at: t, updated_at: t, contacted_at: null, hired_at: null, anonymized_at: null };
      db.candidates.push(c); db.history.push({ candidate_id: c.id, from_stage: null, to_stage: 'New', by: hr, changed_at: t });
      fit.forEach((j: number) => db.fits.push({ candidate_id: c.id, job_id: j }));
    });
  const dup: any = { ...db.candidates[0], id: id('c'), job_id: jW, source: 'Email', phone: '0899999999', stage: 'New', duplicate_of: db.candidates[0].id, applied_at: isoAt(T, 8), updated_at: isoAt(T, 8) };
  db.candidates.push(dup); db.history.push({ candidate_id: dup.id, from_stage: null, to_stage: 'New', by: null, changed_at: dup.applied_at });
  db.templates = [
    { key: 'invite', name: 'Interview invite', subject: 'Interview invitation – {position}', body: 'Hi {name},\n\nThank you for applying for the {position} role at {company}. We would like to invite you to an interview on {interview_date}.\n\nPlease reply to confirm this time works for you.\n\nBest regards,\n{sender}' },
    { key: 'reject', name: 'Polite rejection', subject: 'Your application – {position}', body: 'Hi {name},\n\nThank you for your interest in the {position} role at {company} and for the time you spent with us. After careful consideration we have decided to move forward with other candidates.\n\nWe wish you every success in your search.\n\nBest regards,\n{sender}' },
    { key: 'offer', name: 'Job offer', subject: 'Job offer – {position}', body: 'Hi {name},\n\nWe are delighted to offer you the position of {position} at {company}. Your formal offer letter with salary, start date and conditions will follow.\n\nPlease let us know if you have any questions.\n\nBest regards,\n{sender}' },
    { key: 'followup', name: 'Check interest', subject: 'Your application – {position}', body: 'Hi {name},\n\nThanks for applying for {position} at {company}. Are you available for a short call this week to talk about the role, your expected salary and availability?\n\nBest regards,\n{sender}' },
  ];
  const r = db; return r;
}

// ---------- helpers mirroring the server ----------
const me = () => db.users.find((u: any) => u.id === db.me && u.active) || null;
function audit(action: string, entity: string | null = null, entity_id: number | null = null, detail: any = null) {
  const u = me();
  db.audit.unshift({ id: id('a'), at: now(), user_email: u?.email ?? null, action, entity, entity_id, detail: detail ? JSON.stringify(detail) : null });
  db.audit = db.audit.slice(0, 500);
}
export const pubSettings = () => {
  const s = db.settings;
  return { ...s, consent_text: s.consent_text_raw.replaceAll('{company}', s.company_name).replaceAll('{months}', String(s.retention_months)) };
};
const visibleJobs = (u: any) => db.jobs.filter((j: any) => u.role !== 'manager' || j.hiring_manager_id === u.id);
const jobOf = (c: any) => db.jobs.find((j: any) => j.id === c.job_id);
function visibleCands(u: any) { const ids = new Set(visibleJobs(u).map((j: any) => j.id)); return db.candidates.filter((c: any) => ids.has(c.job_id) || (c.job_id == null && u.role !== 'manager')); }
const inPipeline = (c: any) => c.job_id != null;
function nowLocal() { const d = new Date(); return localDate(d) + 'T' + d.toTimeString().slice(0, 5); }
function shape(c: any, full = false) {
  const o: any = { ...c, job_title: jobOf(c)?.title ?? 'Talent pool', in_pool: c.job_id == null, has_cv: !!(c.cv_name || c.cv_path), anonymized: !!c.anonymized_at,
    fits: (db.fits || []).filter((f: any) => f.candidate_id === c.id).map((f: any) => ({ job_id: f.job_id, title: db.jobs.find((j: any) => j.id === f.job_id)?.title })).filter((f: any) => f.title) };
  if (!full) delete o.notes;
  if (full) {
    o.history = db.history.filter((h: any) => h.candidate_id === c.id).map((h: any) => ({ ...h, by_name: db.users.find((u: any) => u.id === h.by)?.name })).sort((a: any, b: any) => b.changed_at.localeCompare(a.changed_at));
    if (c.duplicate_of) o.duplicates = db.candidates.filter((x: any) => (x.id === c.duplicate_of || x.duplicate_of === c.duplicate_of) && x.id !== c.id).map((x: any) => ({ id: x.id, full_name: x.full_name, stage: x.stage, applied_at: x.applied_at, job_title: jobOf(x)?.title }));
  }
  return o;
}
function getCand(u: any, cid: number) { const c = visibleCands(u).find((x: any) => x.id === cid); if (!c) throw new Fail(404, 'Candidate not found'); return c; }
const pwProblem = (pw: string) => !pw || pw.length < 12 ? 'Password must be at least 12 characters.' : null;
const listJobs = (u: any) => visibleJobs(u).map((j: any) => ({ ...j, manager_name: db.users.find((x: any) => x.id === j.hiring_manager_id)?.name,
  candidates: db.candidates.filter((c: any) => c.job_id === j.id && !c.anonymized_at).length,
  new_count: db.candidates.filter((c: any) => c.job_id === j.id && c.stage === 'New' && !c.anonymized_at).length,
  pool_fit: (db.fits || []).filter((f: any) => f.job_id === j.id && db.candidates.some((c: any) => c.id === f.candidate_id && c.job_id == null && !c.anonymized_at)).length,
  days_open: daysBetween(j.opened_at, j.closed_at || localDate()) })).map((j: any) => ({ ...j,
  pace: jobPace(j, db.candidates.filter((c: any) => c.job_id === j.id && !c.anonymized_at && !CLOSED.includes(c.stage)).map((c: any) => c.stage)) })).sort((a: any, b: any) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.opened_at.localeCompare(a.opened_at));

function todo(u: any) {
  const t = localDate();
  const act = visibleCands(u).filter((c: any) => inPipeline(c) && !c.anonymized_at && !CLOSED.includes(c.stage));
  return {
    date: t,
    overdue: act.filter((c: any) => c.stage !== 'New' && c.next_follow_up && c.next_follow_up < t).sort((a: any, b: any) => a.next_follow_up.localeCompare(b.next_follow_up)).map((c: any) => shape(c)),
    dueToday: act.filter((c: any) => c.stage !== 'New' && c.next_follow_up === t).map((c: any) => shape(c)),
    screenResult: act.filter((c: any) => c.stage === 'Phone screening' && c.screen_at && !c.screen_outcome && c.screen_at <= nowLocal()).map((c: any) => shape(c)),
    fresh: act.filter((c: any) => c.stage === 'New').sort((a: any, b: any) => a.applied_at.localeCompare(b.applied_at)).map((c: any) => shape(c)),
    upcoming: act.flatMap((c: any) => [c.screen_at && { kind: 'Phone screen', at: c.screen_at, c }, c.interview_at && { kind: 'Interview', at: c.interview_at, c }].filter(Boolean))
      .filter((e: any) => e.at >= t && e.at < plusDays(8, t)).sort((a: any, b: any) => a.at.localeCompare(b.at)).map((e: any) => ({ ...shape(e.c), kind: e.kind, at: e.at })),
    needScreen: act.filter((c: any) => c.stage === 'Contacted' && !c.screen_at).sort((a: any, b: any) => (a.contacted_at || '').localeCompare(b.contacted_at || '')).map((c: any) => shape(c)),
  };
}

function reports(u: any) {
  const t = localDate(), week = plusDays(-6, t), month = t.slice(0, 8) + '01';
  const jobs = listJobs(u), all = visibleCands(u), cand = all.filter(inPipeline), local = (iso: string) => localDate(new Date(iso));
  const reached = (c: any) => Math.max(-1, ...db.history.filter((h: any) => h.candidate_id === c.id).map((h: any) => STAGES.indexOf(h.to_stage)));
  const tth = cand.filter((c: any) => c.stage === 'Hired' && c.hired_at).map((c: any) => {
    const j = jobOf(c); const first = cand.filter((x: any) => x.job_id === c.job_id).map((x: any) => x.applied_at).sort()[0];
    return { title: j.title, opened_at: j.opened_at, hired_on: local(c.hired_at), days_from_open: daysBetween(j.opened_at, local(c.hired_at)), days_from_first_cv: daysBetween(local(first), local(c.hired_at)) };
  });
  return {
    generated_at: now(), date: t,
    kpis: { open_jobs: jobs.filter((j: any) => j.status === 'open').length, active_candidates: cand.filter((c: any) => !CLOSED.includes(c.stage) && !c.anonymized_at).length,
      cvs_this_week: cand.filter((c: any) => local(c.applied_at) >= week).length, cvs_this_month: cand.filter((c: any) => local(c.applied_at) >= month).length,
      pool_size: all.filter((c: any) => !inPipeline(c) && !c.anonymized_at).length,
      hires_this_year: cand.filter((c: any) => c.hired_at && local(c.hired_at).slice(0, 4) === t.slice(0, 4)).length,
      avg_time_to_hire: tth.length ? Math.round(tth.reduce((a: number, b: any) => a + b.days_from_open, 0) / tth.length) : null },
    pipeline: jobs.filter((j: any) => j.status === 'open' || cand.some((c: any) => c.job_id === j.id)).map((j: any) => {
      const row: any = { job_id: j.id, title: j.title, status: j.status };
      for (const st of ALL_STAGES) row[st] = cand.filter((c: any) => c.job_id === j.id && c.stage === st).length; return row; }),
    received: jobs.map((j: any) => ({ title: j.title, week: cand.filter((c: any) => c.job_id === j.id && local(c.applied_at) >= week).length,
      month: cand.filter((c: any) => c.job_id === j.id && local(c.applied_at) >= month).length, total: cand.filter((c: any) => c.job_id === j.id).length })).filter((r: any) => r.total),
    sources: SOURCES.map((s) => { const all = cand.filter((c: any) => c.source === s); const hired = all.filter((c: any) => c.stage === 'Hired').length;
      return { source: s, total: all.length, interviewed: all.filter((c: any) => db.history.some((h: any) => h.candidate_id === c.id && ['Interview scheduled', 'Interviewed'].includes(h.to_stage))).length, hired, hire_rate: all.length ? Math.round(hired / all.length * 100) : 0 };
    }).filter((r) => r.total).sort((a, b) => b.total - a.total),
    time_to_hire: tth,
    funnel: STAGES.map((st, i) => ({ stage: st, count: cand.filter((c: any) => reached(c) >= i).length })),
    open_jobs: jobs.filter((j: any) => j.status === 'open').map((j: any) => ({ title: j.title, opened_at: j.opened_at, days_open: j.days_open, target_days: j.target_days || 30, pace: j.pace, candidates: j.candidates, manager: j.manager_name })),
    monthly: Array.from({ length: 12 }, (_, i) => { const d = new Date(t + 'T12:00:00'); d.setDate(1); d.setMonth(d.getMonth() - 11 + i); const mo = localDate(d).slice(0, 7);
      const inMo = all.filter((c: any) => local(c.applied_at).slice(0, 7) === mo);
      return { month: mo, cvs: inMo.length, applied: inMo.filter((c: any) => c.consent_version !== 'staff-upload').length, uploaded: inMo.filter((c: any) => c.consent_version === 'staff-upload').length,
        in_pool_now: inMo.filter((c: any) => c.job_id == null && !c.anonymized_at).length, hired: all.filter((c: any) => c.hired_at && local(c.hired_at).slice(0, 7) === mo).length }; }),
  };
}

function anonymize(c: any) {
  Object.assign(c, { full_name: 'Anonymised candidate', email: null, phone: null, expected_salary: null, earliest_start: null, cv_name: null, interviewer: null, notes: '', next_follow_up: null, duplicate_of: null, anonymized_at: now() });
}

// ---------- router ----------
/** Shared read logic (today list, reports, candidate shapes…). The Supabase backend reuses it on a snapshot of the rows the signed-in person may see. */
export function useSnapshot(snapshot: any) { db = snapshot; }
export function handle(method: string, path: string, q: URLSearchParams, b: any): any {
  const u = me();
  const m = (re: RegExp) => path.match(re);
  if (method === 'GET' && path === '/session') return {
    needsSetup: false, user: u ? { id: u.id, email: u.email, name: u.name, role: u.role } : null, csrf: u ? 'demo' : null, settings: u ? pubSettings() : null,
    stages: STAGES, exitStages: ['Rejected', 'Withdrawn'], sources: SOURCES, publicUrl: location.origin + location.pathname.replace(/[^/]*$/, ''),
    applyTemplate: location.origin + location.pathname.replace(/[^/]*$/, '') + '#/apply/{slug}',
    reminders: { email: false, teams: false, clamav: false }, registrationOpen: !!db.settings.registration_open,
    pendingUsers: u?.role === 'admin' ? db.users.filter((x: any) => x.pending).length : 0, demo: true,
  };
  if (method === 'POST' && path === '/login') {
    const x = db.users.find((y: any) => y.email === String(b?.email || '').trim().toLowerCase());
    if (!x || b?.password !== (x.password || PW)) throw new Fail(401, 'Email or password is incorrect.');
    if (x.pending) throw new Fail(401, 'Your account is waiting for an administrator to approve it. You will be able to sign in once approved.');
    if (!x.active) throw new Fail(401, 'Email or password is incorrect.');
    db.me = x.id; x.last_login_at = now(); audit('auth.login', 'user', x.id); return { ok: true };
  }
  if (method === 'POST' && path === '/logout') { if (u) audit('auth.logout', 'user', u.id); db.me = null; return { ok: true }; }
  if (method === 'POST' && path === '/register') {
    if (!db.settings.registration_open) throw new Fail(403, 'Registration is closed. Ask your HR administrator for access.');
    const email = String(b?.email || '').trim().toLowerCase(), name = String(b?.name || '').trim();
    if (name.length < 2) throw new Fail(400, 'Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Fail(400, 'Please enter a valid work email.');
    const domains = String(db.settings.allowed_domains || '').split(',').map((d: string) => d.trim().replace(/^@/, '')).filter(Boolean);
    if (domains.length && !domains.includes(email.split('@')[1])) throw new Fail(400, `Please use your company email (${domains.map((d: string) => '@' + d).join(', ')}).`);
    const p = pwProblem(b?.password); if (p) throw new Fail(400, p);
    if (!db.users.some((x: any) => x.email === email)) {
      db.users.push({ id: id('u'), email, name, role: 'manager', active: false, pending: true, requested_note: b?.note || null, created_at: now(), last_login_at: null, password: b.password });
      audit('user.registration_requested', 'user', null, { email });
    }
    return { ok: true };
  }
  if (method === 'GET' && path === '/public/info') {
    const s = pubSettings();
    return { company_name: s.company_name, consent_text: s.consent_text, consent_version: s.consent_version, jobs: db.jobs.filter((j: any) => j.status === 'open'), sources: SOURCES, experience: EXPERIENCE, max_upload_mb: 10 };
  }
  if (method === 'POST' && path === '/public/apply') {
    const f = (k: string) => String(b.get(k) ?? '').trim();
    const job = db.jobs.find((j: any) => j.slug === f('job') && j.status === 'open');
    if (!job) throw new Fail(400, 'This job is no longer open.');
    if (f('full_name').length < 2) throw new Fail(400, 'Please enter your full name.');
    if (!/^[+\d][\d\s\-()]{6,}$/.test(f('phone'))) throw new Fail(400, 'Please enter a valid phone number.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f('email'))) throw new Fail(400, 'Please enter a valid email address.');
    if (!EXPERIENCE.includes(f('experience'))) throw new Fail(400, 'Please choose your years of experience.');
    if (!SOURCES.includes(f('source'))) throw new Fail(400, 'Please tell us how you heard about the job.');
    if (f('consent') !== 'yes') throw new Fail(400, 'Please tick the consent box to apply.');
    const file = b.get('cv') as File | null;
    if (!file || !file.name) throw new Fail(400, 'Please attach your CV (PDF or Word).');
    if (!/\.(pdf|docx?)$/i.test(file.name)) throw new Fail(400, 'Your CV must be a PDF or Word file (.pdf, .doc, .docx).');
    const dup = db.candidates.find((c: any) => !c.anonymized_at && (c.email === f('email').toLowerCase() || c.phone === f('phone')));
    const c: any = { id: id('c'), job_id: job.id, full_name: f('full_name'), email: f('email').toLowerCase(), phone: f('phone'), experience: f('experience'),
      expected_salary: Number(f('expected_salary').replace(/[, ]/g, '')) || null, earliest_start: f('earliest_start') || null, source: f('source'),
      cv_name: file.name, cv_scan: 'unscanned', consent_version: f('consent_version'), consent_at: now(), stage: 'New', next_follow_up: null, interviewer: null,
      interview_at: null, score: null, notes: '', duplicate_of: dup ? (dup.duplicate_of || dup.id) : null, applied_at: now(), updated_at: now(), contacted_at: null, hired_at: null, anonymized_at: null };
    db.candidates.push(c); db.history.push({ candidate_id: c.id, from_stage: null, to_stage: 'New', by: null, changed_at: c.applied_at });
    audit('candidate.applied', 'candidate', c.id, { job: job.title }); return { ok: true };
  }

  if (!u) throw new Fail(401, 'Please sign in');
  const staff = u.role !== 'manager', admin = u.role === 'admin';
  const need = (ok: boolean) => { if (!ok) throw new Fail(403, 'You do not have access to this.'); };

  if (method === 'GET' && path === '/today') return todo(u);
  if (method === 'GET' && path === '/digest') { const t = todo(u); return { ...t, text: `Recruitment to-do for ${fmtDate(t.date)}\n\nOverdue (${t.overdue.length})\n${t.overdue.map((c: any) => `• ${c.full_name} — ${c.job_title}`).join('\n')}\n\nReply today (${t.dueToday.length})\n${t.dueToday.map((c: any) => `• ${c.full_name} — ${c.job_title}`).join('\n')}\n\nNew (${t.fresh.length})\n${t.fresh.map((c: any) => `• ${c.full_name} — ${c.job_title}`).join('\n')}` }; }
  if (method === 'POST' && path === '/digest/send') throw new Fail(400, 'Email and Teams reminders work in the installed version, not in this demo.');

  if (method === 'GET' && path === '/candidates') {
    const pool = q.get('pool') === '1', fit = q.get('fit');
    let l = visibleCands(u).filter((c: any) => !c.anonymized_at && (pool ? !inPipeline(c) : inPipeline(c)));
    if (fit) l = l.filter((c: any) => (db.fits || []).some((f: any) => f.candidate_id === c.id && f.job_id === +fit));
    const st = pool ? null : q.get('stage'), job = q.get('job'), src = q.get('source'), s = (q.get('q') || '').toLowerCase();
    if (job) l = l.filter((c: any) => c.job_id === +job);
    if (st === 'active') l = l.filter((c: any) => !CLOSED.includes(c.stage)); else if (st) l = l.filter((c: any) => c.stage === st);
    if (src) l = l.filter((c: any) => c.source === src);
    if (s) l = l.filter((c: any) => (c.full_name + ' ' + (c.tags || '')).toLowerCase().includes(s));
    return l.sort((a: any, b2: any) => b2.applied_at.localeCompare(a.applied_at)).map((c: any) => shape(c));
  }
  let mm = m(/^\/candidates\/(\d+)$/);
  if (mm && method === 'GET') { const c = getCand(u, +mm[1]); audit('candidate.viewed', 'candidate', c.id); return shape(c, true); }
  if (mm && method === 'PATCH') {
    const c = getCand(u, +mm[1]); if (c.anonymized_at) throw new Fail(409, 'This candidate was anonymised.');
    const allowed = staff ? ['stage', 'next_follow_up', 'interviewer', 'interview_at', 'screen_at', 'screen_note', 'screen_outcome', 'score', 'notes'] : ['score', 'notes', 'interviewer', 'interview_at'];
    const t = now(); const changed: string[] = [];
    if (b.stage && b.stage !== c.stage && staff) {
      if (!ALL_STAGES.includes(b.stage)) throw new Fail(400, 'Unknown stage');
      if (b.stage === 'Contacted' && !c.contacted_at) c.contacted_at = t;
      if (b.stage === 'Contacted' && !('next_follow_up' in b) && !c.next_follow_up) c.next_follow_up = plusDays(3);
      if (b.stage === 'Hired') { c.hired_at = t; const j = jobOf(c); if (j.status === 'open') { j.status = 'filled'; j.closed_at = localDate(); } }
      if (CLOSED.includes(b.stage) && !('next_follow_up' in b)) c.next_follow_up = null;
      db.history.push({ candidate_id: c.id, from_stage: c.stage, to_stage: b.stage, by: u.id, changed_at: t });
    }
    for (const k of allowed) if (k in b) { c[k] = b[k] === '' ? null : b[k]; changed.push(k); }
    c.updated_at = t; audit('candidate.updated', 'candidate', c.id, { fields: changed }); return shape(c, true);
  }
  if (method === 'POST' && path === '/candidates/upload') {
    need(staff); const files = b.getAll('files') as File[]; const meta = JSON.parse(String(b.get('meta') || '[]')); let added = 0; const failed: string[] = [];
    files.forEach((file, i) => {
      const x = meta[i] || {};
      if (!/\.(pdf|docx?)$/i.test(file.name)) { failed.push(`${x.full_name || file.name}: not a PDF or Word file`); return; }
      const t = now(); const jid = +b.get('job_id') || null;
      const c: any = { id: id('c'), job_id: jid, full_name: x.full_name, email: x.email || null, phone: x.phone || null, experience: x.experience || null, expected_salary: null, earliest_start: null,
        source: String(b.get('source') || 'Old CV'), cv_name: file.name, cv_scan: 'unscanned', tags: x.tags || null, consent_version: 'staff-upload', consent_basis: String(b.get('consent_basis')), consent_at: t,
        stage: 'New', next_follow_up: null, interviewer: null, interview_at: null, score: null, notes: '', duplicate_of: null, applied_at: t, updated_at: t, contacted_at: null, hired_at: null, anonymized_at: null };
      db.candidates.push(c); db.history.push({ candidate_id: c.id, from_stage: null, to_stage: 'New', by: u.id, changed_at: t }); added++;
    });
    audit('candidate.added_by_staff', 'candidate', null, { count: added }); return { added, failed };
  }
  mm = m(/^\/candidates\/(\d+)\/fits$/);
  if (mm) { need(staff); const cid = +mm[1]; getCand(u, cid); db.fits = (db.fits || []).filter((f: any) => f.candidate_id !== cid).concat((b.job_ids || []).map((j: number) => ({ candidate_id: cid, job_id: +j }))); return shape(getCand(u, cid), true); }
  mm = m(/^\/candidates\/(\d+)\/move$/);
  if (mm) { need(staff); const c = getCand(u, +mm[1]); c.job_id = +b.job_id; c.stage = 'New'; c.updated_at = now(); db.history.push({ candidate_id: c.id, from_stage: 'Talent pool', to_stage: 'New', by: u.id, changed_at: now() }); return shape(c, true); }
  mm = m(/^\/candidates\/(\d+)\/pool$/);
  if (mm) { need(staff); const c = getCand(u, +mm[1]); c.job_id = null; c.stage = 'New'; c.next_follow_up = null; c.screen_at = null; c.interview_at = null; c.updated_at = now(); db.history.push({ candidate_id: c.id, from_stage: null, to_stage: 'Talent pool', by: u.id, changed_at: now() }); audit('candidate.moved_to_pool', 'candidate', c.id); return shape(c, true); }
  mm = m(/^\/candidates\/(\d+)\/cv$/);
  if (mm) { const c = getCand(u, +mm[1]); audit('candidate.cv_downloaded', 'candidate', c.id); const job = db.jobs.find((j: any) => j.id === c.job_id);
    return { __file: true, name: `CV-${c.full_name.replace(/\s+/g, '_')}-DEMO.pdf`, type: 'application/pdf', body: demoPdf([
      [26, c.full_name], [11, `${job?.title ?? 'Talent pool'} candidate  |  ${c.phone || ''}  |  ${c.email || ''}`], [11, ' '],
      [14, 'Profile'], [11, `${c.experience || 'Some'} of experience. Reliable, organised and good with customers.`], [11, ' '],
      [14, 'Experience'], [11, '2022 - now   Example Co., Bangkok'], [11, '2019 - 2022   Sample Trading Ltd.'], [11, ' '],
      [14, 'Skills'], [11, (c.tags || 'Excel, English, teamwork')], [11, ' '], [11, ' '],
      [9, 'DEMO - fictional CV. No real CV is stored in the online demo.']]) }; }
  mm = m(/^\/candidates\/(\d+)\/export$/);
  if (mm) { need(staff); const c = getCand(u, +mm[1]); audit('candidate.exported', 'candidate', c.id); return { __file: true, name: `candidate-${c.id}-data.json`, type: 'application/json', body: JSON.stringify({ exported_at: now(), purpose: 'Data subject access request (PDPA s.30)', candidate: shape(c, true) }, null, 2) }; }
  if ((mm = m(/^\/candidates\/(\d+)$/)) && method === 'DELETE') { need(staff); const c = getCand(u, +mm[1]); db.candidates = db.candidates.filter((x: any) => x !== c); db.history = db.history.filter((h: any) => h.candidate_id !== c.id); db.fits = (db.fits || []).filter((f: any) => f.candidate_id !== c.id); audit('candidate.deleted', 'candidate', c.id); return { ok: true }; }
  if ((mm = m(/^\/jobs\/(\d+)$/)) && method === 'DELETE') { need(staff); const jid = +mm[1]; let moved = 0; db.candidates.forEach((c: any) => { if (c.job_id === jid) { c.job_id = null; moved++; } }); db.fits = (db.fits || []).filter((f: any) => f.job_id !== jid); db.jobs = db.jobs.filter((j: any) => j.id !== jid); audit('job.deleted', 'job', jid); return { moved }; }
  mm = m(/^\/candidates\/(\d+)\/erase$/);
  if (mm) { need(staff); const c = getCand(u, +mm[1]); anonymize(c); audit('candidate.erased', 'candidate', c.id); return { ok: true }; }

  if (method === 'GET' && path === '/jobs') return listJobs(u);
  if (method === 'POST' && path === '/jobs') {
    need(staff); if (String(b.title || '').trim().length < 2) throw new Fail(400, 'Please give the job a title.');
    let slug = String(b.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), i = 1; const base = slug;
    while (db.jobs.some((j: any) => j.slug === slug)) slug = `${base}-${++i}`;
    const j = { id: id('j'), title: b.title.trim(), slug, department: b.department || null, salary_min: +b.salary_min || null, salary_max: +b.salary_max || null, skills: b.skills || null, hiring_manager_id: +b.hiring_manager_id || null, target_days: +b.target_days || 30, status: 'open', opened_at: localDate(), closed_at: null };
    db.jobs.push(j); audit('job.created', 'job', j.id, { title: j.title }); return { id: j.id, slug };
  }
  mm = m(/^\/jobs\/(\d+)$/);
  if (mm && method === 'PATCH') {
    need(staff); const j = visibleJobs(u).find((x: any) => x.id === +mm![1]); if (!j) throw new Fail(404, 'Job not found');
    if ('status' in b) { j.status = b.status; j.closed_at = b.status === 'open' ? null : localDate(); }
    else Object.assign(j, { title: b.title, department: b.department || null, salary_min: +b.salary_min || null, salary_max: +b.salary_max || null, skills: b.skills || null, hiring_manager_id: +b.hiring_manager_id || null, target_days: +b.target_days || 30 });
    audit('job.updated', 'job', j.id); return { ok: true };
  }
  if (method === 'GET' && path === '/reports') return reports(u);
  if (method === 'GET' && path === '/templates') return db.templates;
  mm = m(/^\/templates\/(\w+)$/);
  if (mm && method === 'PUT') { need(staff); const t = db.templates.find((x: any) => x.key === mm![1]); Object.assign(t, { name: b.name, subject: b.subject, body: b.body }); audit('template.updated', 'template'); return { ok: true }; }
  if (method === 'GET' && path === '/users/managers') { need(staff); return db.users.filter((x: any) => x.active).map((x: any) => ({ id: x.id, name: x.name, role: x.role })); }
  if (method === 'GET' && path === '/users') { need(admin); return [...db.users].sort((a: any, b2: any) => +b2.pending - +a.pending || a.name.localeCompare(b2.name)).map(({ password, ...x }: any) => x); }
  if (method === 'POST' && path === '/users') {
    need(admin); const p = pwProblem(b.password); if (p) throw new Fail(400, p);
    if (db.users.some((x: any) => x.email === String(b.email).toLowerCase())) throw new Fail(409, 'A user with this email already exists');
    db.users.push({ id: id('u'), email: String(b.email).toLowerCase(), name: b.name, role: b.role, active: true, pending: false, created_at: now(), last_login_at: null, password: b.password });
    audit('user.created', 'user', null, { role: b.role }); return { ok: true };
  }
  mm = m(/^\/users\/(\d+)\/(approve|decline)$/);
  if (mm) {
    need(admin); const x = db.users.find((y: any) => y.id === +mm![1] && y.pending); if (!x) throw new Fail(404, 'No pending request found');
    if (mm[2] === 'approve') { Object.assign(x, { pending: false, active: true, role: b.role || 'manager' }); audit('user.approved', 'user', x.id, { role: x.role }); }
    else { db.users = db.users.filter((y: any) => y !== x); audit('user.declined', 'user', x.id); }
    return { ok: true };
  }
  mm = m(/^\/users\/(\d+)$/);
  if (mm && method === 'PATCH') {
    need(admin); const x = db.users.find((y: any) => y.id === +mm![1]); if (!x) throw new Fail(404, 'User not found');
    if (x.id === u.id && (b.active === false || (b.role && b.role !== 'admin'))) throw new Fail(400, 'You cannot remove your own admin access.');
    if (b.role) x.role = b.role; if ('active' in b) x.active = !!b.active;
    if (b.password) { const p = pwProblem(b.password); if (p) throw new Fail(400, p); x.password = b.password; }
    audit('user.updated', 'user', x.id); return { ok: true };
  }
  if (method === 'GET' && path === '/settings') { need(admin); return pubSettings(); }
  if (method === 'PUT' && path === '/settings') {
    need(admin); const s = db.settings;
    if ('company_name' in b) s.company_name = b.company_name; if ('retention_months' in b) s.retention_months = +b.retention_months || 12;
    if ('reminder_time' in b) s.reminder_time = b.reminder_time; if ('registration_open' in b) s.registration_open = !!b.registration_open;
    if ('allowed_domains' in b) s.allowed_domains = b.allowed_domains;
    if ('consent_text' in b && b.consent_text !== s.consent_text_raw) { s.consent_text_raw = b.consent_text; s.consent_version = `${localDate()}-${Date.now().toString(36)}`; }
    audit('settings.updated', 'settings'); return pubSettings();
  }
  if (method === 'POST' && path === '/retention/run') {
    need(admin); const cut = new Date(); cut.setMonth(cut.getMonth() - db.settings.retention_months); let n = 0;
    for (const c of db.candidates) if (!c.anonymized_at && c.stage !== 'Hired' && c.updated_at < cut.toISOString()) { anonymize(c); n++; }
    audit('retention.manual_run', null, null, { anonymised: n }); return { anonymised: n };
  }
  if (method === 'GET' && path === '/audit') { need(admin); return db.audit; }
  if (method === 'POST' && path === '/me/password') throw new Fail(400, 'Passwords cannot be changed in the demo.');
  throw new Fail(404, 'Not found');
}

// Load (or create) the demo data once every helper above exists.
if (environment.demo) db = load();

export const demoBackend: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn): Observable<HttpEvent<unknown>> => {
  if (!environment.demo || !req.url.startsWith('/api/')) return next(req);
  const url = new URL(req.url, location.origin);
  db = load(); // re-read so several open tabs (staff app + application form) stay in sync
  try {
    const out = handle(req.method, url.pathname.slice(4), url.searchParams, req.body ?? {});
    save();
    if (out?.__file) {
      const blob = new Blob([out.body], { type: out.type });
      return of(new HttpResponse({ status: 200, body: blob, headers: req.headers.set('Content-Disposition', `attachment; filename="${out.name}"`) })).pipe(delay(60));
    }
    return of(new HttpResponse({ status: 200, body: structuredClone(out) })).pipe(delay(80));
  } catch (e: any) {
    save();
    return throwError(() => new HttpErrorResponse({ status: e.status || 500, error: { error: e.message || 'Something went wrong' }, url: req.url })).pipe(delay(80) as any);
  }
};
