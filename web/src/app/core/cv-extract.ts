// Reads a CV inside the browser (no server, no AI) and suggests the candidate's details.
// PDF: pdf.js. Word .docx: unzip and read the text. Old .doc files are not read (fill in by hand).
// Everything here is a suggestion: HR reviews the fields before saving.

export interface CvGuess {
  full_name: string; email: string; phone: string; experience: string; tags: string; expected_salary: string;
  found: string[];        // which fields were auto-filled
  readable: boolean;      // false if no text could be read (scanned image / old .doc)
}

const SKILLS = [
  'Excel', 'Word', 'PowerPoint', 'Microsoft Office', 'Google Sheets', 'SAP', 'SAP B1', 'Express', 'Oracle', 'ERP', 'CRM', 'Salesforce',
  'Accounting', 'Bookkeeping', 'Payroll', 'Tax', 'Audit', 'Finance', 'Budgeting',
  'Sales', 'B2B', 'B2C', 'Negotiation', 'Key account', 'Business development', 'Marketing', 'Digital marketing', 'SEO', 'Social media', 'Content',
  'Customer service', 'Call center', 'Telesales', 'Retail', 'Cashier',
  'HR', 'Recruitment', 'Training', 'Admin', 'Administration', 'Secretary', 'Receptionist',
  'Warehouse', 'Logistics', 'Inventory', 'Procurement', 'Purchasing', 'Supply chain', 'Import', 'Export', 'Shipping', 'Forklift', 'Driving licence', 'Driving license',
  'Production', 'QC', 'Quality control', 'ISO', 'Lean', 'Maintenance', 'Electrical', 'Mechanical', 'Engineering', 'AutoCAD', 'SolidWorks',
  'Python', 'JavaScript', 'Java', 'SQL', 'PHP', 'React', 'Angular', 'Networking', 'IT support',
  'Photoshop', 'Illustrator', 'Canva', 'Graphic design', 'Video editing',
  'Project management', 'Team leadership', 'Supervisor', 'Management',
  'English', 'Thai', 'Chinese', 'Mandarin', 'Japanese', 'Korean', 'Lao', 'Burmese', 'Vietnamese', 'TOEIC', 'IELTS',
];
const BUCKETS: [number, string][] = [[1, 'Less than 1 year'], [3, '1–3 years'], [5, '3–5 years'], [10, '5–10 years'], [Infinity, '10+ years']];

// Text of the CV plus the font size of each line (the name is usually the biggest text near the top).
interface CvText { text: string; size: Map<string, number> }

async function textOfPdf(file: File): Promise<CvText> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const lines: string[] = []; const size = new Map<string, number>();
  for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    let line = ''; let lastY: number | null = null; let h = 0;
    const push = () => { const t = line.replace(/\s+/g, ' ').trim(); if (t) { lines.push(t); if (p === 1) size.set(t, Math.max(size.get(t) ?? 0, h)); } line = ''; h = 0; };
    for (const it of content.items as any[]) {
      const y = Math.round(it.transform?.[5] ?? 0);
      if (lastY !== null && Math.abs(y - lastY) > 2) push();
      line += (line && !line.endsWith(' ') && !String(it.str).startsWith(' ') ? ' ' : '') + it.str; lastY = y;
      if (String(it.str).trim()) h = Math.max(h, Math.abs(it.height || it.transform?.[3] || 0));
      if (it.hasEOL) { push(); lastY = null; }
    }
    push();
  }
  // Scanned CV (a photo of paper, no text inside): read the first pages with text recognition, on this computer.
  // Scanned CV: little real text (a scanner app may add a line like "Scanned with CamScanner"), or no contact details at all.
  const plain = lines.join('\n'); const pages = Math.min(doc.numPages, 4);
  const realText = plain.replace(/scanned (?:with|by) \S+|camscanner|adobe scan|microsoft lens/gi, '').replace(/\s/g, '');
  if (realText.length < 150 * pages || (!/@/.test(plain) && !/\d{3}[\s-]?\d{3,4}[\s-]?\d{3,4}/.test(plain))) {
    const keep = realText.length >= 150 * pages ? [...lines] : [];
    lines.length = 0; size.clear(); lines.push(...keep);
    for (let p = 1; p <= Math.min(doc.numPages, 2); p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 2.2 });
      const canvas = document.createElement('canvas'); canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
      const r = await ocr(canvas);
      for (const l of r) { lines.push(l.text); if (p === 1) size.set(l.text, l.h); }
      canvas.width = canvas.height = 0;
    }
  }
  await doc.destroy();
  return { text: lines.join('\n'), size };
}

