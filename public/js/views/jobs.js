import { h, icon, toast, copy, dialog, fmtDate, money, waLink } from '../ui.js';
import { api, state } from '../api.js';
import { emptyState } from './common.js';

export async function renderJobs(root, params) {
  const s = state.session;
  const isStaff = s.user.role !== 'manager';
  const [jobs, people] = await Promise.all([api('/jobs'), isStaff ? api('/users/managers') : []]);
  const reload = () => renderJobs(root, new URLSearchParams());

  function edit(job = {}) {
    const form = h('form', { class: 'stack', id: 'jobform' },
      h('label', { class: 'field' }, h('span', {}, 'Job title ', h('em', {}, '*')), h('input', { class: 'input', name: 'title', required: true, value: job.title || '', placeholder: 'e.g. Sales Executive' })),
      h('div', { class: 'grid-2' },
        h('label', { class: 'field' }, h('span', {}, 'Department'), h('input', { class: 'input', name: 'department', value: job.department || '' })),
        h('label', { class: 'field' }, h('span', {}, 'Hiring manager'), h('select', { class: 'input', name: 'hiring_manager_id' }, h('option', { value: '' }, '— None —'),
          people.map((p) => h('option', { value: p.id, selected: p.id === job.hiring_manager_id }, `${p.name}${p.role === 'manager' ? '' : ' (' + p.role + ')'}`))))),
      h('div', { class: 'grid-2' },
        h('label', { class: 'field' }, h('span', {}, 'Salary from (THB/month)'), h('input', { class: 'input', name: 'salary_min', inputmode: 'numeric', value: job.salary_min ?? '' })),
        h('label', { class: 'field' }, h('span', {}, 'Salary to (THB/month)'), h('input', { class: 'input', name: 'salary_max', inputmode: 'numeric', value: job.salary_max ?? '' }))),
      h('label', { class: 'field' }, h('span', {}, 'Must-have skills'), h('textarea', { class: 'input', name: 'skills', value: job.skills || '', placeholder: 'One per line' })));
    dialog(job.id ? 'Edit job' : 'Open a new job', form, (close) => [
      h('button', { class: 'btn', onclick: close }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: async () => {
        if (!form.reportValidity()) return;
        const body = Object.fromEntries(new FormData(form));
        try {
          if (job.id) await api(`/jobs/${job.id}`, { method: 'PATCH', body }); else await api('/jobs', { method: 'POST', body });
          toast(job.id ? 'Job saved' : 'Job opened — share the application link'); close(); reload();
        } catch (ex) { toast(ex.message, 'error'); }
      } }, job.id ? 'Save' : 'Open job')]);
  }

  const setStatus = (j, status) => async () => { await api(`/jobs/${j.id}`, { method: 'PATCH', body: { status } }); toast(`Job ${status === 'open' ? 'reopened' : status}`); reload(); };

  const card = (j) => {
    const url = `${s.publicUrl}/apply/${j.slug}`;
    return h('section', { class: 'card card-pad stack', style: { gap: '12px', opacity: j.status === 'open' ? 1 : 0.75 } },
      h('div', { class: 'row', style: { alignItems: 'start' } },
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('h2', {}, j.title),
          h('div', { class: 'muted', style: { fontSize: '.85rem' } }, [j.department, j.manager_name && `Manager: ${j.manager_name}`, (j.salary_min || j.salary_max) && `${money(j.salary_min)} – ${money(j.salary_max)}`].filter(Boolean).join(' · '))),
        h('span', { class: 'chip ' + (j.status === 'open' ? 'green' : j.status === 'filled' ? 's-hired' : '') }, j.status === 'open' ? `Open · ${j.days_open} days` : j.status === 'filled' ? 'Filled' : 'Closed')),
      h('div', { class: 'row', style: { fontSize: '.86rem' } },
        h('a', { href: `#/candidates?job=${j.id}&stage=` }, h('b', {}, j.candidates), ' candidates'),
        j.new_count ? h('span', { class: 'chip s-new' }, `${j.new_count} new`) : null,
        h('span', { class: 'faint' }, 'Opened ' + fmtDate(j.opened_at))),
      j.skills ? h('p', { class: 'muted', style: { fontSize: '.85rem', whiteSpace: 'pre-line' } }, j.skills) : null,
      j.status === 'open' ? h('div', { class: 'link-box' }, h('span', {}, url),
        h('button', { class: 'btn sm', onclick: () => copy(url, 'Link copied') }, icon('copy'), 'Copy'),
        h('a', { class: 'btn sm icon', title: 'Share on WhatsApp', href: waLink('', `We're hiring a ${j.title}! Apply here: ${url}`), target: '_blank', rel: 'noopener noreferrer' }, icon('chat'))) : null,
      isStaff ? h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => edit(j) }, 'Edit'),
        j.status === 'open' ? h('button', { class: 'btn sm ghost', onclick: setStatus(j, 'closed') }, 'Close job') : h('button', { class: 'btn sm ghost', onclick: setStatus(j, 'open') }, 'Reopen')) : null);
  };

  root.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('h1', {}, 'Jobs'), h('p', {}, 'Each open job has its own application link you can send on WhatsApp or email.')),
      isStaff ? h('button', { class: 'btn primary', onclick: () => edit() }, icon('plus'), 'New job') : null),
    jobs.length ? h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px' } }, jobs.map(card))
      : h('div', { class: 'card' }, emptyState('No jobs yet. Open your first job to get an application link.', 'brief')));
  if (params.get('new') && isStaff) edit();
}
