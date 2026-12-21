// Fills the database with FICTIONAL demo data so you can try the app.
// Usage: npm run seed:demo   (only runs on an empty database)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from '../server/db.js';
import { config } from '../server/config.js';
import { hashPassword, encryptBuffer } from '../server/crypto.js';
import { createCandidate, setSetting } from '../server/repo.js';
import { today, addDays } from '../server/util.js';

if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) { console.log('Database is not empty — demo seed skipped.'); process.exit(0); }

const T = today();
const iso = (d, h = 10) => `${d}T0${h % 10}:${String(h * 7 % 60).padStart(2, '0')}:00.000Z`;
const DEMO_PW = 'demo-password-2026';

setSetting('company_name', 'Siam Supply Co.');
const user = (email, name, role) => Number(db.prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?,?,?,?)').run(email, name, role, hashPassword(DEMO_PW)).lastInsertRowid);
const hr = user('nida@example.com', 'Nida Srisuk', 'admin');
const mgrSales = user('arisa@example.com', 'Arisa Thongdee', 'manager');
const mgrOps = user('krit@example.com', 'Krit Boonmee', 'manager');

const job = (title, dept, min, max, mgr, opened, status = 'open', closed = null, skills = '') =>
  Number(db.prepare('INSERT INTO jobs (title, slug, department, salary_min, salary_max, skills, hiring_manager_id, status, opened_at, closed_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(title, title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), dept, min, max, skills, mgr, status, opened, closed).lastInsertRowid);
const jSales = job('Sales Executive', 'Sales', 22000, 30000, mgrSales, addDays(T, -26), 'open', null, 'B2B sales experience\nDriving licence\nGood English');
const jWh = job('Warehouse Supervisor', 'Operations', 25000, 32000, mgrOps, addDays(T, -41), 'open', null, 'Team leadership\nWMS / Excel\nForklift licence a plus');
const jAcc = job('Accounting Officer', 'Finance', 20000, 26000, hr, addDays(T, -12), 'open', null, 'Accounting degree\nExpress / SAP B1\nThai tax basics');
const jCs = job('Customer Service Rep', 'Sales', 16000, 20000, mgrSales, addDays(T, -70), 'filled', addDays(T, -29));

const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
const STAGES = ['New', 'Contacted', 'Interview scheduled', 'Interviewed', 'Offer sent', 'Hired'];

// [name, job, source, exp, salary, daysAgoApplied, finalStage, followUpOffset, extra]
const people = [
  ['Somchai Jaidee', jSales, 'WhatsApp', '1–3 years', 25000, 0, 'New'],
  ['Pimchanok Wongsa', jSales, 'JobsDB', '3–5 years', 28000, 0, 'New'],
  ['Thanawat Chaiyo', jAcc, 'LinkedIn', '1–3 years', 23000, 1, 'New'],
  ['Kanokwan Saelim', jWh, 'Facebook', '5–10 years', 31000, 1, 'New'],
  ['Natthaphon Rattana', jSales, 'Friend', '1–3 years', 24000, 2, 'New'],
  ['Siriporn Kaewmanee', jAcc, 'JobsDB', '3–5 years', 25000, 6, 'Contacted', -2],
  ['Apichat Suwan', jWh, 'WhatsApp', '5–10 years', 30000, 9, 'Contacted', -1],
  ['Ploy Chantarasorn', jSales, 'LinkedIn', '3–5 years', 29000, 5, 'Contacted', 0],
  ['Wichai Phromma', jWh, 'Email', '3–5 years', 28000, 11, 'Interviewed', 0],
  ['Ratchanee Boonyarit', jSales, 'JobsDB', '1–3 years', 23000, 8, 'Contacted', 2],
  ['Chatchai Inthara', jSales, 'WhatsApp', '3–5 years', 27000, 14, 'Interview scheduled', 3, { interview: 1, who: 'Arisa Thongdee' }],
  ['Malee Srisawat', jWh, 'Friend', '10+ years', 32000, 18, 'Interview scheduled', 4, { interview: 2, who: 'Krit Boonmee' }],
  ['Jirayu Phanthong', jAcc, 'Email', '1–3 years', 21000, 7, 'Interview scheduled', 5, { interview: 4, who: 'Nida Srisuk' }],
  ['Sasithorn Meesuk', jSales, 'Facebook', '1–3 years', 24000, 19, 'Interviewed', 1, { score: 8 }],
  ['Teerawat Nakorn', jWh, 'JobsDB', '5–10 years', 33000, 25, 'Offer sent', 2, { score: 9 }],
  ['Orawan Pongsri', jSales, 'JobsDB', 'Less than 1 year', 18000, 20, 'Rejected'],
  ['Kittipong Saetang', jWh, 'Facebook', '1–3 years', 22000, 30, 'Withdrawn'],
  ['Nattaya Kongkaew', jAcc, 'JobsDB', 'Less than 1 year', 17000, 10, 'Rejected'],
  ['Prasert Wongchai', jCs, 'WhatsApp', '1–3 years', 18000, 66, 'Hired', null, { score: 8 }],
  ['Duangjai Thipsuwan', jCs, 'JobsDB', '1–3 years', 19000, 64, 'Rejected', null, { score: 6 }],
  ['Anucha Sombat', jCs, 'Friend', 'Less than 1 year', 16000, 60, 'Rejected'],
  ['Wanida Chaiyasit', jSales, 'WhatsApp', '3–5 years', 26000, 4, 'Contacted', 1],
];

let i = 0;
for (const [name, jobId, source, experience, salary, ago, stage, fu, extra = {}] of people) {
  i++;
  const fileId = crypto.randomUUID() + '.bin';
  fs.writeFileSync(path.join(config.cvDir, fileId), encryptBuffer(pdf), { mode: 0o600 });
  const first = name.split(' ')[0].toLowerCase();
  const { id } = createCandidate({ job_id: jobId, full_name: name, email: `${first}.demo${i}@example.com`, phone: `08${(10000000 + i * 7919).toString().slice(0, 8)}`,
    experience, expected_salary: salary, earliest_start: addDays(T, 30), source, cv_file: fileId, cv_name: `${name.replace(' ', '_')}_CV.pdf`,
    cv_mime: 'application/pdf', cv_size: pdf.length, cv_scan: 'unscanned', consent_version: '2026-12-v1' });
  const applied = iso(addDays(T, -ago), 2 + (i % 7));
  db.prepare('UPDATE candidates SET applied_at = ?, updated_at = ?, consent_at = ? WHERE id = ?').run(applied, applied, applied, id);
  db.prepare('UPDATE stage_history SET changed_at = ? WHERE candidate_id = ?').run(applied, id);

  const target = STAGES.indexOf(stage);
  const path_ = stage === 'Rejected' || stage === 'Withdrawn' ? STAGES.slice(1, (ago > 15 ? 4 : 2)).concat(stage) : STAGES.slice(1, target + 1);
  let prev = 'New';
  path_.forEach((st, k) => {
    const at = iso(addDays(T, -ago + Math.min(ago, Math.round((k + 1) * ago / (path_.length + 1)))), 3 + k);
    db.prepare('INSERT INTO stage_history (candidate_id, from_stage, to_stage, changed_by, changed_at) VALUES (?,?,?,?,?)').run(id, prev, st, hr, at);
    if (st === 'Contacted') db.prepare('UPDATE candidates SET contacted_at = ? WHERE id = ?').run(at, id);
    if (st === 'Hired') db.prepare('UPDATE candidates SET hired_at = ? WHERE id = ?').run(at, id);
    db.prepare('UPDATE candidates SET updated_at = ? WHERE id = ?').run(at, id);
    prev = st;
  });
  db.prepare('UPDATE candidates SET stage = ?, next_follow_up = ?, score = ?, interviewer = ?, interview_at = ? WHERE id = ?')
    .run(stage, fu === undefined || fu === null ? null : addDays(T, fu), extra.score ?? null, extra.who ?? (target >= 3 ? 'Arisa Thongdee' : null),
      extra.interview ? `${addDays(T, extra.interview)}T${10 + extra.interview}:00` : null, id);
}
// One duplicate applicant (same person applies to a second job) to show the duplicate warning
{
  const fileId = crypto.randomUUID() + '.bin';
  fs.writeFileSync(path.join(config.cvDir, fileId), encryptBuffer(pdf), { mode: 0o600 });
  createCandidate({ job_id: jWh, full_name: 'Somchai Jaidee', email: 'somchai.demo1@example.com', phone: '0899999999', experience: '1–3 years',
    expected_salary: 26000, earliest_start: null, source: 'Email', cv_file: fileId, cv_name: 'Somchai_CV.pdf', cv_mime: 'application/pdf',
    cv_size: pdf.length, cv_scan: 'unscanned', consent_version: '2026-12-v1' });
}
console.log(`Demo data created: 3 users, 4 jobs, ${people.length} candidates.
Sign in with:  nida@example.com  /  ${DEMO_PW}   (admin)
               arisa@example.com /  ${DEMO_PW}   (hiring manager, Sales jobs only)
Delete the "data" folder before using the app for real.`);
