import { h, icon } from '../ui.js';
import { api, state } from '../api.js';

function shell(title, sub, form) {
  return h('div', { class: 'auth' }, h('div', { class: 'card' },
    h('div', { class: 'row' }, h('div', { class: 'brand-mark' }, icon('spark')), h('b', {}, 'Hiring Desk')),
    h('div', {}, h('h1', {}, title), h('p', { class: 'muted', style: { marginTop: '6px' } }, sub)),
    form,
    h('p', { class: 'faint', style: { fontSize: '.78rem', display: 'flex', gap: '6px', alignItems: 'center' } }, icon('shield'), 'Candidate data is encrypted and every access is logged.')));
}

export function renderLogin(done) {
  const err = h('p', { class: 'chip red', hidden: true });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault(); err.hidden = true;
    const f = new FormData(form);
    try { await api('/login', { method: 'POST', body: { email: f.get('email'), password: f.get('password') } }); state.session = null; location.hash = '#/today'; done(); }
    catch (ex) { err.textContent = ex.message; err.hidden = false; }
  } },
    h('label', { class: 'field' }, h('span', {}, 'Work email'), h('input', { class: 'input', name: 'email', type: 'email', autocomplete: 'username', required: true, autofocus: true })),
    h('label', { class: 'field' }, h('span', {}, 'Password'), h('input', { class: 'input', name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
    err, h('button', { class: 'btn primary', style: { height: '42px' } }, 'Sign in'));
  return shell('Welcome back', 'Sign in to see who needs a reply today.', form);
}

export function renderSetup(done) {
  const err = h('p', { class: 'chip red', hidden: true });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault(); err.hidden = true;
    const f = Object.fromEntries(new FormData(form));
    if (f.password !== f.password2) { err.textContent = 'Passwords do not match.'; err.hidden = false; return; }
    try { await api('/setup', { method: 'POST', body: f }); state.session = null; location.hash = '#/today'; done(); }
    catch (ex) { err.textContent = ex.message; err.hidden = false; }
  } },
    h('label', { class: 'field' }, h('span', {}, 'Company name'), h('input', { class: 'input', name: 'company', required: true })),
    h('label', { class: 'field' }, h('span', {}, 'Your name'), h('input', { class: 'input', name: 'name', required: true })),
    h('label', { class: 'field' }, h('span', {}, 'Work email'), h('input', { class: 'input', name: 'email', type: 'email', autocomplete: 'username', required: true })),
    h('label', { class: 'field' }, h('span', {}, 'Password (12+ characters)'), h('input', { class: 'input', name: 'password', type: 'password', minlength: 12, autocomplete: 'new-password', required: true })),
    h('label', { class: 'field' }, h('span', {}, 'Repeat password'), h('input', { class: 'input', name: 'password2', type: 'password', minlength: 12, autocomplete: 'new-password', required: true })),
    err, h('button', { class: 'btn primary', style: { height: '42px' } }, 'Create admin account'));
  return shell('First-time setup', 'Create the administrator account. You can add hiring managers later.', form);
}
