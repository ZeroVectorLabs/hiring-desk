import { h, icon, toast, dialog, fmtDateTime } from '../ui.js';
import { api, state } from '../api.js';

export async function renderSettings(root) {
  const s = state.session;
  const [settings, users, digest] = await Promise.all([api('/settings'), api('/users'), api('/digest')]);
  const reload = () => renderSettings(root);

  const company = h('input', { class: 'input', value: settings.company_name });
  const months = h('input', { class: 'input', type: 'number', min: 1, max: 60, value: settings.retention_months });
  const time = h('input', { class: 'input', type: 'time', value: settings.reminder_time });
  const consent = h('textarea', { class: 'input', style: { minHeight: '140px' }, value: settings.consent_text_raw });

  const addUser = () => {
    const form = h('form', { class: 'stack' },
      h('label', { class: 'field' }, h('span', {}, 'Name'), h('input', { class: 'input', name: 'name', required: true })),
      h('label', { class: 'field' }, h('span', {}, 'Work email'), h('input', { class: 'input', name: 'email', type: 'email', required: true })),
      h('label', { class: 'field' }, h('span', {}, 'Role'), h('select', { class: 'input', name: 'role' },
        h('option', { value: 'manager' }, 'Hiring manager — sees only their own jobs'),
        h('option', { value: 'recruiter' }, 'Recruiter — sees all jobs'),
        h('option', { value: 'admin' }, 'Admin — everything incl. settings'))),
      h('label', { class: 'field' }, h('span', {}, 'Temporary password (12+ characters)'), h('input', { class: 'input', name: 'password', type: 'text', minlength: 12, required: true, autocomplete: 'off' })),
      h('p', { class: 'faint', style: { fontSize: '.8rem' } }, 'Give the password to the person in person or by phone, not in the same message as the link. Ask them to change it after signing in.'));
    dialog('Add a user', form, (close) => [h('button', { class: 'btn', onclick: close }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: async () => { if (!form.reportValidity()) return;
        try { await api('/users', { method: 'POST', body: Object.fromEntries(new FormData(form)) }); toast('User added'); close(); reload(); } catch (e) { toast(e.message, 'error'); } } }, 'Add user')]);
  };

  root.replaceChildren(
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', {}, 'Settings'), h('p', {}, 'Company details, privacy rules, reminders and who has access.'))),
    h('div', { class: 'report-grid' },
      h('section', { class: 'card card-pad stack' },
        h('h2', {}, 'Company & privacy'),
        h('label', { class: 'field' }, h('span', {}, 'Company name'), company),
        h('label', { class: 'field' }, h('span', {}, 'Keep data of people not hired for (months)'), months),
        h('p', { class: 'faint', style: { fontSize: '.8rem' } }, 'After this period without activity, candidates who were not hired are anonymised automatically: name, contacts, notes and CV are deleted; anonymous numbers stay for reports.'),
        h('label', { class: 'field' }, h('span', {}, 'Consent text shown on the application form'), consent),
        h('p', { class: 'faint', style: { fontSize: '.8rem' } }, `Current version: ${settings.consent_version}. Changing the wording creates a new version; each candidate's record keeps the version they agreed to.`),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: async () => {
            try { await api('/settings', { method: 'PUT', body: { company_name: company.value, retention_months: months.value, reminder_time: time.value, consent_text: consent.value } }); toast('Settings saved'); state.session = null; location.reload(); }
            catch (e) { toast(e.message, 'error'); } } }, 'Save settings'),
          h('button', { class: 'btn ghost', onclick: async () => { const r = await api('/retention/run', { method: 'POST' }); toast(`Retention check done: ${r.anonymised} anonymised`); } }, 'Run retention check now'))),

      h('section', { class: 'card card-pad stack' },
        h('h2', {}, 'Daily reminder'),
        h('label', { class: 'field' }, h('span', {}, 'Send every morning at'), time),
        h('div', { class: 'row' },
          h('span', { class: 'chip ' + (s.reminders.email ? 'green' : '') }, 'Email ' + (s.reminders.email ? 'on' : 'not set up')),
          h('span', { class: 'chip ' + (s.reminders.teams ? 'green' : '') }, 'Teams ' + (s.reminders.teams ? 'on' : 'not set up')),
          h('span', { class: 'chip ' + (s.reminders.clamav ? 'green' : '') }, 'Virus scan ' + (s.reminders.clamav ? 'on' : 'not set up'))),
        !s.reminders.email && !s.reminders.teams ? h('div', { class: 'callout info' }, icon('mail'), h('div', {}, 'Your IT contact adds the Outlook (SMTP) or Teams webhook details to the .env file once. Until then, the Today page is your reminder.')) : null,
        h('div', { class: 'field' }, h('span', {}, 'Preview of today’s message'), h('pre', { class: 'input', style: { height: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--mono)', fontSize: '.78rem', padding: '12px', maxHeight: '220px', overflow: 'auto' } }, digest.text)),
        h('div', {}, h('button', { class: 'btn sm', disabled: !s.reminders.email && !s.reminders.teams, onclick: async () => { try { const r = await api('/digest/send', { method: 'POST' }); toast('Sent via ' + r.channels.join(' + ')); } catch (e) { toast(e.message, 'error'); } } }, 'Send now'))),

      h('section', { class: 'card wide' },
        h('div', { class: 'card-head' }, h('h2', {}, 'People with access'), h('span', { class: 'spacer' }), h('button', { class: 'btn sm primary', onclick: addUser }, icon('plus'), 'Add user')),
        h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, ['Name', 'Email', 'Role', 'Last sign-in', ''].map((x) => h('th', {}, x)))),
          h('tbody', {}, users.map((u) => h('tr', { style: { opacity: u.active ? 1 : 0.5 } },
            h('td', {}, h('b', {}, u.name)), h('td', { class: 'muted' }, u.email),
            h('td', {}, h('select', { class: 'input sm', style: { width: 'auto' }, disabled: u.id === s.user.id, onchange: async (e) => { await api(`/users/${u.id}`, { method: 'PATCH', body: { role: e.target.value } }); toast('Role updated'); } },
              ['manager', 'recruiter', 'admin'].map((r) => h('option', { value: r, selected: r === u.role }, r === 'manager' ? 'Hiring manager' : r[0].toUpperCase() + r.slice(1))))),
            h('td', { class: 'muted' }, u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never'),
            h('td', { class: 'num' }, u.id === s.user.id ? h('span', { class: 'faint' }, 'You') : h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
              h('button', { class: 'btn sm ghost', onclick: async () => { const pw = prompt('New temporary password (12+ characters):'); if (!pw) return; try { await api(`/users/${u.id}`, { method: 'PATCH', body: { password: pw } }); toast('Password reset'); } catch (e) { toast(e.message, 'error'); } } }, 'Reset password'),
              h('button', { class: 'btn sm ' + (u.active ? 'danger' : ''), onclick: async () => { await api(`/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } }); toast(u.active ? 'Access removed' : 'Access restored'); reload(); } }, u.active ? 'Remove access' : 'Restore')))))))))));
}

export async function renderAudit(root) {
  const rows = await api('/audit?limit=300');
  const label = (a) => ({ 'candidate.viewed': 'Viewed candidate', 'candidate.cv_downloaded': 'Downloaded CV', 'candidate.updated': 'Updated candidate', 'candidate.applied': 'New application',
    'candidate.erased': 'Erased personal data', 'candidate.exported': 'Exported data', 'auth.login': 'Signed in', 'auth.login_failed': 'Failed sign-in', 'auth.logout': 'Signed out' }[a] || a);
  root.replaceChildren(
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', {}, 'Audit log'), h('p', {}, 'Every sign-in, view, download and change of candidate data. Entries cannot be edited or deleted.'))),
    h('section', { class: 'card' }, h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['When', 'Who', 'Action', 'Record', 'Details'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', { class: 'muted', style: { whiteSpace: 'nowrap' } }, fmtDateTime(r.at)),
        h('td', {}, r.user_email || h('span', { class: 'faint' }, r.action.startsWith('candidate.applied') ? 'Candidate (public form)' : '—')),
        h('td', {}, h('span', { class: 'chip ' + (r.action.includes('failed') || r.action.includes('erased') ? 'red' : '') }, label(r.action))),
        h('td', { class: 'muted' }, r.entity ? `${r.entity}${r.entity_id ? ' #' + r.entity_id : ''}` : ''),
        h('td', { class: 'faint', style: { fontFamily: 'var(--mono)', fontSize: '.75rem', maxWidth: '360px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, r.detail || ''))))))));
}
