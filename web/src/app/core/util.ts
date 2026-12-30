import { currentLocale } from './i18n';
export const STAGES = ['New', 'Contacted', 'Phone screening', 'Interview scheduled', 'Interviewed', 'Offer sent', 'Hired'];
export const EXIT_STAGES = ['Rejected', 'Withdrawn'];
export const ALL_STAGES = [...STAGES, ...EXIT_STAGES];
export const CLOSED = ['Hired', 'Rejected', 'Withdrawn'];

export const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const stageClass = (s = '') => 's-' + s.toLowerCase().replace(/\s+/g, '-');
const asDate = (d: string) => new Date(d.length === 10 ? d + 'T00:00:00' : d);
export const fmtDate = (d?: string | null) => d ? asDate(d).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
// One date format everywhere (30 Dec 2026); there is no separate short or relative format.
export const fmtShort = fmtDate;
export const fmtDateTime = (d?: string | null) => { if (!d) return '—'; const x = asDate(d.length === 10 ? d + 'T09:00' : d);
  return fmtDate(d) + ', ' + x.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); };
export const fmtMonth = (ym: string) => new Date(ym + '-15T12:00:00').toLocaleDateString(currentLocale(), { month: 'short', year: 'numeric' });
export const pct = (n?: number | null) => n || n === 0 ? Math.round(n) + '%' : '—';
export const money = (n?: number | null) => n || n === 0 ? '฿' + Number(n).toLocaleString('en-US') : '—';
/** Kept for existing callers: shows the date in the standard format (no "3 days ago"). */
export function ago(iso: string) { return fmtDate(iso); }
export function localDate(d = new Date()) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
export function plusDays(n: number, from?: string) { const d = from ? new Date(from + 'T12:00:00') : new Date(); d.setDate(d.getDate() + n); return localDate(d); }
export function waLink(phone: string | null | undefined, text: string) {
  let d = String(phone || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '66' + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
export function applyLink(session: any, slug = '') {
  if (session?.applyTemplate) return session.applyTemplate.replace('{slug}', slug ? encodeURIComponent(slug) : '').replace(/[?&]job=$/, '');
  return `${session?.publicUrl ?? ''}/apply${slug ? '/' + slug : ''}`;
}
export const firstName = (n = '') => n.split(' ')[0];

/** How a job is filling against its target time (days). */
export function jobPace(j: { status: string; days_open: number; target_days?: number | null }, active: string[]): { key: string; label: string; why: string } {
  const T = j.target_days || 30, d = j.days_open;
  if (j.status === 'filled') return { key: 'filled', label: 'Filled', why: `Filled after ${d} days (target ${T})` };
  if (j.status !== 'open') return { key: 'closed', label: 'Closed', why: 'Not hiring' };
  const best = Math.max(-1, ...active.map((s) => STAGES.indexOf(s)));
  const furthest = best >= 0 ? STAGES[best] : 'nobody yet';
  if (d > T) return { key: 'risk', label: "Can't fill on time", why: `Open ${d} days, target was ${T}. Furthest candidate: ${furthest}` };
  if (!active.length && d > T * 0.4) return { key: 'risk', label: "Can't fill on time", why: `Day ${d} of ${T} and no active candidates` };
  // By this point in the target time, someone should have reached this step
  const f = d / T, need = f < 0.25 ? 0 : f < 0.5 ? STAGES.indexOf('Phone screening') : f < 0.75 ? STAGES.indexOf('Interview scheduled') : STAGES.indexOf('Interviewed');
  if (best < need) return { key: 'slow', label: 'Slow', why: `Day ${d} of ${T}: someone should be at "${STAGES[need]}" by now. Furthest: ${furthest}` };
  return { key: 'ok', label: 'On time', why: `Day ${d} of ${T}. Furthest candidate: ${furthest}` };
}

/** A calendar file (.ics) with a reminder, so the phone's calendar alerts before the call or interview. */
export function icsEvent(o: { title: string; start: string; minutes: number; description?: string; remindBefore?: number }) {
  const st = new Date(o.start.length === 10 ? o.start + 'T09:00' : o.start); const en = new Date(st.getTime() + o.minutes * 60000);
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  return ['BEGIN:VEVENT', `UID:${f(st)}-${Math.random().toString(36).slice(2)}@hiring-desk`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(st)}`, `DTEND:${f(en)}`,
    `SUMMARY:${esc(o.title)}`, ...(o.description ? [`DESCRIPTION:${esc(o.description)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(o.title)}`, `TRIGGER:-PT${o.remindBefore ?? 30}M`, 'END:VALARM', 'END:VEVENT'].join('\r\n');
}
export function downloadIcs(events: string[], name: string) {
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hiring Desk//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
