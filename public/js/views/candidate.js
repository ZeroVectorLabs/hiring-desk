import { h, icon, toast, copy, confirmDlg, dialog, fmtDate, fmtDateTime, money, initials, stageClass, waLink } from '../ui.js';
import { api, state } from '../api.js';
import { stageSelect } from './common.js';

let templatesCache = null;

export async function openCandidate(id, onChange) {
  const s = state.session;
  const isStaff = s.user.role !== 'manager';
  document.querySelector('.drawer')?.remove();
  const panel = h('div', { class: 'drawer-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Candidate' });
  const drawer = h('div', { class: 'drawer' }, h('div', { class: 'drawer-backdrop', onclick: () => close() }), panel);
  const esc = (e) => e.key === 'Escape' && close();
  let dirty = false;
  function close() { drawer.remove(); document.removeEventListener('keydown', esc); if (dirty) onChange?.(); }
  document.addEventListener('keydown', esc);
  document.body.append(drawer);

  async function render() {
    const c = await api(`/candidates/${id}`);
    const patch = async (body, msg = 'Saved') => {
      try { await api(`/candidates/${id}`, { method: 'PATCH', body }); dirty = true; toast(msg); render(); }
      catch (ex) { toast(ex.message, 'error'); }
    };
    const stepIdx = s.stages.indexOf(c.stage);
    const fact = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value || '—'));

    const notes = h('textarea', { class: 'input', placeholder: 'Phone screen notes, salary discussion, impressions…', value: c.notes || '' });
    const followUp = h('input', { class: 'input', type: 'date', value: c.next_follow_up || '', disabled: !isStaff, onchange: (e) => patch({ next_follow_up: e.target.value || null }, 'Follow-up date saved') });
    const interviewer = h('input', { class: 'input', value: c.interviewer || '', placeholder: 'e.g. Khun Arisa (Sales Manager)', onchange: (e) => patch({ interviewer: e.target.value }) });
    const interviewAt = h('input', { class: 'input', type: 'datetime-local', value: c.interview_at && c.interview_at.length === 10 ? c.interview_at + 'T09:00' : c.interview_at || '', onchange: (e) => patch({ interview_at: e.target.value }, 'Interview time saved') });

    panel.replaceChildren(
      h('div', { class: 'cd-head' },
        h('div', { class: 'top' },
          h('div', { class: 'avatar' }, initials(c.full_name)),
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('h2', { style: { fontSize: '1.25rem' } }, c.full_name),
            h('div', { class: 'muted', style: { fontSize: '.88rem' } }, `${c.job_title} · applied ${fmtDate(c.applied_at)} via ${c.source}`)),
          h('button', { class: 'btn ghost icon', 'aria-label': 'Close', onclick: close }, icon('x'))),
        h('div', { class: 'row', style: { marginTop: '14px' } },
          stageSelect(c, () => { dirty = true; render(); }),
          c.phone ? h('a', { class: 'btn sm', href: `tel:${c.phone}` }, icon('phone'), 'Call') : null,
          c.phone ? h('a', { class: 'btn sm', href: waLink(c.phone, `Hi ${c.full_name.split(' ')[0]}, `), target: '_blank', rel: 'noopener noreferrer' }, icon('chat'), 'WhatsApp') : null,
          c.email ? h('a', { class: 'btn sm', href: `mailto:${c.email}` }, icon('mail'), 'Email') : null,
          c.has_cv ? h('a', { class: 'btn sm primary', href: `/api/candidates/${c.id}/cv` }, icon('file'), 'CV') : null),
        h('div', { class: 'stepper', 'aria-hidden': 'true' }, s.stages.map((st, i) => h('button', { class: i <= stepIdx ? 'done' : '', title: st, tabindex: -1, onclick: () => isStaff && patch({ stage: st }, `Moved to ${st}`) }))),
        h('div', { class: 'stepper-labels' }, h('span', {}, 'New'), h('span', {}, ['New', 'Hired'].includes(c.stage) ? '' : c.stage), h('span', {}, 'Hired'))),

      h('div', { class: 'cd-body' },
        c.duplicates?.length ? h('div', { class: 'callout' }, icon('alert'), h('div', {}, h('b', {}, 'Applied before. '),
          c.duplicates.map((d, i) => [i ? ', ' : '', h('a', { href: '#', onclick: (e) => { e.preventDefault(); id = d.id; render(); } }, `${d.job_title} (${d.stage}, ${fmtDate(d.applied_at)})`)]))) : null,
        c.cv_scan === 'flagged' ? h('div', { class: 'callout' }, icon('alert'), h('div', {}, 'This PDF contains active content (scripts or attachments). Open it with care or ask the candidate for a plain copy.')) : null,
        c.has_cv && c.cv_scan === 'unscanned' ? h('div', { class: 'callout info' }, icon('shield'), h('div', {}, 'File type was verified. Antivirus scanning is not set up yet (see README).')) : null,

        h('section', { class: 'card card-pad' },
          h('h3', { style: { marginBottom: '12px' } }, 'Details'),
          h('dl', { class: 'facts' },
            fact('Phone / WhatsApp', c.phone), fact('Email', c.email),
            fact('Experience', c.experience), fact('Expected salary', c.expected_salary ? money(c.expected_salary) + ' / month' : '—'),
            fact('Earliest start', c.earliest_start ? fmtDate(c.earliest_start) : '—'), fact('Source', c.source),
            fact('CV file', c.cv_name), fact('Consent', c.consent_at ? `Given ${fmtDate(c.consent_at)} (v. ${c.consent_version})` : '—'))),

        h('section', { class: 'card card-pad stack' },
          h('h3', {}, 'Follow-up & interview'),
          h('div', { class: 'grid-2' },
            h('label', { class: 'field' }, h('span', {}, 'Next follow-up'), followUp),
            h('label', { class: 'field' }, h('span', {}, 'Interview date & time'), interviewAt)),
          h('label', { class: 'field' }, h('span', {}, 'Interviewer'), interviewer),
          h('div', { class: 'field' }, h('span', {}, 'Score (1–10)'),
            h('div', { class: 'score' }, Array.from({ length: 10 }, (_, i) => h('button', { class: c.score === i + 1 ? 'on' : '', 'aria-pressed': c.score === i + 1, onclick: () => patch({ score: c.score === i + 1 ? null : i + 1 }, 'Score saved') }, i + 1))))),

        h('section', { class: 'card card-pad stack' },
          h('div', { class: 'row' }, h('h3', {}, 'Notes'), h('span', { class: 'spacer' }), h('span', { class: 'faint', style: { fontSize: '.76rem' } }, 'Encrypted · no ID numbers or health info')),
          notes, h('div', {}, h('button', { class: 'btn sm primary', onclick: () => patch({ notes: notes.value }, 'Notes saved') }, 'Save notes'))),

        isStaff ? h('section', { class: 'card card-pad stack' },
          h('h3', {}, 'Send a message'),
          h('div', { class: 'row' }, await templateButtons(c))) : null,

        h('section', { class: 'card card-pad' },
          h('h3', { style: { marginBottom: '12px' } }, 'History'),
          h('ul', { class: 'timeline' }, c.history.map((x) => h('li', {}, h('div', {},
            h('b', {}, x.from_stage ? `${x.from_stage} → ${x.to_stage}` : 'Applied'), ' ',
            h('span', { class: 'faint' }, `${fmtDateTime(x.changed_at)}${x.by_name ? ' · ' + x.by_name : ''}`)))))),

        isStaff ? h('section', { class: 'card card-pad stack' },
          h('h3', {}, 'Privacy (PDPA)'),
          h('p', { class: 'muted', style: { fontSize: '.86rem' } }, 'If the candidate asks to see or delete their data, use these buttons. Erasing removes their personal data and CV permanently and keeps only anonymous numbers for reports.'),
          h('div', { class: 'row' },
            h('a', { class: 'btn sm', href: `/api/candidates/${c.id}/export` }, icon('download'), 'Export their data'),
            h('button', { class: 'btn sm danger', onclick: async () => {
              if (!(await confirmDlg('Erase this candidate?', `${c.full_name}'s personal details and CV will be permanently deleted. This cannot be undone.`, 'Erase permanently', true))) return;
              await api(`/candidates/${c.id}/erase`, { method: 'POST', body: { reason: 'Candidate request' } });
              toast('Personal data erased'); dirty = true; close();
            } }, icon('trash'), 'Erase personal data'))) : null));
  }

  async function templateButtons(c) {
    templatesCache ??= await api('/templates');
    const fill = (t) => t.replaceAll('{name}', c.full_name.split(' ')[0]).replaceAll('{position}', c.job_title)
      .replaceAll('{company}', s.settings.company_name).replaceAll('{sender}', s.user.name)
      .replaceAll('{interview_date}', c.interview_at ? fmtDateTime(c.interview_at.length === 10 ? c.interview_at + 'T09:00' : c.interview_at) : '[date & time]');
    return templatesCache.map((t) => h('button', { class: 'btn sm', onclick: () => {
      const body = h('textarea', { class: 'input', style: { minHeight: '220px' }, value: fill(t.body) });
      const subject = fill(t.subject || '');
      dialog(t.name, [h('p', { class: 'muted', style: { fontSize: '.85rem' } }, 'Edit if needed, then send it from your own WhatsApp or email.'), body], (closeDlg) => [
        h('button', { class: 'btn', onclick: () => copy(body.value, 'Message copied') }, icon('copy'), 'Copy'),
        c.email ? h('a', { class: 'btn', href: `mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.value)}`, onclick: closeDlg }, icon('mail'), 'Email') : null,
        c.phone ? h('a', { class: 'btn primary', href: '#', onclick: (e) => { e.preventDefault(); window.open(waLink(c.phone, body.value), '_blank', 'noopener'); closeDlg(); } }, icon('chat'), 'WhatsApp') : null]);
    } }, t.name));
  }

  panel.append(h('div', { class: 'empty' }, 'Loading…'));
  try { await render(); } catch (e) { panel.replaceChildren(h('div', { class: 'empty' }, e.message)); }
}
