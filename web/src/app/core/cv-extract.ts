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
const NOT_NAME = /curriculum|vitae|resume|résumé|profile|contact|objective|summary|personal|information|address|phone|email|mobile|tel\b|education|experience|skills|ประวัติ|ข้อมูล|ที่อยู่/i;
const BUCKETS: [number, string][] = [[1, 'Less than 1 year'], [3, '1–3 years'], [5, '3–5 years'], [10, '5–10 years'], [Infinity, '10+ years']];

async function textOfPdf(file: File): Promise<string> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    let line = ''; let lastY: number | null = null;
    for (const it of content.items as any[]) {
      const y = Math.round(it.transform?.[5] ?? 0);
      if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line); line = ''; }
      line += (line && !line.endsWith(' ') && !String(it.str).startsWith(' ') ? ' ' : '') + it.str; lastY = y;
      if (it.hasEOL) { lines.push(line); line = ''; lastY = null; }
    }
    lines.push(line);
  }
  await doc.destroy();
  return lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

async function textOfDocx(file: File): Promise<string> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return '';
  return xml.replace(/<w:tab\/>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

function nameFromFile(n: string) {
  return n.replace(/\.(pdf|docx?)$/i, '').replace(/[_\-.]+/g, ' ').replace(/\b(cv|resume|curriculum vitae|final|new|updated?|\d{2,})\b/gi, '').replace(/\s+/g, ' ').trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function guessName(lines: string[], fileName: string) {
  // Explicit "Name: …" first
  for (const l of lines.slice(0, 40)) {
    const m = l.match(/^(?:full\s*name|name|ชื่อ(?:-สกุล|\s*นามสกุล)?)\s*[:：]\s*(.{3,60})$/i);
    if (m) return clean(m[1]);
  }
  // Otherwise the first short line made of 2–4 words, no digits/@
  for (const l of lines.slice(0, 12)) {
    const t = l.replace(/^(mr|mrs|ms|miss|นาย|นางสาว|นาง)\.?\s+/i, '').trim();
    if (t.length < 4 || t.length > 45 || /[\d@:/|]/.test(t) || NOT_NAME.test(t)) continue;
    const words = t.split(/\s+/);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[\p{L}'’.-]+$/u.test(w))) return clean(t);
  }
  return nameFromFile(fileName);
  function clean(s: string) {
    const t = s.replace(/\s+/g, ' ').trim();
    return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()) : t;
  }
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

export function extractFromText(text: string, fileName: string): CvGuess {
  const lines = text.split('\n');
  const found: string[] = [];
  const email = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? '').toLowerCase();
  if (email) found.push('email');
  const phoneRaw = text.match(/(?:\+?66[\s-]?|0)[689]\d(?:[\s-]?\d){7}|(?:\+?66[\s-]?|0)[2-7](?:[\s-]?\d){7}|\+\d{1,3}[\s-]?\d(?:[\s-]?\d){6,11}/)?.[0] ?? '';
  const phone = phoneRaw.replace(/[^\d+]/g, '').replace(/^\+?66/, '0');
  if (phone) found.push('phone');
  const name = guessName(lines, fileName);
  if (name && name !== nameFromFile(fileName)) found.push('name');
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
    const text = ext === 'pdf' ? await textOfPdf(file) : ext === 'docx' ? await textOfDocx(file) : '';
    return text ? extractFromText(text, file.name) : empty;
  } catch { return empty; }
}