// Text recognition (OCR) for scanned CVs: English, Thai and Lao. Everything runs in this browser; the
// recognition files are served with the app, so no CV leaves the computer.
let ocrWorker: Promise<any> | null = null; let ocrIdle: any;
async function ocr(canvas: HTMLCanvasElement): Promise<{ text: string; h: number }[]> {
  if (!ocrWorker) {
    const T: any = await import('tesseract.js');
    const base = new URL('ocr/', document.baseURI).toString();
    ocrWorker = (T.createWorker ?? T.default.createWorker)(['eng', 'tha', 'lao'], 1, {
      workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang', gzip: true, workerBlobURL: false,
    });
  }
  const w = await ocrWorker;
  clearTimeout(ocrIdle);
  const { data } = await w.recognize(canvas, {}, { blocks: true, text: true });
  ocrIdle = setTimeout(() => { w.terminate(); ocrWorker = null; }, 60_000);
  const out: { text: string; h: number }[] = [];
  for (const b of data.blocks ?? []) for (const par of b.paragraphs ?? []) for (const ln of par.lines ?? []) {
    if ((ln.confidence ?? 100) < 35) continue;
    // Thai/Lao OCR often puts spaces between letters: join them back
    const t = String(ln.text).replace(/(?<=[\u0E00-\u0EFF]) (?=[\u0E00-\u0EFF])/g, '').replace(/\s+/g, ' ').trim();
    if (t) out.push({ text: t, h: (ln.bbox?.y1 ?? 0) - (ln.bbox?.y0 ?? 0) });
  }
  if (!out.length && data.text) for (const t of String(data.text).split('\n')) if (t.trim()) out.push({ text: t.trim(), h: 0 });
  return out;
}

async function textOfDocx(file: File): Promise<CvText> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await zip.file('word/document.xml')?.async('string');
  const size = new Map<string, number>();
  if (!xml) return { text: '', size };
  const unesc = (t: string) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  const lines: string[] = [];
  for (const para of xml.split(/<\/w:p>/)) {
    const sz = Math.max(0, ...[...para.matchAll(/<w:sz w:val="(\d+)"/g)].map((m) => +m[1] / 2));
    const title = /<w:pStyle w:val="(Title|Heading1|Name)"/i.test(para) ? 28 : 0;
    for (const raw of para.replace(/<w:tab\/>/g, ' ').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '').split('\n')) {
      const t = unesc(raw).replace(/\s+/g, ' ').trim();
      if (!t) continue;
      lines.push(t); if (lines.length <= 25) size.set(t, Math.max(sz, title));
    }
  }
  return { text: lines.join('\n'), size };
}

