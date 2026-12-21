// Background jobs: daily reminder digest and data-retention clean-up.
import nodemailer from 'nodemailer';
import { db } from '../db.js';
import { config } from '../config.js';
import { todo, getSetting, setSetting, anonymize } from '../repo.js';
import { today, localTime, nowIso } from '../util.js';

const system = { id: 0, role: 'admin', email: 'system' };
const sysAudit = (action, detail) =>
  db.prepare('INSERT INTO audit_log (user_email, action, entity, detail) VALUES (?,?,?,?)').run('system', action, 'system', JSON.stringify(detail));

// Digest contains only names + job + step (data minimisation). No phone, email or CV content.
export function buildDigest(user = system) {
  const t = todo(user);
  const line = (c) => `• ${c.full_name} — ${c.job_title} (${c.stage}${c.next_follow_up ? ', follow-up ' + c.next_follow_up : ''})`;
  const sec = (title, list) => list.length ? `${title} (${list.length})\n${list.map(line).join('\n')}\n` : '';
  const text = [
    `Recruitment to-do for ${t.date}`,
    '',
    sec('🔴 Overdue', t.overdue),
    sec('🟠 Reply today', t.dueToday),
    sec('🆕 New applicants not contacted', t.fresh),
    sec('📅 Interviews in the next 7 days', t.upcoming),
    `Open the tracker: ${config.publicUrl}/#/today`,
  ].join('\n');
  return { ...t, text, counts: { overdue: t.overdue.length, dueToday: t.dueToday.length, fresh: t.fresh.length, upcoming: t.upcoming.length } };
}

export async function sendDigest() {
  const d = buildDigest();
  const results = [];
  if (config.smtp.host) {
    const recipients = db.prepare("SELECT email FROM users WHERE active = 1 AND role IN ('admin','recruiter')").all().map((r) => r.email);
    const tr = nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined, requireTLS: config.smtp.port !== 465 });
    await tr.sendMail({ from: config.smtp.from || config.smtp.user, to: recipients, subject: `Recruitment to-do ${d.date}: ${d.counts.overdue} overdue, ${d.counts.dueToday} due, ${d.counts.fresh} new`, text: d.text });
    results.push('email');
  }
  if (config.teamsWebhook) {
    await fetch(config.teamsWebhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: d.text.replace(/\n/g, '\n\n') }) });
    results.push('teams');
  }
  sysAudit('reminder.sent', { channels: results, counts: d.counts });
  return { channels: results, counts: d.counts };
}

// Retention: candidates not hired are anonymised after N months without activity.
export function runRetention() {
  const months = Number(getSetting('retention_months')) || 12;
  const cutoff = new Date(); cutoff.setMonth(cutoff.getMonth() - months);
  const rows = db.prepare(`SELECT id FROM candidates WHERE anonymized_at IS NULL AND stage != 'Hired' AND updated_at < ?`).all(cutoff.toISOString());
  let n = 0;
  for (const r of rows) if (anonymize(r.id)) n++;
  // Expired sessions
  db.prepare('DELETE FROM sessions WHERE created_at < ?').run(Date.now() - config.sessionMaxHours * 3600000);
  if (n) sysAudit('retention.anonymised', { count: n, months });
  return n;
}

export function startScheduler() {
  const tick = async () => {
    const d = today();
    try {
      if (getSetting('last_retention') !== d) { runRetention(); setSetting('last_retention', d); }
      if (getSetting('last_reminder') !== d && localTime() >= (getSetting('reminder_time') || '08:00')) {
        setSetting('last_reminder', d);
        if (config.smtp.host || config.teamsWebhook) await sendDigest();
      }
    } catch (e) { console.error('[scheduler]', e.message); }
  };
  tick();
  return setInterval(tick, 60000);
}
