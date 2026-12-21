// Public application form. Candidates can submit only; nothing is ever read back.
import { h, icon } from './ui.js';

const root = document.getElementById('apply');
const slug = decodeURIComponent(location.pathname.split('/')[2] || '');

async function init() {
  const info = await fetch('/api/public/info').then((r) => r.json());
  document.title = `Apply · ${info.company_name}`;
  const job = info.jobs.find((j) => j.slug === slug);

  if (!info.jobs.length) { root.replaceChildren(h('div', { class: 'card done' }, h('h1', {}, 'No open positions'), h('p', { class: 'muted' }, `${info.company_name} is not hiring right now. Thank you for your interest.`))); return; }

  const err = h('div', { class: 'chip red', role: 'alert', hidden: true, style: { whiteSpace: 'normal', padding: '8px 12px', borderRadius: '10px' } });
  const fileLabel = h('b', {}, 'Tap to upload your CV');
  const fileInput = h('input', { type: 'file', name: 'cv', accept: '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document', required: true,
    onchange: () => { const f = fileInput.files[0]; fileLabel.textContent = f ? `${f.name} (${(f.size / 1048576).toFixed(1)} MB)` : 'Tap to upload your CV'; } });
  const drop = h('label', { class: 'drop' }, icon('file'), fileLabel, h('span', { class: 'faint', style: { fontSize: '.8rem' } }, `PDF or Word · max ${info.max_upload_mb} MB`), fileInput);
  ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); fileInput.files = e.dataTransfer.files; fileInput.dispatchEvent(new Event('change')); });

  const field = (label, input, req = true) => h('label', { class: 'field' }, h('span', {}, label, req ? h('em', {}, ' *') : h('span', { class: 'faint' }, ' (optional)')), input);
  const pills = (name, opts) => h('div', { class: 'pills', role: 'radiogroup' }, opts.map((o, i) => h('label', {}, h('input', { type: 'radio', name, value: o, required: i === 0 }), h('span', {}, o))));
  const submit = h('button', { class: 'btn primary', style: { height: '48px', fontSize: '1rem' } }, 'Send application');

  const form = h('form', { class: 'stack', style: { gap: '18px' }, novalidate: false, onsubmit: async (e) => {
    e.preventDefault(); err.hidden = true;
    if (!form.reportValidity()) return;
    submit.disabled = true; submit.textContent = 'Sending…';
    try {
      const fd = new FormData(form);
      const res = await fetch('/api/public/apply', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send. Please try again.');
      root.replaceChildren(h('div', { class: 'card done' }, h('div', { class: 'ok' }, icon('check')), h('h1', {}, 'Application sent!'),
        h('p', { class: 'muted' }, `Thank you, ${fd.get('full_name').split(' ')[0]}. ${info.company_name} has received your application and will contact you if your profile is a match.`)));
      scrollTo({ top: 0, behavior: 'smooth' });
    } catch (ex) { err.textContent = ex.message; err.hidden = false; submit.disabled = false; submit.textContent = 'Send application'; }
  } },
    h('input', { type: 'hidden', name: 'consent_version', value: info.consent_version }),
    h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', {}, 'Website', h('input', { name: 'website', tabindex: -1, autocomplete: 'off' }))),

    h('section', { class: 'card apply-card' },
      h('h2', {}, h('span', { class: 'n' }, '1'), 'The job'),
      job ? [h('input', { type: 'hidden', name: 'job', value: job.slug }), h('div', { class: 'link-box', style: { fontFamily: 'var(--font)', fontSize: '1rem', borderStyle: 'solid' } }, h('b', {}, job.title), job.department ? h('span', { class: 'faint' }, ' · ' + job.department) : null)]
        : field('Position you are applying for', h('select', { class: 'input', name: 'job', required: true }, h('option', { value: '' }, 'Choose a position'), info.jobs.map((j) => h('option', { value: j.slug }, j.title))))),

    h('section', { class: 'card apply-card' },
      h('h2', {}, h('span', { class: 'n' }, '2'), 'About you'),
      field('Full name', h('input', { class: 'input', name: 'full_name', autocomplete: 'name', required: true, maxlength: 120 })),
      h('div', { class: 'grid-2' },
        field('Phone / WhatsApp', h('input', { class: 'input', name: 'phone', type: 'tel', autocomplete: 'tel', inputmode: 'tel', required: true, placeholder: '08x-xxx-xxxx' })),
        field('Email', h('input', { class: 'input', name: 'email', type: 'email', autocomplete: 'email', required: true }))),
      h('div', { class: 'field' }, h('span', {}, 'Years of experience', h('em', {}, ' *')), pills('experience', info.experience)),
      h('div', { class: 'grid-2' },
        field('Expected salary (THB / month)', h('input', { class: 'input', name: 'expected_salary', inputmode: 'numeric', placeholder: 'e.g. 25,000' }), false),
        field('Earliest start date', h('input', { class: 'input', name: 'earliest_start', type: 'date' }), false)),
      h('div', { class: 'field' }, h('span', {}, 'How did you hear about this job?', h('em', {}, ' *')), pills('source', info.sources))),

    h('section', { class: 'card apply-card' },
      h('h2', {}, h('span', { class: 'n' }, '3'), 'Your CV'),
      drop,
      h('p', { class: 'faint', style: { fontSize: '.8rem' } }, 'Please do not include your ID card number, photo of your ID, or health information in your CV.')),

    h('label', { class: 'consent' }, h('input', { type: 'checkbox', name: 'consent', value: 'yes', required: true }), h('span', {}, info.consent_text)),
    err, submit,
    h('p', { class: 'faint', style: { fontSize: '.78rem', textAlign: 'center', display: 'flex', gap: '6px', justifyContent: 'center', alignItems: 'center' } }, icon('shield'), 'Your details are sent securely and only the hiring team can see them.'));

  root.replaceChildren(
    h('header', { class: 'apply-hero' },
      h('div', { class: 'row' }, h('div', { class: 'brand-mark' }, icon('spark')), h('b', {}, info.company_name)),
      h('h1', {}, job ? `Apply for ${job.title}` : 'Join our team'),
      h('p', { class: 'muted' }, 'It takes about 2 minutes. Fill in your details and attach your CV — no account needed.')),
    form);
}
init().catch(() => root.replaceChildren(h('div', { class: 'card done' }, h('h1', {}, 'Something went wrong'), h('p', { class: 'muted' }, 'Please reload the page.'))));