function nameFromFile(n: string) {
  let t = n.replace(/\.(pdf|docx?|jpe?g|png)$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')                 // TadamVongpasoum → Tadam Vongpasoum
    .replace(/[_\-.()[\]+]+/g, ' ').replace(/\s+/g, ' ').trim();
  // "… MR Tadam Vongpasoum" → take the words after Mr/Ms/Mrs/Miss
  const m = t.match(/(?:^|\s)(?:mr|mrs|ms|miss|mx|dr|nai|nang|thao)\s+([\p{L}' ]+)$/iu);
  let words = (m ? m[1] : t).split(' ').filter((w) => w &&
    !/^(cv|resume|résumé|curriculum|vitae|pdf|docx?|final|new|updated?|update|my|the|copy|scan(ned)?|from|for|of|to|and|with|by|ver|version|v\d+|\d+|certificates?|cert|certs|documents?|docs?|attachments?|transcripts?|portfolio|profile|cover|letter|photo|id|passport|diploma|degree|page|img|image|doc\d*)$/i.test(w) &&
    !NOT_NAME_WORDS.has(w.toLowerCase()) &&
    !/^[A-Z]{2,4}$/.test(w) &&                            // company short names like AGL, ABC
    /^[\p{L}'’]+$/u.test(w));
  if (words.length > 3) words = words.slice(-3);
  return words.join(' ').toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
}

// Words that show a line is a heading or a job title, not a person's name.
const NOT_NAME_WORDS = new Set((
  'curriculum vitae cv resume résumé biodata profile professional personal summary objective career contact details information info ' +
  'address phone email mobile tel education experience work employment history skills skill qualifications references reference languages ' +
  'about me page date birth nationality status gender age interests hobbies certificates certifications achievements projects ' +
  'manager management executive officer assistant specialist developer engineer accountant accounting coordinator director analyst ' +
  'consultant designer teacher nurse intern supervisor administrator admin administrative clerk staff representative associate lead leader ' +
  'head chief ceo cfo coo cto senior junior trainee secretary receptionist cashier driver technician operator worker sales marketing ' +
  'finance financial hr human resources recruiter recruitment business development customer service support it software web digital ' +
  'graphic marketing logistics warehouse procurement purchasing quality control production operations project product team general ' +
  'department company limited ltd co inc university college school bachelor master degree diploma faculty candidate applicant position ' +
  'application form letter cover attached applying for job vacancy seeking looking motivated dedicated experienced results driven oriented passionate highly'
).split(' '));
const NOT_NAME_THAI_LAO = /ประวัติ|ข้อมูล|ที่อยู่|การศึกษา|ประสบการณ์|ทักษะ|ตำแหน่ง|ผู้จัดการ|เจ้าหน้าที่|พนักงาน|ฝ่าย|บริษัท|มหาวิทยาลัย|ຊີວະປະຫວັດ|ຂໍ້ມູນ|ທີ່ຢູ່|ການສຶກສາ|ປະສົບການ|ທັກສະ|ຕຳແໜ່ງ|ພະນັກງານ|ບໍລິສັດ|ມະຫາວິທະຍາໄລ/;
const TITLE_PREFIX = /^(?:mr|mrs|ms|miss|mx|dr|นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|ທ້າວ|ທ\.|ນາງ|ນ\.|ທ່ານ)\.?\s*/i;
const NAME_LABEL = /^(?:full\s*name|name(?:\s*[-&/]\s*surname)?|candidate\s*name|ชื่อ(?:\s*[-–]?\s*(?:สกุล|นามสกุล))?|ຊື່(?:\s*[-–]?\s*(?:ແລະ\s*)?ນາມສະກຸນ)?)\s*[:：\-–]\s*(.{2,60})$/i;

function titleCase(s: string) {
  // "Sounthone. KHAMPHANIT" → "Sounthone Khamphanit": no stray dots, surnames in capitals made normal
  const t = s.replace(/(\p{L})\.(?=\s|$)/gu, '$1').replace(/\s+/g, ' ').trim();
  return t.split(' ').map((w) => /\p{Ll}/u.test(w) || !/\p{Lu}/u.test(w) ? w : w.toLowerCase().replace(/(^|['’-])\p{L}/gu, (m) => m.toUpperCase())).join(' ');
}

/** How much a piece of text looks like a person's name (−1 = not a name). */
function nameScore(raw: string): number {
  const t = raw.replace(TITLE_PREFIX, '').replace(/[,.]+$/, '').trim();
  if (t.length < 3 || t.length > 45 || /[\d@:/\\|#•·,()]/.test(t)) return -1;
  if (NOT_NAME_THAI_LAO.test(t)) return -1;
  const words = t.split(/\s+/);
  if (!words.every((w) => /^[\p{L}\p{M}'’.-]+$/u.test(w))) return -1;
  if (words.some((w) => NOT_NAME_WORDS.has(w.toLowerCase().replace(/[.'’]/g, '')))) return -1;
  const thaiLao = /[\u0E00-\u0EFF]/.test(t);
  if (thaiLao) return words.length >= 2 && words.length <= 3 ? 2 : -1;
  if (words.length < 2 || words.length > 4) return -1;
  // Names are Capitalised or ALL CAPS, not sentences
  if (!words.every((w) => /^\p{Lu}/u.test(w) || /^(?:de|da|van|von|bin|binti|al|la|le|del)$/i.test(w))) return -1;
  return 2;
}

function guessName(lines: string[], size: Map<string, number>, email: string, fileName: string): { name: string; sure: boolean } {
  const top = lines.slice(0, 30);
  // 1) An explicit "Name: …" label
  for (const l of top) {
    const m = l.match(NAME_LABEL);
    if (m) { const v = m[1].split(/\s{2,}|\s[|–-]\s/)[0]; if (nameScore(v) > 0) return { name: titleCase(v.replace(TITLE_PREFIX, '')), sure: true }; }
  }
  // 2) Score candidate lines (and the parts of lines split by | – ,)
  const local = email.split('@')[0].toLowerCase().replace(/[^a-z]/g, ' ').split(' ').filter((w) => w.length >= 3);
  const maxSize = Math.max(0, ...top.map((l) => size.get(l) ?? 0));
  const fileWords = nameFromFile(fileName).toLowerCase().split(' ').filter((w) => w.length >= 3);
  let best = { name: '', score: 0 };
  top.forEach((line, i) => {
    const parts = [line, ...line.split(/\s+[|–—-]\s+|\s{3,}|\s*[|•·]\s*/).map((p) => p.trim())];
    const prefixed = TITLE_PREFIX.test(line);
    for (const part of new Set(parts)) {
      let sc = nameScore(part);
      if (sc < 0) continue;
      sc += Math.max(0, 3 - i * 0.25);                                  // near the top
      const sz = size.get(line) ?? 0;
      if (maxSize > 0 && sz >= maxSize - 0.5) sc += 4;                  // biggest text on the page
      else if (maxSize > 0 && sz >= maxSize * 0.8) sc += 1.5;
      const lw = part.toLowerCase();
      if (local.some((w) => lw.includes(w))) sc += 4;                   // matches the email address
      if (fileWords.some((w) => lw.includes(w))) sc += 3;               // matches the file name
      if (prefixed) sc += 3;                                            // Mr / นาย / ທ້າວ …
      if (part === part.toUpperCase() && /[A-Z]/.test(part)) sc += 0.5;
      if (sc > best.score) best = { name: part, score: sc };
    }
  });
  if (best.name && best.score >= 4) return { name: titleCase(best.name.replace(TITLE_PREFIX, '')), sure: true };
  // 3) Build it from the email address, e.g. somchai.kaewmanee@… → Somchai Kaewmanee
  const parts = email.split('@')[0].split(/[._-]+/).filter((w) => /^[a-z]{3,}$/i.test(w));
  if (parts.length >= 2) return { name: titleCase(parts.slice(0, 3).join(' ').toUpperCase()), sure: false };
  // 4) Fall back to the file name
  return { name: nameFromFile(fileName), sure: false };
}

function guessExperience(text: string): string {
  const now = new Date().getFullYear();
  let years = 0;
  // "5 years of experience", "3+ yrs", "ประสบการณ์ 4 ปี"
  for (const m of text.matchAll(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b(?![^\n]{0,15}\bold\b)|ประสบการณ์[^\d\n]{0,15}(\d{1,2})\s*ปี/gi)) {
    const n = +(m[1] || m[2]); if (n > 0 && n < 45) years = Math.max(years, n);
  }
  if (!years) {
    // Job date ranges such as "2016 – 2021" or "Mar 2019 - Present"
    let first = Infinity, last = 0;
    for (const m of text.matchAll(/((?:19|20)\d{2})\s*[-–—to]+\s*((?:19|20)\d{2}|present|current|now|ปัจจุบัน)/gi)) {
      const a = +m[1]; const b = /\d/.test(m[2]) ? +m[2] : now;
      if (a <= b && b <= now && now - a < 45) { first = Math.min(first, a); last = Math.max(last, b); }
    }
    if (first !== Infinity) years = last - first;
  }
  if (!years) return '';
  return BUCKETS.find(([max]) => years < max)![1];
}

export function extractFromText(text: string, fileName: string, size = new Map<string, number>()): CvGuess {
  const lines = text.split('\n');
  const found: string[] = [];
  const email = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? '').toLowerCase();
  if (email) found.push('email');
  const phoneRaw = text.match(/(?:\+?856[\s-]?|\b0)20(?:[\s-]?\d){8}\b|(?:\+?856[\s-]?|\b0)21(?:[\s-]?\d){6}\b/)?.[0] ?? text.match(/(?:\+?66[\s-]?|0)[689]\d(?:[\s-]?\d){7}|(?:\+?66[\s-]?|0)[2-7](?:[\s-]?\d){7}|\+\d{1,3}[\s-]?\d(?:[\s-]?\d){6,11}/)?.[0] ?? '';
  const phone = phoneRaw.replace(/[^\d+]/g, '').replace(/^\+?66/, '0').replace(/^\+?856/, '0');
  if (phone) found.push('phone');
  const g = guessName(lines, size, email, fileName);
  const name = g.name;
  if (g.sure) found.push('name');
  const experience = guessExperience(text);
  if (experience) found.push('experience');
  const lower = ' ' + text.toLowerCase().replace(/\s+/g, ' ') + ' ';
  const skills = SKILLS.filter((s) => new RegExp(`[^a-z]${s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^a-z]`).test(lower));
  const uniq = skills.filter((s, i) => !skills.some((o, k) => k !== i && o.length > s.length && o.toLowerCase().includes(s.toLowerCase())));
  const tags = uniq.slice(0, 8).join(', ');
  if (tags) found.push('skills');
  const sal = text.match(/(?:expected|desired)\s+salary[^\d\n]{0,20}([\d,]{4,9})|เงินเดือนที่ต้องการ[^\d\n]{0,20}([\d,]{4,9})/i);
  const expected_salary = (sal?.[1] || sal?.[2] || '').replace(/,/g, '');
  if (expected_salary) found.push('salary');
  return { full_name: name, email, phone, experience, tags, expected_salary, found, readable: text.trim().length > 30 };
}

export async function extractCv(file: File): Promise<CvGuess> {
  const empty: CvGuess = { full_name: nameFromFile(file.name), email: '', phone: '', experience: '', tags: '', expected_salary: '', found: [], readable: false };
  try {
    const ext = file.name.split('.').pop()?.toLowerCase();
    const r = ext === 'pdf' ? await textOfPdf(file) : ext === 'docx' ? await textOfDocx(file) : null;
    return r?.text ? extractFromText(r.text, file.name, r.size) : empty;
  } catch (e) { console.warn('CV could not be read:', file.name, e); return empty; }
}
