import { currentLocale } from './i18n';
export const STAGES = ['New', 'Contacted', 'Interview scheduled', 'Interviewed', 'Offer sent', 'Hired'];
export const EXIT_STAGES = ['Rejected', 'Withdrawn'];
export const ALL_STAGES = [...STAGES, ...EXIT_STAGES];
export const CLOSED = ['Hired', 'Rejected', 'Withdrawn'];

export const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const stageClass = (s = '') => 's-' + s.toLowerCase().replace(/\s+/g, '-');
const asDate = (d: string) => new Date(d.length === 10 ? d + 'T00:00:00' : d);
export const fmtDate = (d?: string | null) => d ? asDate(d).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtShort = (d?: string | null) => d ? asDate(d).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' }) : '—';
export const fmtDateTime = (d?: string | null) => d ? asDate(d.length === 10 ? d + 'T09:00' : d).toLocaleString(currentLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const money = (n?: number | null) => n || n === 0 ? '฿' + Number(n).toLocaleString('en-US') : '—';
export function ago(iso: string) {
  const s = (Date.now() - +new Date(iso)) / 1000;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago';
  const d = Math.round(s / 86400); return d === 1 ? 'yesterday' : d + ' days ago';
}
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
