import { config } from './config.js';

// Today's date (YYYY-MM-DD) in the company's timezone.
export function today(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function nowIso() { return new Date().toISOString(); }
export function localTime(d = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}
export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export function daysBetween(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }

export const STAGES = ['New', 'Contacted', 'Interview scheduled', 'Interviewed', 'Offer sent', 'Hired'];
export const EXIT_STAGES = ['Rejected', 'Withdrawn'];
export const ALL_STAGES = [...STAGES, ...EXIT_STAGES];
export const SOURCES = ['WhatsApp', 'Email', 'JobsDB', 'LinkedIn', 'Facebook', 'Friend', 'Other'];
export const EXPERIENCE = ['Less than 1 year', '1–3 years', '3–5 years', '5–10 years', '10+ years'];

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export function str(v, max = 200) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}
export function intOrNull(v, min = 0, max = 1e9) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/[, ]/g, ''));
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, 'Invalid number');
  return Math.round(n);
}
export function dateOrNull(v) {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, 'Invalid date');
  return v;
}
export function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'job';
}
