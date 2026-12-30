import { Skeleton } from './common';
import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';
import { Icon } from '../core/icon';
import { Drawer } from '../core/drawer';
import { Confirm } from '../core/confirm';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { fmtDate, fmtDateTime, firstName, initials, money, waLink, icsEvent, downloadIcs } from '../core/util';
import { StageSelect } from './common';

@Component({
  selector: 'app-candidate-drawer',
  imports: [FormsModule, RouterLink, Icon, StageSelect, Skeleton],
  template: `
  <div class="drawer">
    <div class="drawer-backdrop" (click)="drawer.close()"></div>
    <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="Candidate" [class.under-cv]="!!cv()">
      @if (c(); as c) {
        <div class="cd-head">
          <div class="top">
            <div class="avatar">{{ ini(c.full_name) }}</div>
            <div style="min-width:0;flex:1"><h2 style="font-size:var(--fs-head)">{{ c.full_name }}</h2>
              <div class="muted" style="font-size:var(--fs-body)">{{ c.job_title }}, {{ c.in_pool || c.consent_version === 'staff-upload' ? 'added' : 'applied' }} {{ date(c.applied_at) }} via {{ c.source }}</div></div>
            <button class="btn ghost icon" aria-label="Close" (click)="drawer.close()"><app-icon name="x" /></button>
          </div>
          <div class="row" style="margin-top:14px">
            @if (c.in_pool) { <a class="btn sm" routerLink="/pool" (click)="drawer.close()"><app-icon name="layers" />In talent pool</a> }
            @else { <app-stage-select [c]="c" (changed)="c$.set($event)" /> }
            @if (c.phone) { <a class="btn sm" [href]="'tel:' + c.phone"><app-icon name="phone" />Call</a>
              <a class="btn sm" [href]="wa(c.phone, 'Hi ' + first(c.full_name) + ', ')" target="_blank" rel="noopener noreferrer"><app-icon name="chat" />WhatsApp</a> }
            @if (c.email) { <a class="btn sm" [href]="'mailto:' + c.email"><app-icon name="mail" />Email</a> }
            @if (c.has_cv) { <button class="btn sm primary" (click)="viewCv()" [attr.aria-pressed]="!!cv()"><app-icon name="file" />View CV</button>
              <button class="btn sm icon" title="Download CV" aria-label="Download CV" (click)="api.download('/candidates/' + c.id + '/cv', 'cv')"><app-icon name="download" /></button> }
            @if (!c.in_pool && isStaff()) { <button class="btn sm ghost" title="Take them out of this job and keep their CV in the Talent pool" (click)="keepForLater()"><app-icon name="layers" />Keep for later jobs</button> }
          </div>
          @if (!c.in_pool) {
          <div class="stepper" aria-hidden="true">
            @for (st of stages(); track st; let i = $index) {
              <button tabindex="-1" [title]="st" [class.done]="i <= stepIdx()" (click)="isStaff() && save({ stage: st }, 'Moved to ' + st)"></button>
            }
          </div>
          <div class="stepper-labels"><span>New</span><span>{{ c.stage === 'New' || c.stage === 'Hired' ? '' : c.stage }}</span><span>Hired</span></div>
          }
        </div>

        <div class="cd-body">
          @if (step(); as st) {
            <section class="card card-pad stack step-view" style="gap:12px">
              @if (st.kind === 'confirm') {
                <h3>{{ st.title }}</h3><p class="muted">{{ st.text }}</p>
                <div class="row"><button class="btn" (click)="answer(false)">Cancel</button>
                  <button class="btn" [class.primary]="st.safe" [class.danger-solid]="!st.safe" (click)="answer(true)">{{ st.ok }}</button></div>
              } @else if (tpl(); as t) {
                <div class="row"><h3 class="grow">{{ t.name }}</h3><button class="btn ghost sm" (click)="step.set(null)"><app-icon name="x" />Close</button></div>
                <p class="muted">Edit if needed, then send it from your own WhatsApp or email.</p>
                <textarea class="input" style="min-height:220px" [(ngModel)]="tplBody" aria-label="Message"></textarea>
                <div class="row">
                  <button class="btn" (click)="toasts.copy(tplBody, 'Message copied')"><app-icon name="copy" />Copy message</button>
                  @if (c.email) { <a class="btn" [href]="mailto()" (click)="step.set(null)"><app-icon name="mail" />Send by email</a> }
                  @if (c.phone) { <a class="btn primary" [href]="wa(c.phone, tplBody)" target="_blank" rel="noopener noreferrer" (click)="step.set(null)"><app-icon name="chat" />Send on WhatsApp</a> }
                </div>
              }
            </section>
          } @else {
          @if (isStaff() && (c.stage === 'Phone screening' || c.screen_outcome)) {
            <section class="card card-pad stack screen-result" [class.done]="c.screen_outcome" style="gap:10px">
              <div class="row"><h3 class="grow">Phone screen result</h3>
                @if (c.screen_outcome === 'continue') { <span class="chip pace-ok">Continued</span> }
                @if (c.screen_outcome === 'stop') { <span class="chip pace-risk">Not continued</span> }
                @if (c.screen_at) { <span class="faint" style="font-size:var(--fs-small)">{{ dt(c.screen_at) }}</span> }</div>
              <textarea class="input" rows="2" maxlength="1000" [(ngModel)]="screenNote" [placeholder]="screenPh"></textarea>
              @if (!c.screen_outcome) {
                <div class="row">
                  <button class="btn primary" (click)="screenDecide('continue')"><app-icon name="check" />Continue to interview</button>
                  <button class="btn danger" (click)="screenDecide('stop')"><app-icon name="x" />Don't continue</button>
                </div>
                <div class="faint" style="font-size:var(--fs-small)">Continue moves them to <b>Interview scheduled</b>. Don't continue moves them to <b>Rejected</b>; you can still keep their CV for later jobs.</div>
              } @else {
                <div class="row">
                  <button class="btn sm" [disabled]="screenNote === (c.screen_note || '')" (click)="save({ screen_note: screenNote }, 'Result saved')">Save result</button>
                  @if (c.screen_outcome === 'stop' && !c.in_pool) { <button class="btn sm ghost" (click)="keepForLater()"><app-icon name="layers" />Keep for later jobs</button> }
                </div>
              }
            </section>
          }
          @if (c.duplicates?.length) {
            <div class="callout"><app-icon name="alert" /><div><b>Applied before. </b>
              @for (d of c.duplicates; track d.id; let last = $last) { <a href="" (click)="$event.preventDefault(); drawer.open(d.id)">{{ d.job_title }} ({{ d.stage }}, {{ date(d.applied_at) }})</a>{{ last ? '' : ', ' }} }
            </div></div>
          }
          @if (c.cv_scan === 'flagged') { <div class="callout"><app-icon name="alert" /><div>This PDF contains active content (scripts or attachments). Open it with care or ask the candidate for a plain copy.</div></div> }
          @if (c.has_cv && c.cv_scan === 'unscanned') { <div class="callout info"><app-icon name="shield" /><div>{{ api.demo ? 'Demo: no real CV files are stored online.' : 'File type was verified. Antivirus scanning is not set up yet (see README).' }}</div></div> }

          @if (c.fits?.length || c.tags) {
            <section class="card card-pad"><h3 style="margin-bottom:10px">Talent pool</h3>
              @if (c.tags) { <p class="muted" style="font-size:var(--fs-body);margin-bottom:8px">Skills / notes: {{ c.tags }}</p> }
              <div class="row" style="gap:6px"><span class="faint" style="font-size:var(--fs-small)">Fits:</span>@for (f of c.fits; track f.job_id) { <span class="chip s-contacted">{{ f.title }}</span> } @empty { <span class="faint">not marked yet</span> }</div>
            </section>
          }
          <section class="card card-pad"><h3 style="margin-bottom:12px">Details</h3>
            <dl class="facts">
              <div><dt>Phone / WhatsApp</dt><dd>{{ c.phone || '—' }}</dd></div><div><dt>Email</dt><dd>{{ c.email || '—' }}</dd></div>
              <div><dt>Experience</dt><dd>{{ c.experience || '—' }}</dd></div><div><dt>Expected salary</dt><dd>{{ c.expected_salary ? money(c.expected_salary) + ' / month' : '—' }}</dd></div>
              <div><dt>Earliest start</dt><dd>{{ c.earliest_start ? date(c.earliest_start) : '—' }}</dd></div><div><dt>Source</dt><dd>{{ c.source }}</dd></div>
              <div><dt>CV file</dt><dd>{{ c.cv_name || '—' }}</dd></div><div><dt>Consent</dt><dd>{{ c.consent_version === 'staff-upload' ? (c.consent_basis || 'CV sent by candidate') : c.consent_at ? 'Given ' + date(c.consent_at) + ' (v. ' + c.consent_version + ')' : '—' }}</dd></div>
            </dl>
          </section>

          <section class="card card-pad stack"><h3>Follow-up &amp; interview</h3>
            <div class="grid-2">
              <label class="field"><span>Next follow-up</span><input class="input" type="date" [value]="c.next_follow_up || ''" [disabled]="!isStaff()" (change)="save({ next_follow_up: $any($event.target).value || null }, 'Follow-up date saved')"></label>
              <label class="field"><span>Phone screen date &amp; time</span><input class="input" type="datetime-local" [value]="dtValue(c.screen_at)" [disabled]="!isStaff()" (change)="setScreen($any($event.target).value)"></label>
            </div>
            <label class="field"><span>Interview date &amp; time</span><input class="input" #ivInput type="datetime-local" [value]="ivValue()" (change)="save({ interview_at: $any($event.target).value }, 'Interview time saved')"></label>
            @if (c.screen_at || c.interview_at) {
              <div class="reminders">
                <div class="faint" style="font-size:var(--fs-small)">Reminders on your phone: add to your calendar and it alerts you 30 minutes before.</div>
                <div class="row">
                  @if (c.screen_at) { <button class="btn sm" (click)="addToCalendar('Phone screen')"><app-icon name="calendar" />Phone screen to calendar</button> }
                  @if (c.interview_at) { <button class="btn sm" (click)="addToCalendar('Interview')"><app-icon name="calendar" />Interview to calendar</button> }
                  @if (c.phone && (c.screen_at || c.interview_at)) { <a class="btn sm" [href]="wa(c.phone, reminderText())" target="_blank" rel="noopener noreferrer"><app-icon name="chat" />Remind candidate on WhatsApp</a> }
                </div>
              </div>
            }
            <label class="field"><span>Interviewer</span><input class="input" [value]="c.interviewer || ''" placeholder="e.g. Khun Arisa (Sales Manager)" (change)="save({ interviewer: $any($event.target).value })"></label>
            <div class="field"><span>Score (1–10)</span>
              <div class="score">@for (n of ten; track n) { <button [class.on]="c.score === n" [attr.aria-pressed]="c.score === n" (click)="save({ score: c.score === n ? null : n }, 'Score saved')">{{ n }}</button> }</div></div>
          </section>

          <section class="card card-pad stack">
            <div class="row"><h3>Notes</h3><span class="spacer"></span><span class="faint" style="font-size:var(--fs-small)">Encrypted. No ID numbers or health information.</span></div>
            <textarea class="input" placeholder="Phone screen notes, salary discussion, impressions…" [(ngModel)]="notes"></textarea>
            <div><button class="btn sm" (click)="save({ notes: notes }, 'Notes saved')">Save notes</button></div>
          </section>

          @if (isStaff()) {
            <section class="card card-pad stack"><h3>Send a message</h3>
              <div class="row">@for (t of templates(); track t.key) { <button class="btn sm" (click)="openTemplate(t)">{{ t.name }}</button> }</div>
            </section>
          }

          <section class="card card-pad"><h3 style="margin-bottom:12px">History</h3>
            <ul class="timeline">@for (h of c.history; track $index) {
              <li><div><b>{{ h.from_stage ? h.from_stage + ' → ' + h.to_stage : 'Applied' }}</b> <span class="faint">{{ dt(h.changed_at) }}{{ h.by_name ? ', ' + h.by_name : '' }}</span></div></li>
            }</ul>
          </section>

          @if (isStaff()) {
            <section class="card card-pad stack"><h3>Privacy (PDPA)</h3>
              <p class="muted" style="font-size:var(--fs-body)">If the candidate asks to see or delete their data, use these buttons. Deleting removes them and their CV permanently.</p>
              <div class="row">
                <button class="btn sm" (click)="api.download('/candidates/' + c.id + '/export', 'candidate-data.json')"><app-icon name="download" />Export their data</button>
                <button class="btn sm danger" (click)="del()"><app-icon name="trash" />Delete candidate &amp; CV</button>
              </div>
            </section>
          }
          }
        </div>
      } @else { <div class="cd-body"><app-skeleton kind="rows" [rows]="5" /></div> }

    </div>
    @if (cv(); as v) {
      <div class="cv-full" role="dialog" aria-modal="true" [attr.aria-label]="'CV of ' + (c()?.full_name || '')">
        <div class="cv-bar">
          <button class="btn ghost icon" aria-label="Close CV" (click)="closeCv()"><app-icon name="x" /></button>
          <div class="cv-title"><b>{{ c()?.full_name }}</b><span class="faint">{{ v.name }}</span></div>
          @if (v.kind === 'pdf' || v.kind === 'docx') {
            <div class="seg cv-zoom" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" (click)="zoomBy(-0.25)" [disabled]="zoom() <= 0.5">−</button>
              <button type="button" (click)="zoom.set(1)" title="Fit to width">{{ zoomPct() }}%</button>
              <button type="button" aria-label="Zoom in" (click)="zoomBy(0.25)" [disabled]="zoom() >= 3">+</button>
            </div>
          }
          <button class="btn sm ghost hide-sm" (click)="api.download('/candidates/' + c()!.id + '/cv', 'cv')"><app-icon name="download" />Download</button>
        </div>
        <div class="cv-scroll" #cvScroll>
          @switch (v.kind) {
            @case ('loading') { <div class="empty">Opening CV…</div> }
            @case ('pdf') { <div class="cv-pages" #pdfHost></div> @if (v.text) { <div class="empty">{{ v.text }}</div> } }
            @case ('docx') { <div class="cv-docx" #docx [style.zoom]="zoom()"></div> }
            @case ('text') { <pre class="cv-text">{{ v.text }}</pre> }
            @default { <div class="empty">This file type (old Word .doc) can't be shown here. Use <b>Download</b> to open it.</div> }
          }
        </div>
      </div>
    }
  </div>`,
})
export class CandidateDrawer {
  api = inject(Api); drawer = inject(Drawer); toasts = inject(Toasts); confirm = inject(Confirm);
  candidateId = input.required<number>();
  c$ = signal<any>(null); c = this.c$.asReadonly();
  templates = signal<any[]>([]); tpl = signal<any>(null); tplBody = ''; notes = '';
  // Confirmations and messages are steps inside this panel, never a dialog on top of it
  step = signal<null | { kind: 'confirm' | 'msg'; title?: string; text?: string; ok?: string; safe?: boolean; resolve?: (v: boolean) => void }>(null);
  askHere(title: string, text: string, ok: string, safe = false) { return new Promise<boolean>((resolve) => this.step.set({ kind: 'confirm', title, text, ok, safe, resolve })); }
  private stepTop = effect(() => { if (this.step()) setTimeout(() => document.querySelector('.drawer-panel')?.scrollTo({ top: 0, behavior: 'smooth' })); });
  answer(v: boolean) { const st = this.step(); this.step.set(null); st?.resolve?.(v); }
  ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  ini = initials; date = fmtDate; dt = fmtDateTime; money = money; wa = waLink; first = firstName;
  isStaff = computed(() => this.api.session()?.user?.role !== 'manager');
  stages = computed(() => this.api.session()?.stages ?? []);
  stepIdx = computed(() => this.stages().indexOf(this.c()?.stage));
  ivValue = computed(() => { const v = this.c()?.interview_at; return v ? (v.length === 10 ? v + 'T09:00' : v) : ''; });

