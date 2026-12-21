import { h, toast } from '../ui.js';
import { api } from '../api.js';

export async function renderTemplates(root) {
  const list = await api('/templates');
  root.replaceChildren(
    h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', {}, 'Message templates'),
      h('p', {}, 'Ready-made messages you can send from a candidate’s page. Placeholders: {name} {position} {company} {interview_date} {sender}'))),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '16px' } }, list.map((t) => {
      const name = h('input', { class: 'input', value: t.name });
      const subject = h('input', { class: 'input', value: t.subject || '' });
      const body = h('textarea', { class: 'input', style: { minHeight: '200px' }, value: t.body });
      return h('section', { class: 'card card-pad stack' },
        h('label', { class: 'field' }, h('span', {}, 'Name'), name),
        h('label', { class: 'field' }, h('span', {}, 'Email subject'), subject),
        h('label', { class: 'field' }, h('span', {}, 'Message'), body),
        h('div', {}, h('button', { class: 'btn primary sm', onclick: async () => {
          await api(`/templates/${t.key}`, { method: 'PUT', body: { name: name.value, subject: subject.value, body: body.value } }); toast('Template saved');
        } }, 'Save')));
    })));
}
