import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';
import { Icon } from '../core/icon';

interface Row { file: File; full_name: string; email: string; phone: string; experience: string; tags: string }

/** HR uploads one or many existing CVs, into the talent pool or straight into a job. */
@Component({
  selector: 'app-upload-cvs',
  imports: [FormsModule, Icon],
  template: `
  <button class="btn primary" (click)="open()"><app-icon name="upload" />Upload CVs</button>
  <dialog #dlg style="width:min(860px,calc(100vw - 24px))">
    <div class="dlg-head"><h2>Upload CVs</h2><span class="spacer"></span><button class="btn ghost sm icon" aria-label="Close" (click)="dlg.close()"><app-icon name="x" /></button></div>
    <div class="dlg-body">
      <label class="drop" style="position:relative">
        <app-icon name="upload" /><b>{{ rows().length ? 'Add more CVs' : 'Choose CV files (you can pick many at once)' }}</b>
        <span class="faint" style="font-size:.8rem">PDF or Word · max 10 MB each</span>
        <input type="file" multiple accept=".pdf,.doc,.docx" (change)="add($any($event.target).files); $any($event.target).value = ''">
      </label>

      @if (rows().length) {
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Full name *</th><th>Phone</th><th>Email</th><th>Experience</th><th>Skills / notes</th><th></th></tr></thead>
          <tbody>@for (r of rows(); track $index; let i = $index) {
            <tr>
              <td><input class="input sm" [(ngModel)]="r.full_name" [name]="'n' + i" required><div class="faint" style="font-size:.72rem;margin-top:3px">{{ r.file.name }}</div></td>
              <td><input class="input sm" [(ngModel)]="r.phone" [name]="'p' + i" placeholder="optional"></td>
              <td><input class="input sm" [(ngModel)]="r.email" [name]="'e' + i" placeholder="optional"></td>
              <td><select class="input sm" [(ngModel)]="r.experience" [name]="'x' + i"><option value="">—</option>@for (x of exp; track x) { <option [value]="x">{{ x }}</option> }</select></td>
              <td><input class="input sm" [(ngModel)]="r.tags" [name]="'t' + i" placeholder="e.g. sales, Excel, English"></td>
              <td><button class="btn sm ghost icon" aria-label="Remove" (click)="remove(i)"><app-icon name="x" /></button></td>
            </tr>
          }</tbody>
        </table></div>

        <div class="grid-2">
          <label class="field"><span>Put them in</span>
            <select class="input" [(ngModel)]="jobId" name="job"><option value="">Talent pool (no job yet)</option>
              @for (j of jobs(); track j.id) { <option [value]="j.id">Job: {{ j.title }}</option> }</select></label>
          <label class="field"><span>Where did these CVs come from?</span>
            <select class="input" [(ngModel)]="source" name="source">@for (s of sources; track s) { <option [value]="s">{{ s }}</option> }</select></label>
        </div>
        <label class="consent"><input type="checkbox" [(ngModel)]="confirmed" name="ok">
          <span>These people sent us their CV themselves (by email, WhatsApp, in person or through a job site) to be considered for jobs. <b>Don't upload CVs collected any other way.</b> They will be deleted automatically after the retention period unless hired.</span></label>
        @if (error()) { <div class="chip red" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</div> }
      }
    </div>
    <div class="dlg-foot"><button class="btn" (click)="dlg.close()">Cancel</button>
      <button class="btn primary" [disabled]="busy() || !rows().length || !confirmed" (click)="save()">{{ busy() ? 'Uploading…' : 'Save ' + rows().length + ' CV' + (rows().length === 1 ? '' : 's') }}</button></div>
  </dialog>`,
})
export class UploadCvs {
  private api = inject(Api); private toasts = inject(Toasts);
  presetJob = input<string>('');
  done = output<void>();
  dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  rows = signal<Row[]>([]); jobs = signal<any[]>([]); busy = signal(false); error = signal('');
  jobId = ''; source = 'Old CV'; confirmed = false;
  exp = ['Less than 1 year', '1–3 years', '3–5 years', '5–10 years', '10+ years'];
  sources = ['Old CV', 'Email', 'WhatsApp', 'Walk-in', 'Referral', 'JobsDB', 'LinkedIn', 'Facebook', 'Other'];

  async open() {
    this.rows.set([]); this.error.set(''); this.confirmed = false; this.jobId = this.presetJob(); this.source = 'Old CV';
    this.jobs.set((await this.api.get('/jobs')).filter((j: any) => j.status === 'open'));
    this.dlg().nativeElement.showModal();
  }
  add(list: FileList) {
    const guess = (n: string) => n.replace(/\.(pdf|docx?)$/i, '').replace(/[_\-.]+/g, ' ').replace(/\b(cv|resume|curriculum vitae)\b/gi, '').replace(/\s+/g, ' ').trim()
      .replace(/\b\w/g, (m) => m.toUpperCase());
    this.rows.update((r) => [...r, ...Array.from(list).map((file) => ({ file, full_name: guess(file.name), email: '', phone: '', experience: '', tags: '' }))]);
  }
  remove(i: number) { this.rows.update((r) => r.filter((_, k) => k !== i)); }
  async save() {
    this.error.set('');
    const missing = this.rows().find((r) => r.full_name.trim().length < 2);
    if (missing) { this.error.set(`Please type the candidate's name for ${missing.file.name}.`); return; }
    const fd = new FormData();
    for (const r of this.rows()) fd.append('files', r.file);
    fd.append('meta', JSON.stringify(this.rows().map(({ file, ...m }) => m)));
    fd.append('job_id', this.jobId); fd.append('source', this.source);
    fd.append('consent_basis', `CV sent by the candidate (${this.source}); confirmed by HR on upload`);
    this.busy.set(true);
    try {
      const r = await this.api.post('/candidates/upload', fd);
      if (r.failed?.length) this.error.set('Not saved: ' + r.failed.join(' · '));
      if (r.added) { this.toasts.show(`${r.added} CV${r.added === 1 ? '' : 's'} added${this.jobId ? '' : ' to the talent pool'}`); this.api.changed.update((n) => n + 1); this.done.emit(); }
      if (!r.failed?.length) this.dlg().nativeElement.close();
      else this.rows.update((rows) => rows.filter((row) => r.failed.some((f: string) => f.startsWith(row.full_name))));
    } catch (e) { this.error.set((e as Error).message); }
    this.busy.set(false);
  }
}
