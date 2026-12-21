import { h, icon, toast, copy, fmtShort, fmtDateTime, ago, plusDays, stageClass } from '../ui.js';
import { api, state } from '../api.js';
import { stageSelect, personCell, waButton, emptyState } from './common.js';
import { openCandidate } from './candidate.js';
import { refreshBadge } from '../app.js';

export async function renderToday(root) {
  const s = state.session;
  const [t, jobs, all] = await Promise.all([api('/today'), api('/jobs'), api('/candidates?stage=active')]);
  const reload = () => renderToday(root);
  const open = (id) => openCandidate(id, () => { reload(); refreshBadge(); });

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const total = t.overdue.length + t.dueToday.length + t.fresh.length;
  const dateLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const stat = (cls, ic, label, value, sub) => h('div', { class: `card stat ${cls}` },
    h('div', { class: 'ico' }, icon(ic)), h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), h('div', { class: 'sub' }, sub));

  const snooze = (c) => async (e) => {
    e.stopPropagation();
    await api(`/candidates/${c.id}`, { method: 'PATCH', body: { next_follow_up: plusDays(2) } });
    toast(`Follow-up moved to ${fmtShort(plusDays(2))}`); reload(); refreshBadge();
  };

  const task = (c, kind) => {
    const sub = kind === 'new' ? `${c.job_title} · applied ${ago(c.applied_at)}` : `${c.job_title} · ${c.stage}`;
    const li = h('li', { class: 'task' },
      personCell(c, open, sub),
      h('div', { class: 'actions' },
        kind === 'new' ? h('span', { class: 'chip s-new hide-sm' }, c.source) : null,
        kind === 'overdue' ? h('span', { class: 'chip red hide-sm' }, 'Due ' + fmtShort(c.next_follow_up)) : null,
        waButton(c),
        kind !== 'new' ? h('button', { class: 'btn sm hide-sm', title: 'Remind me in 2 days', onclick: snooze(c) }, icon('clock'), '+2d') : null,
        stageSelect(c, () => { reload(); refreshBadge(); })));
    if (c.duplicate_of) li.querySelector('.person b').append(' ', h('span', { class: 'chip amber', title: 'This person has applied before' }, 'Duplicate'));
    return li;
  };

  const group = (title, list, kind, color) => list.length ? [
    h('div', { class: 'task-group' }, h('span', { class: 'chip dot ' + color }, list.length), title),
    h('ul', { class: 'task-list' }, list.map((c) => task(c, kind)))] : null;

  // Pipeline snapshot (active candidates)
  const counts = s.stages.slice(0, 5).map((st) => ({ st, n: all.filter((c) => c.stage === st).length }));
  const max = Math.max(1, ...counts.map((c) => c.n));

  const openJobs = jobs.filter((j) => j.status === 'open');
  const jobSel = h('select', { class: 'input sm', 'aria-label': 'Job' }, h('option', { value: '' }, 'All open jobs'), openJobs.map((j) => h('option', { value: j.slug }, j.title)));
  const linkText = h('span', {}, `${s.publicUrl}/apply`);
  jobSel.onchange = () => { linkText.textContent = `${s.publicUrl}/apply${jobSel.value ? '/' + jobSel.value : ''}`; };
  const shareMsg = () => `Hi! Thanks for your interest. Please apply here and upload your CV: ${linkText.textContent}`;

  root.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' },
        h('div', { class: 'hello' }, icon('spark'), dateLabel),
        h('h1', {}, `${greet}, ${s.user.name.split(' ')[0]}`),
        h('p', {}, total ? `You have ${total} candidate${total === 1 ? '' : 's'} waiting on you today.` : 'You’re all caught up. Nice work.')),
      s.user.role !== 'manager' ? h('div', { class: 'row' },
        h('a', { class: 'btn', href: '#/reports' }, icon('chart'), 'Reports'),
        h('a', { class: 'btn primary', href: '#/jobs?new=1' }, icon('plus'), 'New job')) : null),

    s.pendingUsers ? h('a', { class: 'callout info', href: '#/settings', style: { marginBottom: '16px', color: 'var(--text)', textDecoration: 'none' } }, icon('users'),
      h('div', {}, h('b', {}, `${s.pendingUsers} account request${s.pendingUsers === 1 ? '' : 's'} waiting for approval. `), 'Review in Settings →')) : null,
    h('div', { class: 'bento' },
      stat('red', 'alert', 'Overdue', t.overdue.length, 'Follow-up date has passed'),
      stat('amber', 'clock', 'Reply today', t.dueToday.length, 'Follow-ups due ' + fmtShort(t.date)),
      stat('sky', 'inbox', 'New applicants', t.fresh.length, 'Not contacted yet'),
      stat('violet', 'cal', 'Interviews', t.upcoming.length, 'In the next 7 days')),

    h('div', { class: 'today-grid' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Your to-do'), h('span', { class: 'hint' }, 'Change a step with one click')),
        total ? [group('Overdue', t.overdue, 'overdue', 'red'), group('Reply today', t.dueToday, 'today', 'amber'), group('New — not contacted yet', t.fresh, 'new', 's-new')]
          : emptyState('Nothing waiting. New applications will appear here automatically.', 'check'),
        h('div', { style: { height: '8px' } })),

      h('div', { class: 'stack' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, icon('link'), 'Application link'), h('span', { class: 'hint' }, 'Send on WhatsApp or email')),
          h('div', { class: 'share' },
            s.user.role !== 'manager' ? jobSel : null,
            h('div', { class: 'link-box' }, linkText, h('button', { class: 'btn sm', onclick: () => copy(linkText.textContent, 'Link copied') }, icon('copy'), 'Copy')),
            h('div', { class: 'row' },
              h('button', { class: 'btn sm', onclick: () => copy(shareMsg(), 'Message copied') }, icon('chat'), 'Copy WhatsApp reply'),
              h('a', { class: 'btn sm ghost', href: '/apply', target: '_blank', rel: 'noopener' }, 'Preview form')))),

        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, 'Upcoming interviews')),
          t.upcoming.length ? h('ul', { class: 'task-list' }, t.upcoming.map((c) => h('li', { class: 'task' },
            personCell(c, open, `${c.job_title} · with ${c.interviewer || 'TBC'}`),
            h('span', { class: 'chip s-interview-scheduled' }, fmtDateTime(c.interview_at.length === 10 ? c.interview_at + 'T09:00' : c.interview_at)))))
            : emptyState('No interviews booked this week.', 'cal')),

        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', {}, 'Pipeline right now'), h('a', { class: 'hint', href: '#/candidates' }, `${all.length} active →`)),
          h('div', { class: 'mini-pipe' }, counts.map(({ st, n }) => h('div', { class: 'r' },
            h('span', { class: 'chip ' + stageClass(st), style: { justifySelf: 'start' } }, st),
            h('div', { class: 'bar' }, h('i', { style: { width: (n / max * 100) + '%' } })),
            h('b', { class: 'num' }, n))))))));
}
