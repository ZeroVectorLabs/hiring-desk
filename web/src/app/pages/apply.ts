import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Api } from '../core/api';
import { Icon } from '../core/icon';
import { LangSwitch } from '../core/i18n';

/** Public application form. Candidates can only submit; nothing is ever read back. */
@Component({
  selector: 'app-apply',
  imports: [FormsModule, Icon, LangSwitch],
  host: { class: 'apply-page', style: 'display:block;min-height:100dvh' },
  template: `
  <main class="apply-wrap">
    @if (!info()) { <p class="muted">Loading…</p> }
    @else if (!info().jobs.length) { <div class="card apply-done"><h1>No open positions</h1><p class="muted">{{ info().company_name }} is not hiring right now. Thank you for your interest.</p></div> }
    @else if (done()) {
      <div class="card apply-done"><div class="ok"><app-icon name="check" /></div><h1>Application sent!</h1>
        <p class="muted">Thank you, {{ f.full_name.split(' ')[0] }}. {{ info().company_name }} has received your application and will contact you if your profile is a match.</p></div>
    } @else {
      <header class="apply-hero">
        <div class="row"><div class="brand-mark"><svg viewBox="0 0 100 100" aria-hidden="true" width="100%" height="100%"><circle cx="48" cy="31" r="17" fill="#7DFA9E"/><path d="M14 82V74c0-15 12-26 27-26h14c10 0 18 4 23 11L66 86H18a4 4 0 0 1-4-4z" fill="#7DFA9E"/><path d="M51 70l12 12 24-29" fill="none" stroke="#03301D" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/><path d="M51 70l12 12 24-29" fill="none" stroke="#F8F6F0" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg></div><b>{{ info().company_name }}</b><span class="spacer"></span><app-lang /></div>
        <h1>{{ job() ? 'Apply for ' + job().title : 'Join our team' }}</h1>
        <p class="muted">It takes about 2 minutes. Fill in your details and attach your CV — no account needed.</p>
      </header>
      @if (api.demo) { <div class="demo-bar"><app-icon name="alert" /><span><b>Demo form.</b> Please don't enter real personal details. Answers stay in this browser and your file is not uploaded.</span></div> }

      <form class="stack" style="gap:18px" (ngSubmit)="submit()" #form="ngForm">
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" [(ngModel)]="f.website">
        <section class="card apply-card"><h2><span class="n">1</span>The job</h2>
          @if (job()) { <div class="link-box" style="font-family:var(--font);font-size:var(--fs-head);border-style:solid"><b>{{ job().title }}</b>@if (job().department) { <span class="faint">, {{ job().department }}</span> }</div> }
          @else { <label class="field"><span>Position you are applying for <em>*</em></span><select class="input" name="job" required [(ngModel)]="f.job">
            <option value="">Choose a position</option>@for (j of info().jobs; track j.id) { <option [value]="j.slug">{{ j.title }}</option> }</select></label> }
        </section>

        <section class="card apply-card"><h2><span class="n">2</span>About you</h2>
          <label class="field"><span>Full name <em>*</em></span><input class="input" name="full_name" autocomplete="name" required maxlength="120" [(ngModel)]="f.full_name"></label>
          <div class="grid-2">
            <label class="field"><span>Phone / WhatsApp <em>*</em></span><input class="input" name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="08x-xxx-xxxx" [(ngModel)]="f.phone"></label>
            <label class="field"><span>Email <em>*</em></span><input class="input" name="email" type="email" autocomplete="email" required email [(ngModel)]="f.email"></label>
          </div>
          <div class="field"><span>Years of experience <em>*</em></span>
            <div class="pills" role="radiogroup">@for (o of info().experience; track o) { <label><input type="radio" name="experience" [value]="o" required [(ngModel)]="f.experience"><span>{{ o }}</span></label> }</div></div>
          <div class="grid-2">
            <label class="field"><span>Expected salary (฿ per month) <span class="faint">(optional)</span></span><input class="input" name="expected_salary" inputmode="numeric" placeholder="e.g. 25,000" [(ngModel)]="f.expected_salary"></label>
            <label class="field"><span>Earliest start date <span class="faint">(optional)</span></span><input class="input" name="earliest_start" type="date" [(ngModel)]="f.earliest_start"></label>
          </div>
          <div class="field"><span>How did you hear about this job? <em>*</em></span>
            <div class="pills" role="radiogroup">@for (o of info().sources; track o) { <label><input type="radio" name="source" [value]="o" required [(ngModel)]="f.source"><span>{{ o }}</span></label> }</div></div>
        </section>

        <section class="card apply-card"><h2><span class="n">3</span>Your CV</h2>
          <label class="drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="onDrop($event)">
            <app-icon name="file" /><b>{{ file() ? file()!.name + ' (' + (file()!.size / 1048576).toFixed(1) + ' MB)' : 'Tap to upload your CV' }}</b>
            <span class="faint" style="font-size:var(--fs-small)">PDF or Word, up to {{ info().max_upload_mb }} MB</span>
            <input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" (change)="file.set($any($event.target).files[0] ?? null)">
          </label>
          <p class="faint" style="font-size:var(--fs-small)">Please do not include your ID card number, photo of your ID, or health information in your CV.</p>
        </section>

        <label class="consent"><input type="checkbox" name="consent" required [(ngModel)]="f.consent"><span>{{ info().consent_text }}</span></label>
        @if (error()) { <div class="chip red" role="alert" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</div> }
        <button class="btn primary" style="height:48px;font-size:var(--fs-head)" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send application' }}</button>
        <p class="faint" style="font-size:var(--fs-small);text-align:center;display:flex;gap:6px;justify-content:center;align-items:center"><app-icon name="shield" />Your details are sent securely and only the hiring team can see them.</p>
      </form>
    }
  </main>`,
})
export class ApplyPage {
  api = inject(Api); private http = inject(HttpClient);
  slug = input<string>();   // from the route /apply/:slug
  info = signal<any>(null); file = signal<File | null>(null); error = signal(''); busy = signal(false); done = signal(false); over = signal(false);
  f: any = { job: '', full_name: '', phone: '', email: '', experience: '', expected_salary: '', earliest_start: '', source: '', consent: false, website: '' };
  job = computed(() => this.info()?.jobs.find((j: any) => j.slug === this.slug()));

  constructor() {
    firstValueFrom(this.http.get<any>('/api/public/info')).then((i) => { this.info.set(i); document.title = `Apply to ${i.company_name}`; });
  }
  onDrop(e: DragEvent) { e.preventDefault(); this.over.set(false); const f = e.dataTransfer?.files[0]; if (f) this.file.set(f); }
  async submit() {
    this.error.set('');
    if (!this.file()) { this.error.set('Please attach your CV (PDF or Word).'); return; }
    if (!this.f.consent) { this.error.set('Please tick the consent box to apply.'); return; }
    const fd = new FormData();
    for (const [k, v] of Object.entries(this.f)) if (k !== 'consent') fd.append(k, String(v ?? ''));
    if (this.job()) fd.set('job', this.job().slug);
    fd.append('consent', 'yes'); fd.append('consent_version', this.info().consent_version); fd.append('cv', this.file()!);
    this.busy.set(true);
    try { await firstValueFrom(this.http.post('/api/public/apply', fd)); this.done.set(true); scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (e: any) { this.error.set(e.error?.error || 'Could not send. Please try again.'); }
    this.busy.set(false);
  }
}
