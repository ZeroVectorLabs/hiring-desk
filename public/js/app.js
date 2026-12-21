import { h, icon, toast } from './ui.js';
import { api, state, loadSession } from './api.js';
import { renderToday } from './views/today.js';
import { renderCandidates } from './views/candidates.js';
import { renderJobs } from './views/jobs.js';
import { renderReports } from './views/reports.js';
import { renderTemplates } from './views/templates.js';
import { renderSettings, renderAudit } from './views/settings.js';
import { renderLogin, renderSetup, renderRegister } from './views/auth.js';

const theme = (() => { try { return localStorage.getItem('theme'); } catch { return null; } })();
if (theme) document.documentElement.dataset.theme = theme;

const NAV = [
  { path: 'today', label: 'Today', icon: 'today', view: renderToday },
  { path: 'candidates', label: 'Candidates', icon: 'users', view: renderCandidates },
  { path: 'jobs', label: 'Jobs', icon: 'brief', view: renderJobs },
  { path: 'reports', label: 'Reports', icon: 'chart', view: renderReports },
  { path: 'templates', label: 'Messages', icon: 'mail', view: renderTemplates, roles: ['admin', 'recruiter'] },
  { path: 'settings', label: 'Settings', icon: 'gear', view: renderSettings, roles: ['admin'], admin: true },
  { path: 'audit', label: 'Audit log', icon: 'shield', view: renderAudit, roles: ['admin'], admin: true },
];

let badge = 0;
export async function refreshBadge() {
  try { const t = await api('/today'); badge = t.overdue.length + t.dueToday.length + t.fresh.length; document.querySelectorAll('[data-badge]').forEach((b) => { b.textContent = badge; b.hidden = !badge; }); } catch {}
}

function shell(active, content) {
  const u = state.session.user;
  const items = NAV.filter((n) => !n.roles || n.roles.includes(u.role));
  const link = (n) => h('a', { href: '#/' + n.path, 'aria-current': n.path === active ? 'page' : false },
    icon(n.icon), n.label, n.path === 'today' ? h('span', { class: 'count', 'data-badge': '', hidden: !badge }, badge) : n.path === 'settings' && state.session.pendingUsers ? h('span', { class: 'count', title: 'Access requests' }, state.session.pendingUsers) : null);
  const toggleTheme = () => {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const cur = document.documentElement.dataset.theme || (dark ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next; try { localStorage.setItem('theme', next); } catch {}
  };
  const logout = async () => { await api('/logout', { method: 'POST' }); state.session = null; location.hash = '#/login'; };

  return h('div', { class: 'shell' },
    h('aside', { class: 'sidebar' },
      h('div', { class: 'brand' }, h('div', { class: 'brand-mark' }, icon('spark')), h('div', {}, 'Hiring Desk', h('small', {}, state.session.settings.company_name))),
      h('nav', { class: 'nav', 'aria-label': 'Main' },
        items.filter((n) => !n.admin).map(link),
        items.some((n) => n.admin) ? h('div', { class: 'nav-sep' }, 'Admin') : null,
        items.filter((n) => n.admin).map(link)),
      h('div', { class: 'sidebar-foot' },
        h('div', { class: 'row', style: { gap: '6px' } },
          h('button', { class: 'btn ghost sm', onclick: toggleTheme, title: 'Light / dark' }, icon('moon'), 'Theme'),
          h('button', { class: 'btn ghost sm', onclick: logout }, icon('logout'), 'Sign out')),
        h('div', { class: 'me' }, h('div', { class: 'avatar' }, u.name.split(' ').map((w) => w[0]).join('').slice(0, 2)),
          h('div', { class: 'who' }, h('b', {}, u.name), h('span', {}, u.role === 'manager' ? 'Hiring manager' : u.role))))),
    h('main', { class: 'main', id: 'main' },
      h('div', { class: 'mobile-top' }, h('div', { class: 'brand-mark' }, icon('spark')), h('b', {}, 'Hiring Desk'), h('span', { class: 'spacer' }),
        h('button', { class: 'btn ghost sm icon', onclick: toggleTheme, 'aria-label': 'Theme' }, icon('moon')),
        h('button', { class: 'btn ghost sm icon', onclick: logout, 'aria-label': 'Sign out' }, icon('logout'))),
      content),
    h('nav', { class: 'bottom-nav', 'aria-label': 'Main' },
      items.slice(0, 5).map((n) => h('a', { href: '#/' + n.path, 'aria-current': n.path === active ? 'page' : false }, icon(n.icon), n.label,
        n.path === 'today' ? h('span', { class: 'count', 'data-badge': '', hidden: !badge }, badge) : null))));
}

async function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  if (!state.session) await loadSession();
  const s = state.session;
  const root = document.getElementById('app');

  if (s.needsSetup) { root.replaceChildren(renderSetup(route)); return; }
  if (!s.user) { root.replaceChildren(path === 'register' ? renderRegister() : renderLogin(route)); document.title = path === 'register' ? 'Create an account · Hiring Desk' : 'Sign in · Hiring Desk'; return; }
  if (path === 'login' || path === 'setup' || path === 'register' || !path) { location.hash = '#/today'; return; }

  const item = NAV.find((n) => n.path === path && (!n.roles || n.roles.includes(s.user.role))) || NAV[0];
  const content = h('div', { class: 'view' });
  const render = () => {
    const next = shell(item.path, content);
    if (document.startViewTransition && root.firstChild) { const vt = document.startViewTransition(() => root.replaceChildren(next)); vt.finished.catch(() => {}); vt.ready.catch(() => {}); }
    else root.replaceChildren(next);
  };
  render();
  try { await item.view(content, params); }
  catch (e) { content.replaceChildren(h('div', { class: 'card card-pad' }, e.message)); }
  refreshBadge();
  document.title = `${item.label} · Hiring Desk`;
}

window.addEventListener('hashchange', route);
window.addEventListener('unhandledrejection', (e) => { if (e.reason?.name === 'AbortError' || e.reason?.name === 'InvalidStateError') return; toast(e.reason?.message || 'Something went wrong', 'error'); });
route();
