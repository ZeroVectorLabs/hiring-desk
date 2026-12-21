import { h, icon, toast, stageClass, initials, waLink } from '../ui.js';
import { api, state } from '../api.js';

export function stageSelect(c, onChange) {
  const s = state.session;
  const sel = h('select', { class: 'stage-select ' + stageClass(c.stage), 'aria-label': `Step for ${c.full_name}`, disabled: s.user.role === 'manager',
    onclick: (e) => e.stopPropagation(),
    onchange: async (e) => {
      const prev = c.stage; const next = e.target.value;
      try {
        const upd = await api(`/candidates/${c.id}`, { method: 'PATCH', body: { stage: next } });
        Object.assign(c, upd); sel.className = 'stage-select ' + stageClass(next);
        toast(`${c.full_name.split(' ')[0]} → ${next}`);
        onChange?.(upd);
      } catch (ex) { e.target.value = prev; toast(ex.message, 'error'); }
    } },
  [...s.stages, ...s.exitStages].map((st) => h('option', { value: st, selected: st === c.stage }, st)));
  return sel;
}

export function personCell(c, onOpen, sub) {
  return h('div', { class: 'person', onclick: () => onOpen(c.id), role: 'button', tabindex: 0, onkeydown: (e) => e.key === 'Enter' && onOpen(c.id) },
    h('div', { class: 'avatar' }, initials(c.full_name)),
    h('div', { style: { minWidth: 0 } }, h('b', {}, c.full_name), h('small', {}, sub ?? c.job_title)));
}

export function waButton(c, text) {
  if (!c.phone) return null;
  return h('a', { class: 'btn sm icon', href: waLink(c.phone, text || `Hi ${c.full_name.split(' ')[0]}, thanks for applying for ${c.job_title}. `),
    target: '_blank', rel: 'noopener noreferrer', title: 'WhatsApp', 'aria-label': `WhatsApp ${c.full_name}`, onclick: (e) => e.stopPropagation() }, icon('chat'));
}

export function emptyState(text, ic = 'inbox') { return h('div', { class: 'empty' }, icon(ic), h('div', {}, text)); }