  private sanitizer = inject(DomSanitizer);
  cv = signal<null | { kind: string; name: string; url?: SafeResourceUrl; text?: string }>(null);
  private cvUrl = '';
  docxHost = viewChild<ElementRef<HTMLDivElement>>('docx');
  dtValue(v: string | null) { return v ? (v.length === 10 ? v + 'T09:00' : v.slice(0, 16)) : ''; }

  constructor() {
    effect(() => { const id = this.candidateId(); this.closeCv(); this.step.set(null); this.load(id); });
    if (this.isStaff()) this.api.get('/templates').then((t) => this.templates.set(t));
  }
  @HostListener('document:keydown.escape') esc() { this.drawer.close(); }

  async load(id: number) {
    try { const c = await this.api.get(`/candidates/${id}`); this.c$.set(c); this.notes = c.notes || ''; this.screenNote = c.screen_note || ''; }
    catch (e) { this.toasts.error(e); this.drawer.close(); }
  }
  async save(body: any, msg = 'Saved') {
    try { const c = await this.api.patch(`/candidates/${this.c()!.id}`, body); this.c$.set(c); this.toasts.show(msg); this.api.changed.update((n) => n + 1); return true; }
    catch (e) { this.toasts.error(e); return false; }
  }
  async del() {
    const c = this.c()!;
    if (!(await this.askHere(`Delete ${c.full_name}?`, 'Their details, notes, history and CV will be permanently deleted. This cannot be undone.', 'Delete permanently'))) return;
    try { await this.api.del(`/candidates/${c.id}`); this.toasts.show('Candidate deleted'); this.api.changed.update((n) => n + 1); this.drawer.close(); } catch (e) { this.toasts.error(e); }
  }
  async doErase() {
    await this.api.post(`/candidates/${this.c()!.id}/erase`, { reason: 'Candidate request' });
    this.toasts.show('Personal data erased'); this.api.changed.update((n) => n + 1); this.drawer.close();
  }
  openTemplate(t: any) {
    const c = this.c()!; const s = this.api.session()!;
    const fill = (x: string) => (x || '').replaceAll('{name}', firstName(c.full_name)).replaceAll('{position}', c.job_title).replaceAll('{company}', s.settings.company_name)
      .replaceAll('{sender}', s.user!.name).replaceAll('{interview_date}', c.interview_at ? fmtDateTime(c.interview_at) : '[date & time]');
    this.tpl.set({ ...t, subject: fill(t.subject) }); this.tplBody = fill(t.body);
    this.step.set({ kind: 'msg' });
  }
  async viewCv() {
    if (this.cv()) { this.closeCv(); return; }
    const c = this.c()!;
    this.cv.set({ kind: 'loading', name: c.cv_name || 'CV' });
    try {
      const { blob, name } = await this.api.file(`/candidates/${c.id}/cv?view=1`, c.cv_name || 'cv');
      const ext = (name.split('.').pop() || '').toLowerCase();
      if (ext === 'pdf' || blob.type === 'application/pdf') {
        const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).toString();
        this.pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
        this.cv.set({ kind: 'pdf', name });
        setTimeout(() => this.renderPdf());
      } else if (ext === 'docx') {
        this.cv.set({ kind: 'docx', name });
        const { renderAsync } = await import('docx-preview');
        setTimeout(async () => { const el = this.docxHost()?.nativeElement; if (el) await renderAsync(blob, el, undefined, { inWrapper: true, ignoreLastRenderedPageBreak: true, experimental: false }); });
      } else if (ext === 'txt' || blob.type.startsWith('text/')) this.cv.set({ kind: 'text', name, text: await blob.text() });
      else this.cv.set({ kind: 'other', name });
    } catch (e) { this.cv.set(null); this.toasts.error(e); }
  }
  closeCv() { if (this.cvUrl) { URL.revokeObjectURL(this.cvUrl); this.cvUrl = ''; } this.pdfDoc?.destroy?.(); this.pdfDoc = null; this.zoom.set(1); this.cv.set(null); }
  // Full-screen CV: PDF pages are drawn here (works the same on phones, where browsers often can't show a PDF inside a page)
  private pdfDoc: any = null; private renderRun = 0;
  pdfHost = viewChild<ElementRef<HTMLDivElement>>('pdfHost');
  zoom = signal(1); zoomPct = computed(() => Math.round(this.zoom() * 100));
  zoomBy(d: number) { this.zoom.set(Math.min(3, Math.max(0.5, +(this.zoom() + d).toFixed(2)))); if (this.cv()?.kind === 'pdf') this.renderPdf(); }
  @HostListener('document:keydown.escape') onEsc() { if (document.querySelector('dialog[open]')) return; if (this.cv()) this.closeCv(); else if (this.step()) this.answer(false); else this.drawer.close(); }
  async renderPdf() {
    const host = this.pdfHost()?.nativeElement; const doc = this.pdfDoc; if (!host || !doc) return;
    const run = ++this.renderRun;
    const width = Math.min(host.parentElement!.clientWidth - 24, 1000) * this.zoom();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    host.replaceChildren();
    const pages = Math.min(doc.numPages, 30);
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n); if (run !== this.renderRun) return;
      const vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px';
      canvas.setAttribute('aria-label', `Page ${n} of ${doc.numPages}`);
      host.append(canvas);
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
    }
    if (doc.numPages > pages && run === this.renderRun) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = `Showing the first ${pages} of ${doc.numPages} pages. Download to see the rest.`; host.append(p); }
  }
  screenNote = '';
  screenPh = 'Short result, e.g. good English, salary 25,000 OK, can start in 2 weeks';
  ivInput = viewChild<ElementRef<HTMLInputElement>>('ivInput');
  async screenDecide(outcome: 'continue' | 'stop') {
    const go = outcome === 'continue';
    const ok = await this.save({ screen_outcome: outcome, screen_note: this.screenNote.trim() || null, stage: go ? 'Interview scheduled' : 'Rejected' },
      go ? 'Moved to Interview scheduled. Now pick the interview date.' : 'Moved to Rejected');
    if (go && ok !== false) setTimeout(() => { const el = this.ivInput()?.nativeElement; el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus(); }, 150);
  }
  async setScreen(v: string) {
    const c = this.c()!; const body: any = { screen_at: v || null };
    if (v && ['New', 'Contacted'].includes(c.stage)) body.stage = 'Phone screening';
    await this.save(body, v ? 'Phone screen booked' : 'Phone screen removed');
  }
  addToCalendar(kind: 'Phone screen' | 'Interview') {
    const c = this.c()!; const at = kind === 'Interview' ? c.interview_at : c.screen_at;
    const lines = [`${c.full_name}, ${c.job_title}`, c.phone && `Phone: ${c.phone}`, kind === 'Interview' && c.interviewer && `Interviewer: ${c.interviewer}`].filter(Boolean).join('\n');
    downloadIcs([icsEvent({ title: `${kind}: ${c.full_name}`, start: at, minutes: kind === 'Interview' ? 60 : 20, description: lines, remindBefore: 30 })], `${kind.replace(' ', '-')}-${c.full_name.replace(/\s+/g, '_')}.ics`);
  }
  reminderText() {
    const c = this.c()!; const s = this.api.session()!;
    const items = [c.screen_at && `our phone call on ${fmtDateTime(c.screen_at)}`, c.interview_at && `your interview on ${fmtDateTime(c.interview_at)}`].filter(Boolean).join(' and ');
    return `Hi ${firstName(c.full_name)}, this is a reminder of ${items} for the ${c.job_title} position at ${s.settings.company_name}. Please reply if the time no longer works for you. Thank you!`;
  }
  async keepForLater() {
    const c = this.c()!;
    if (!(await this.askHere(`Keep ${c.full_name} for later jobs?`, `They leave “${c.job_title}” and their CV is kept in the Talent pool, where you can mark which jobs they fit and move them into a job later.`, 'Move to Talent pool', true))) return;
    try { const r = await this.api.post(`/candidates/${c.id}/pool`, {}); this.c$.set(r); this.toasts.show('Moved to the Talent pool'); this.api.changed.update((n) => n + 1); } catch (e) { this.toasts.error(e); }
  }
  mailto() { return `mailto:${this.c()?.email}?subject=${encodeURIComponent(this.tpl()?.subject || '')}&body=${encodeURIComponent(this.tplBody)}`; }
}
