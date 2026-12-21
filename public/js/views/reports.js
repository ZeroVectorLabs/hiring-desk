import { h, icon, fmtDate, fmtDateTime } from '../ui.js';
import { api, state } from '../api.js';
import { emptyState } from './common.js';

const STAGE_COLORS = { New: 'var(--sky)', Contacted: 'var(--accent)', 'Interview scheduled': 'var(--violet)', Interviewed: 'oklch(65% 0.15 320)', 'Offer sent': 'var(--amber)', Hired: 'var(--green)', Rejected: 'var(--line-2)', Withdrawn: 'var(--text-3)' };

export async function renderReports(root) {
  const s = state.session;
  const r = await api('/reports');
  const k = r.kpis;
  const stat = (label, value, sub) => h('div', { class: 'card stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value ?? '—'), h('div', { class: 'sub' }, sub));
  const table = (cols, rows, empty) => rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.num ? 'num' : '' }, c.label)))),
    h('tbody', {}, rows.map((row) => h('tr', {}, cols.map((c) => h('td', { class: c.num ? 'num' : '' }, c.get(row)))))))) : emptyState(empty, 'chart');
  const allStages = [...s.stages, ...s.exitStages];
  const maxFunnel = Math.max(1, ...r.funnel.map((f) => f.count));

  root.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('h1', {}, 'Hiring report'), h('p', {}, `${s.settings.company_name} · updated ${fmtDateTime(r.generated_at)}`)),
      h('div', { class: 'row no-print' }, h('button', { class: 'btn primary', onclick: () => print() }, icon('print'), 'Save as PDF'))),
    h('div', { class: 'bento' },
      stat('Open jobs', k.open_jobs, 'Still hiring'),
      stat('CVs this week', k.cvs_this_week, `${k.cvs_this_month} this month`),
      stat('Active candidates', k.active_candidates, 'In progress'),
      stat('Avg. time to hire', k.avg_time_to_hire !== null ? `${k.avg_time_to_hire}d` : '—', `${k.hires_this_year} hires this year`)),
    h('div', { class: 'report-grid' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Hiring funnel'), h('span', { class: 'hint' }, 'Candidates who reached each step')),
        h('div', { class: 'funnel' }, r.funnel.map((f) => h('div', { class: 'r' }, h('span', {}, f.stage), h('div', { class: 'track' }, h('i', { style: { width: (f.count / maxFunnel * 100) + '%' } })), h('b', { class: 'num' }, f.count))))),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Sources'), h('span', { class: 'hint' }, 'Where candidates came from')),
        table([{ label: 'Source', get: (x) => x.source }, { label: 'CVs', num: 1, get: (x) => x.total }, { label: 'Interviewed', num: 1, get: (x) => x.interviewed }, { label: 'Hired', num: 1, get: (x) => x.hired }, { label: 'Hire rate', num: 1, get: (x) => x.hire_rate + '%' }], r.sources, 'No applications yet.')),
      h('section', { class: 'card wide' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Pipeline by job'), h('span', { class: 'hint' }, 'Weekly')),
        h('div', { class: 'legend' }, allStages.map((st) => h('span', {}, h('i', { style: { background: STAGE_COLORS[st] } }), st))),
        table([{ label: 'Job', get: (x) => h('b', {}, x.title) },
          { label: 'Mix', get: (x) => { const tot = allStages.reduce((a, st) => a + x[st], 0) || 1; return h('div', { class: 'stack-bar' }, allStages.map((st) => x[st] ? h('i', { title: `${st}: ${x[st]}`, style: { width: (x[st] / tot * 100) + '%', background: STAGE_COLORS[st] } }) : null)); } },
          ...allStages.map((st) => ({ label: st, num: 1, get: (x) => x[st] || h('span', { class: 'faint' }, '0') }))], r.pipeline, 'No jobs yet.')),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'CVs received'), h('span', { class: 'hint' }, 'Last 7 days / this month')),
        table([{ label: 'Job', get: (x) => x.title }, { label: 'Week', num: 1, get: (x) => x.week }, { label: 'Month', num: 1, get: (x) => x.month }, { label: 'Total', num: 1, get: (x) => x.total }], r.received, 'No CVs yet.')),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Open jobs'), h('span', { class: 'hint' }, 'Days open')),
        table([{ label: 'Job', get: (x) => x.title }, { label: 'Opened', get: (x) => fmtDate(x.opened_at) }, { label: 'Days', num: 1, get: (x) => h('span', { class: 'chip ' + (x.days_open > 45 ? 'red' : x.days_open > 30 ? 'amber' : '') }, x.days_open) }, { label: 'CVs', num: 1, get: (x) => x.candidates }], r.open_jobs, 'No open jobs.')),
      h('section', { class: 'card wide' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Time to hire'), h('span', { class: 'hint' }, 'Monthly')),
        table([{ label: 'Job', get: (x) => x.title }, { label: 'Opened', get: (x) => fmtDate(x.opened_at) }, { label: 'Hired on', get: (x) => fmtDate(x.hired_on) },
          { label: 'Days from opening', num: 1, get: (x) => h('b', {}, x.days_from_open) }, { label: 'Days from first CV', num: 1, get: (x) => x.days_from_first_cv }], r.time_to_hire, 'No hires yet.'))));
}
