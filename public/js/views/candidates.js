import { h, icon, fmtShort, ago, localToday } from '../ui.js';
import { api, state } from '../api.js';
import { stageSelect, personCell, waButton, emptyState } from './common.js';
import { openCandidate } from './candidate.js';
import { refreshBadge } from '../app.js';

export async function renderCandidates(root, params) {
  const s = state.session;
  const jobs = await api('/jobs');
  const f = { q: params.get('q') || '', job: params.get('job') || '', stage: params.get('stage') || 'active', source: params.get('source') || '' };
  const body = h('div');
  const countEl = h('span', { class: 'faint' });
  const t = localToday();

  async function load() {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    const list = await api('/candidates?' + qs);
    countEl.textContent = `${list.length} candidate${list.length === 1 ? '' : 's'}`;
    if (!list.length) { body.replaceChildren(emptyState('No candidates match these filters.')); return; }
    const open = (id) => openCandidate(id, () => { load(); refreshBadge(); });
    body.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('thead', {}, h('tr', {}, ['Candidate', 'Step', 'Follow-up', 'Source', 'Experience', 'Applied', ''].map((x, i) => h('th', { class: i === 6 ? 'num' : i > 2 && i < 6 ? 'hide-sm' : '' }, x)))),
      h('tbody', {}, list.map((c) => {
        const overdue = c.next_follow_up && c.next_follow_up < t && !['Hired', 'Rejected', 'Withdrawn', 'New'].includes(c.stage);
        const due = c.next_follow_up === t;
        return h('tr', { class: c.stage === 'New' ? 'is-new' : overdue ? 'is-overdue' : '' },
          h('td', { 'data-span': '' }, personCell(c, open, `${c.job_title}${c.phone ? ' · ' + c.phone : ''}`)),
          h('td', {}, stageSelect(c, () => { load(); refreshBadge(); })),
          h('td', {}, c.next_follow_up ? h('span', { class: 'chip ' + (overdue ? 'red' : due ? 'amber' : '') }, overdue ? 'Overdue · ' + fmtShort(c.next_follow_up) : due ? 'Today' : fmtShort(c.next_follow_up))
            : c.stage === 'New' ? h('span', { class: 'chip s-new' }, 'Not contacted') : h('span', { class: 'faint' }, '—')),
          h('td', { class: 'hide-sm' }, c.source, c.duplicate_of ? [' ', h('span', { class: 'chip amber' }, 'Duplicate')] : null),
          h('td', { class: 'hide-sm muted' }, c.experience),
          h('td', { class: 'hide-sm muted' }, ago(c.applied_at)),
          h('td', { class: 'num' }, h('div', { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'nowrap' } }, waButton(c),
            c.has_cv ? h('a', { class: 'btn sm icon', href: `/api/candidates/${c.id}/cv`, title: 'Download CV', 'aria-label': 'Download CV' }, icon('file')) : null)));
      })))));
  }

  const sync = () => { history.replaceState(null, '', '#/candidates?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v))); load(); };
  let timer;
  const select = (key, opts, label) => h('select', { class: 'input', style: { width: 'auto' }, 'aria-label': label, onchange: (e) => { f[key] = e.target.value; sync(); } },
    opts.map(([v, l]) => h('option', { value: v, selected: f[key] === v }, l)));

  root.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('h1', {}, 'Candidates'), h('p', {}, 'Everyone who applied, in one list. Click a name for details.')),
      countEl),
    h('div', { class: 'row', style: { marginBottom: '14px' } },
      h('label', { class: 'search' }, icon('search'), h('span', { class: 'sr-only' }, 'Search'),
        h('input', { class: 'input', type: 'search', placeholder: 'Search by name', value: f.q, oninput: (e) => { clearTimeout(timer); timer = setTimeout(() => { f.q = e.target.value; sync(); }, 250); } })),
      select('job', [['', 'All jobs'], ...jobs.map((j) => [String(j.id), j.title])], 'Job'),
      select('stage', [['active', 'Active'], ['', 'All steps'], ...[...s.stages, ...s.exitStages].map((x) => [x, x])], 'Step'),
      select('source', [['', 'All sources'], ...s.sources.map((x) => [x, x])], 'Source')),
    h('section', { class: 'card' }, body));
  await load();
  if (params.get('id')) openCandidate(params.get('id'), load);
}
