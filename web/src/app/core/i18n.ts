// Language switch (English / ไทย / ລາວ). Translates the text the app shows, live, without reloading.
// Works on every screen: each English phrase on the page is looked up in DICT and replaced.
import { Component, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DICT } from './i18n-dict';

export type Lang = 'en' | 'th' | 'lo';
const KEY = 'hiring-desk-lang';
const IDX: Record<Lang, number> = { en: -1, th: 0, lo: 1 };
export const LOCALE: Record<Lang, string> = { en: 'en-GB', th: 'th-TH', lo: 'lo-LA' };

let current: Lang = (() => { try { const v = localStorage.getItem(KEY) as Lang; return v === 'th' || v === 'lo' ? v : 'en'; } catch { return 'en'; } })();
export const currentLang = () => current;
export const currentLocale = () => LOCALE[current];

// Phrases with numbers or names in them.
const W = (th: string, lo: string) => [th, lo];
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/^(Good (?:morning|afternoon|evening)), (.+)$/, (m) => DICT[m[1]].map((g) => `${g} ${m[2]}`)],
  [/^You have (\d+) candidates? waiting on you today\.$/, (m) => W(`มีผู้สมัคร ${m[1]} คนรอคุณอยู่วันนี้`, `ມີຜູ້ສະໝັກ ${m[1]} ຄົນລໍຖ້າທ່ານມື້ນີ້`)],
  [/^applied (.+)$/, (m) => [`สมัคร${ago(m[1], 0)}`, `ສະໝັກ${ago(m[1], 1)}`]],
  [/^(\d+m|\d+h|\d+ days|yesterday)( ago)?$/, (m) => [ago(m[0], 0), ago(m[0], 1)]],
  [/^Due (.+)$/, (m) => W(`ครบกำหนด ${m[1]}`, `ຄົບກຳນົດ ${m[1]}`)],
  [/^Overdue · (.+)$/, (m) => W(`เลยกำหนด · ${m[1]}`, `ກາຍກຳນົດ · ${m[1]}`)],
  [/^Follow-ups due (.+)$/, (m) => W(`ติดตามครบกำหนด ${m[1]}`, `ຕິດຕາມຄົບກຳນົດ ${m[1]}`)],
  [/^Open · (\d+) days$/, (m) => W(`เปิดรับ · ${m[1]} วัน`, `ເປີດຮັບ · ${m[1]} ວັນ`)],
  [/^Opened (.+)$/, (m) => W(`เปิดเมื่อ ${m[1]}`, `ເປີດເມື່ອ ${m[1]}`)],
  [/^(\d+) candidates?$/, (m) => W(`ผู้สมัคร ${m[1]} คน`, `ຜູ້ສະໝັກ ${m[1]} ຄົນ`)],
  [/^(\d+) (?:people|person)$/, (m) => W(`${m[1]} คน`, `${m[1]} ຄົນ`)],
  [/^(\d+) new$/, (m) => W(`ใหม่ ${m[1]}`, `ໃໝ່ ${m[1]}`)],
  [/^(\d+) active →$/, (m) => W(`กำลังดำเนินการ ${m[1]} →`, `ກຳລັງດຳເນີນການ ${m[1]} →`)],
  [/^(\d+) in pool fit$/, (m) => W(`เหมาะ ${m[1]} คนในคลัง`, `ເໝາະ ${m[1]} ຄົນໃນຄັງ`)],
  [/^with (.+)$/, (m) => W(`กับ ${m[1]}`, `ກັບ ${m[1]}`)],
  [/^Save (\d+) CVs?$/, (m) => W(`บันทึก CV ${m[1]} ไฟล์`, `ບັນທຶກ CV ${m[1]} ໄຟລ໌`)],
  [/^Apply for (.+)$/, (m) => W(`สมัครตำแหน่ง ${m[1]}`, `ສະໝັກຕຳແໜ່ງ ${m[1]}`)],
  [/^Overdue, (.+)$/, (m) => W(`เลยกำหนด ${m[1]}`, `ກາຍກຳນົດ ${m[1]}`)],
  [/^Open (\d+) days$/, (m) => W(`เปิดรับ ${m[1]} วัน`, `ເປີດຮັບ ${m[1]} ວັນ`)],
  [/^(\d+) more in the talent pool$/, (m) => W(`อีก ${m[1]} คนในคลังผู้สมัคร`, `ອີກ ${m[1]} ຄົນໃນຄັງຜູ້ສະໝັກ`)],
  [/^, (\d+) new$/, (m) => W(`, ใหม่ ${m[1]}`, `, ໃໝ່ ${m[1]}`)],
  [/^(.+), day (\d+) of (\d+)$/, (m) => W(`${m[1]}, วันที่ ${m[2]} จาก ${m[3]}`, `${m[1]}, ມື້ທີ ${m[2]} ຈາກ ${m[3]}`)],
  [/^day (\d+) of (\d+)$/, (m) => W(`วันที่ ${m[1]} จาก ${m[2]}`, `ມື້ທີ ${m[1]} ຈາກ ${m[2]}`)],
  [/^Apply to (.+)$/, (m) => W(`สมัครงานกับ ${m[1]}`, `ສະໝັກວຽກກັບ ${m[1]}`)],
  [/^PDF or Word, up to (\d+) MB$/, (m) => W(`PDF หรือ Word ไม่เกิน ${m[1]} MB`, `PDF ຫຼື Word ບໍ່ເກີນ ${m[1]} MB`)],
  [/^Auto-filled (\d+)$/, (m) => W(`กรอกให้ ${m[1]} ช่อง`, `ຕື່ມໃຫ້ ${m[1]} ຊ່ອງ`)],
  [/^✓ Auto-filled (\d+)$/, (m) => W(`✓ กรอกให้ ${m[1]} ช่อง`, `✓ ຕື່ມໃຫ້ ${m[1]} ຊ່ອງ`)],
  [/^Fits: (.+)$/, (m) => W(`เหมาะกับ: ${m[1]}`, `ເໝາະກັບ: ${m[1]}`)],
  [/^Job: (.+)$/, (m) => W(`ตำแหน่ง: ${m[1]}`, `ຕຳແໜ່ງ: ${m[1]}`)],
  [/^Thank you, (.+?)\. (.+) has received your application and will contact you if your profile is a match\.$/, (m) =>
    W(`ขอบคุณ ${m[1]} ${m[2]} ได้รับใบสมัครของคุณแล้ว และจะติดต่อกลับหากคุณสมบัติตรงกับตำแหน่ง`, `ຂອບໃຈ ${m[1]} ${m[2]} ໄດ້ຮັບໃບສະໝັກຂອງທ່ານແລ້ວ ແລະ ຈະຕິດຕໍ່ກັບຖ້າຄຸນສົມບັດກົງກັບຕຳແໜ່ງ`)],
  [/^(.+) is not hiring right now\. Thank you for your interest\.$/, (m) => W(`${m[1]} ยังไม่เปิดรับสมัครในขณะนี้ ขอบคุณที่สนใจ`, `${m[1]} ຍັງບໍ່ເປີດຮັບສະໝັກໃນຕອນນີ້ ຂອບໃຈທີ່ສົນໃຈ`)],
  [/^Delete (.+)\?$/, (m) => W(`ลบ ${m[1]}?`, `ລຶບ ${m[1]}?`)],
  [/^Delete the job “(.+)”\?$/, (m) => W(`ลบตำแหน่ง “${m[1]}”?`, `ລຶບຕຳແໜ່ງ “${m[1]}”?`)],
  [/^Its (\d+) candidates? will be kept and moved to the Talent pool\. The application link will stop working\.$/, (m) =>
    W(`ผู้สมัคร ${m[1]} คนจะถูกย้ายไปคลังผู้สมัคร ลิงก์สมัครจะใช้ไม่ได้`, `ຜູ້ສະໝັກ ${m[1]} ຄົນຈະຖືກຍ້າຍໄປຄັງຜູ້ສະໝັກ ລິ້ງສະໝັກຈະໃຊ້ບໍ່ໄດ້`)],
  [/^Move (.+) to a job$/, (m) => W(`ย้าย ${m[1]} เข้าตำแหน่ง`, `ຍ້າຍ ${m[1]} ເຂົ້າຕຳແໜ່ງ`)],
  [/^(\d+) CVs? added( to the talent pool)?$/, (m) => W(`เพิ่ม CV ${m[1]} ไฟล์แล้ว`, `ເພີ່ມ CV ${m[1]} ໄຟລ໌ແລ້ວ`)],
  [/^(.+) → (New|Contacted|Phone screening|Interview scheduled|Interviewed|Offer sent|Hired|Rejected|Withdrawn)$/, (m) => DICT[m[2]].map((s) => `${m[1]} → ${s}`)],
  [/^(.+) moved to (New|Contacted|Phone screening|Interview scheduled|Interviewed|Offer sent|Hired|Rejected|Withdrawn)$/, (m) => DICT[m[2]].map((s, i) => i ? `${m[1]} ຍ້າຍໄປ ${s}` : `${m[1]} ย้ายไป ${s}`)],
  [/^(\d+) candidates?$/, (m) => W(`ผู้สมัคร ${m[1]} คน`, `ຜູ້ສະໝັກ ${m[1]} ຄົນ`)],
];
function ago(s: string, i: number) {
  const m = s.match(/^(\d+)(m|h| days)/);
  if (s.startsWith('yesterday')) return [' เมื่อวาน', ' ມື້ວານ'][i];
  if (!m) return ' ' + s;
  const unit = { m: [' นาทีที่แล้ว', ' ນາທີກ່ອນ'], h: [' ชั่วโมงที่แล้ว', ' ຊົ່ວໂມງກ່ອນ'], ' days': [' วันที่แล้ว', ' ມື້ກ່ອນ'] }[m[2] as 'm'][i];
  return ` ${m[1]}${unit}`;
}

