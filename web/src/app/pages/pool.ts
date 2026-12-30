import { Drawer } from '../core/drawer';
import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Api } from '../core/api';
import { Confirm } from '../core/confirm';
import { Toasts as T2 } from '../core/toast';
import { Toasts } from '../core/toast';
import { Icon } from '../core/icon';
import { ago } from '../core/util';
import { Empty, Person, WaButton } from './common';
import { UploadCvs } from './upload';

/** Talent pool: people not tied to a job yet. Mark which jobs they fit, then move them into a job. */
@Component({
  selector: 'app-pool',
  imports: [FormsModule, Icon, Person, WaButton, Empty, UploadCvs],
  template: `
  <div class="page-head">
    <div class="grow"><h1>Talent pool</h1><p>Mark which jobs each person fits, then move them into a job.</p></div>
    <app-upload-cvs (done)="load()" />
  </div>
  <div class="row" style="margin-bottom:14px">
    <label class="search"><app-icon name="search" /><span class="sr-only">Search</span>
      <input class="input" type="search" placeholder="Search name or skills" [value]="q()" (input)="onSearch($any($event.target).value)"></label>
    <select class="input" style="width:auto" aria-label="Fits job" (change)="setFit($any($event.target).value)">
      <option value="">Everyone in the pool</option>
      @for (j of openJobs(); track j.id) { <option [value]="j.id" [selected]="fit() == j.id">Fits: {{ j.title }}</option> }
    </select>
    <span class="faint">{{ list().length }} {{ list().length === 1 ? 'person' : 'people' }}</span>
  </div>

  <section class="card">
    @if (list().length) {
      <div class="table-wrap"><table class="table responsive">
        <thead><tr><th>Candidate</th><th>Fits these jobs</th><th class="hide-sm">Experience</th><th class="hide-sm">Added</th><th class="num"></th></tr></thead>
        <tbody>@for (c of list(); track c.id) {
          <tr class="row-link" tabindex="0" (click)="rowOpen($event, c.id)" (keydown.enter)="rowOpen($event, c.id)">
            <td data-span><app-person [c]="c" [sub]="(c.tags || c.source) + (c.phone ? ', ' + c.phone : '')" /></td>
            <td>
              <div class="row" style="gap:6px">
                @for (f of c.fits; track f.job_id) { <span class="chip">{{ f.title }}</span> }
                <button class="btn sm ghost" (click)="editFits(c)">@if (!c.fits.length) { <app-icon name="plus" /> }{{ c.fits.length ? 'Edit fits' : 'Mark fit' }}</button>
              </div>
            </td>
            <td class="hide-sm muted">{{ c.experience || '—' }}</td>
            <td class="hide-sm muted">{{ ago(c.applied_at) }}</td>
            <td class="num"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">
              <app-wa [c]="c" />
              @if (c.has_cv) { <button class="btn sm icon" title="Download CV" aria-label="Download CV" (click)="api.download('/candidates/' + c.id + '/cv', 'cv')"><app-icon name="file" /></button> }
              <button class="btn sm" (click)="startMove(c)"><app-icon name="arrow" />Move to job</button>
              @if (api.session()?.user?.role !== 'manager') { <button class="btn sm icon danger" title="Delete candidate and CV" [attr.aria-label]="'Delete ' + c.full_name" (click)="del(c)"><app-icon name="trash" /></button> }
            </div></td>
          </tr>
        }</tbody>
      </table></div>
    } @else { <app-empty [text]="fit() ? 'Nobody in the pool is marked as fitting this job yet.' : 'The pool is empty. Upload old CVs to keep them for future jobs.'" icon="layers" /> }
  </section>

  <dialog #fitsDlg>
    @if (current(); as c) {
      <div class="dlg-head"><h2>{{ c.full_name }} fits…</h2></div>
      <div class="dlg-body">
        @if (openJobs().length) {
          @for (j of openJobs(); track j.id) {
            <label class="row" style="font-weight:540"><input type="checkbox" style="width:18px;height:18px;accent-color:var(--accent)" [checked]="picked.has(j.id)" (change)="toggle(j.id)">{{ j.title }}</label>
          }
        } @else { <p class="muted">No open jobs yet. Open a job first on the Jobs page.</p> }
      </div>
      <div class="dlg-foot"><button class="btn" (click)="fitsDlg.close()">Cancel</button><button class="btn primary" (click)="saveFits(); fitsDlg.close()">Save fits</button></div>
    }
  </dialog>

  <dialog #moveDlg>
    @if (current(); as c) {
      <div class="dlg-head"><h2>Move {{ c.full_name }} to a job</h2></div>
      <div class="dlg-body">
        <p class="muted" style="font-size:var(--fs-body)">They'll appear in that job's candidates as <b>New</b>, and on your Today list to contact.</p>
        <select class="input" [(ngModel)]="moveJob">
          @for (j of openJobs(); track j.id) { <option [value]="j.id">{{ j.title }}{{ isFit(c, j.id) ? ' (fits)' : '' }}</option> }
        </select>
      </div>
      <div class="dlg-foot"><button class="btn" (click)="moveDlg.close()">Cancel</button><button class="btn primary" [disabled]="!moveJob" (click)="move(); moveDlg.close()">Move to job</button></div>
    }
  </dialog>`,
})
export class PoolPage {
  drawer = inject(Drawer);
  rowOpen(e: Event, id: number) { if ((e.target as HTMLElement).closest('button, a, select, input, textarea, label, .person')) return; this.drawer.open(id); }
  private cf = inject(Confirm); private t2 = inject(T2);
  async del(c: any) {
    if (!(await this.cf.ask(`Delete ${c.full_name}?`, 'Their details, notes, history and CV will be permanently deleted. This cannot be undone.', 'Delete permanently'))) return;
    try { await this.api.del(`/candidates/${c.id}`); this.t2.show('Candidate deleted'); this.api.changed.update((n) => n + 1); } catch (e) { this.t2.error(e); }
  }
  api = inject(Api); private toasts = inject(Toasts); private route = inject(ActivatedRoute); private router = inject(Router);
  list = signal<any[]>([]); jobs = signal<any[]>([]); q = signal(''); fit = signal('');
  current = signal<any>(null); picked = new Set<number>(); moveJob = '';
  fitsDlg = viewChild.required<ElementRef<HTMLDialogElement>>('fitsDlg');
  moveDlg = viewChild.required<ElementRef<HTMLDialogElement>>('moveDlg');
  ago = ago; private timer: any;
  openJobs = () => this.jobs().filter((j) => j.status === 'open');