export function tr(text: string, lang: Lang = current): string {
  if (lang === 'en' || !text) return text;
  const lead = text.match(/^\s*/)![0], trail = text.match(/\s*$/)![0];
  const core = text.trim().replace(/\s+/g, ' ');
  if (!core || !/[A-Za-z]/.test(core)) return text;
  const hit = DICT[core];
  if (hit) return lead + hit[IDX[lang]] + trail;
  for (const [re, fn] of PATTERNS) { const m = core.match(re); if (m) return lead + fn(m)[IDX[lang]] + trail; }
  // "A · B · C": translate the parts we know
  if (core.includes(' · ')) { const parts = core.split(' · ').map((p) => DICT[p]?.[IDX[lang]] ?? tryPattern(p, lang) ?? p); return lead + parts.join(' · ') + trail; }
  return text;
}
function tryPattern(p: string, lang: Lang) { for (const [re, fn] of PATTERNS) { const m = p.match(re); if (m) return fn(m)[IDX[lang]]; } return null; }

@Injectable({ providedIn: 'root' })
export class I18n {
  lang = signal<Lang>(current);
  private orig = new WeakMap<Node, { src: string; out: string }>();
  private attrs = new WeakMap<Element, Record<string, { src: string; out: string }>>();
  private started = false;

  start() {
    if (this.started) return; this.started = true;
    document.documentElement.lang = current;
    new MutationObserver((ms) => {
      if (current === 'en') return;
      for (const m of ms) {
        if (m.type === 'characterData') this.text(m.target as Text);
        else if (m.type === 'attributes') this.attr(m.target as Element, m.attributeName!);
        else m.addedNodes.forEach((n) => this.walk(n));
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label'] });
    this.walk(document.body);
  }
  private router = inject(Router);
  set(l: Lang) {
    if (l === current) return;
    current = l; this.lang.set(l); document.documentElement.lang = l;
    try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
    this.walk(document.body);
    // Re-open the current page so dates and numbers are shown in the new language (not the application form: keep what was typed).
    const url = this.router.url;
    if (!url.startsWith('/apply')) this.router.navigateByUrl('/_', { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
  }
  private walk(n: Node) {
    if (n.nodeType === 3) { this.text(n as Text); return; }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'TEXTAREA' || (el as HTMLElement).dataset?.['noI18n'] !== undefined) return;
    for (const a of ['placeholder', 'title', 'aria-label']) if (el.hasAttribute(a)) this.attr(el, a);
    el.childNodes.forEach((c) => this.walk(c));
  }
  private text(t: Text) {
    if (t.parentElement?.closest('textarea, [data-no-i18n], .lang-switch')) return;
    const rec = this.orig.get(t);
    const now = t.data;
    const src = rec && now === rec.out ? rec.src : now;   // Angular may have written new English text
    const out = tr(src);
    this.orig.set(t, { src, out });
    if (t.data !== out) t.data = out;
  }
  private attr(el: Element, a: string) {
    const all = this.attrs.get(el) ?? {}; const rec = all[a]; const now = el.getAttribute(a) ?? '';
    const src = rec && now === rec.out ? rec.src : now; const out = tr(src);
    all[a] = { src, out }; this.attrs.set(el, all);
    if (now !== out) el.setAttribute(a, out);
  }
}

@Component({
  selector: 'app-lang',
  host: { class: 'lang-switch' },
  template: `<div class="seg" role="group" aria-label="Language">
    @for (l of langs; track l.id) { <button type="button" [attr.aria-pressed]="i18n.lang() === l.id" (click)="i18n.set(l.id)" [title]="l.title">{{ l.label }}</button> }
  </div>`,
})
export class LangSwitch {
  i18n = inject(I18n);
  langs: { id: Lang; label: string; title: string }[] = [{ id: 'en', label: 'EN', title: 'English' }, { id: 'th', label: 'ไทย', title: 'ภาษาไทย' }, { id: 'lo', label: 'ລາວ', title: 'ພາສາລາວ' }];
}