  constructor() {
    this.fit.set(this.route.snapshot.queryParamMap.get('fit') ?? '');
    effect(() => { this.api.changed(); this.load(); });
  }
  async load() {
    const qs = new URLSearchParams({ pool: '1', ...(this.q() ? { q: this.q() } : {}), ...(this.fit() ? { fit: this.fit() } : {}) });
    const [l, j] = await Promise.all([this.api.get('/candidates?' + qs), this.api.get('/jobs')]);
    this.list.set(l); this.jobs.set(j);
  }
  onSearch(v: string) { clearTimeout(this.timer); this.timer = setTimeout(() => { this.q.set(v); this.load(); }, 250); }
  setFit(v: string) { this.fit.set(v); this.router.navigate([], { queryParams: { fit: v || null }, replaceUrl: true }); this.load(); }
  isFit(c: any, jobId: number) { return c.fits.some((f: any) => f.job_id === jobId); }
  editFits(c: any) { this.current.set(c); this.picked = new Set(c.fits.map((f: any) => f.job_id)); setTimeout(() => this.fitsDlg().nativeElement.showModal()); }
  toggle(id: number) { this.picked.has(id) ? this.picked.delete(id) : this.picked.add(id); }
  async saveFits() {
    try { await this.api.post(`/candidates/${this.current().id}/fits`, { job_ids: [...this.picked] }); this.toasts.show('Saved'); this.load(); }
    catch (e) { this.toasts.error(e); }
  }
  startMove(c: any) {
    this.current.set(c); this.moveJob = String(c.fits[0]?.job_id ?? this.openJobs()[0]?.id ?? '');
    if (!this.openJobs().length) { this.toasts.show('Open a job first on the Jobs page', true); return; }
    setTimeout(() => this.moveDlg().nativeElement.showModal());
  }
  async move() {
    try { await this.api.post(`/candidates/${this.current().id}/move`, { job_id: +this.moveJob }); this.toasts.show(`${this.current().full_name} moved to the job`); this.api.changed.update((n) => n + 1); }
    catch (e) { this.toasts.error(e); }
  }
}
