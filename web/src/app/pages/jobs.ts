import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';
import { Confirm } from '../core/confirm';
import { Icon } from '../core/icon';
import { applyLink, fmtDate, money } from '../core/util';
import { Empty } from './common';

@Component({
  selector: 'app-jobs',
  imports: [FormsModule, RouterLink, Icon, Empty],
  template: `
  <div class="page-head"><div class="grow"><h1>Jobs</h1><p>Each open job has its own application link you can send on WhatsApp or email.</p></div>
    @if (isStaff()) { <button class="btn primary" (click)="edit()"><app-icon name="plus" />New job</button> }</div>

  <div class="jobs-tools">
    <label class="search-box"><app-icon name="search" /><input class="input" type="search" placeholder="Search jobs" aria-label="Search jobs" [value]="q()" (input)="q.set($any($event.target).value)"></label>
    <div class="seg" role="group" aria-label="Show">
      @for (o of filters; track o.id) { <button type="button" [attr.aria-pressed]="show() === o.id" (click)="show.set(o.id)">{{ o.label }} <span class="faint">{{ count(o.id) }}</span></button> }
    </div>
  </div>

  @if (list().length) {
    <section class="card jobs-list">
      @for (j of list(); track j.id) {
        <button type="button" class="job-row" [class.sel]="sel()?.id === j.id" [class.dim]="j.status !== 'open'" (click)="open(j)">
          <span class="jr-main"><b>{{ j.title }}</b><span class="faint">{{ j.department || '—' }} · {{ j.status === 'open' ? 'day ' + j.days_open + ' of ' + (j.target_days || 30) : j.status === 'filled' ? 'filled' : 'closed' }}</span></span>
          <span class="jr-count"><b>{{ j.candidates }}</b><span class="faint">cand.</span>@if (j.new_count) { <span class="chip s-new">{{ j.new_count }} new</span> }</span>
          <span [class]="'chip pace-' + j.pace?.key" [title]="j.pace?.why">{{ j.pace?.label }}</span>
          <app-icon name="arrow" class="jr-go" />
        </button>
      }
    </section>
    <p class="faint pace-help">Pace compares how long a job has been open with its target time to fill, and how far its best candidate has got.
      <b class="pace-dot ok"></b>On time <b class="pace-dot slow"></b>Slow <b class="pace-dot risk"></b>Can't fill on time. Point at a label to see why.</p>
  } @else if (jobs().length) { <div class="card"><app-empty text="No jobs match. Try another search or filter." icon="brief" /></div> }
  @else { <div class="card"><app-empty text="No jobs yet. Open your first job to get an application link." icon="brief" /></div> }

  @if (sel(); as j) {
    <div class="drawer">
      <div class="drawer-backdrop" (click)="sel.set(null)"></div>
      <div class="drawer-panel" role="dialog" aria-modal="true" [attr.aria-label]="j.title">
        <div class="cd-head"><div class="top">
          <div style="min-width:0;flex:1"><h2 style="font-size:1.25rem">{{ j.title }}</h2><div class="muted" style="font-size:.88rem">{{ meta(j) }}</div></div>
          <button class="btn ghost icon" aria-label="Close" (click)="sel.set(null)"><app-icon name="x" /></button></div>
          <div class="row" style="margin-top:12px">
            <span [class]="'chip pace-' + j.pace?.key">{{ j.pace?.label }}</span>
            <span class="chip" [class.green]="j.status === 'open'">{{ j.status === 'open' ? 'Open · ' + j.days_open + ' days' : j.status === 'filled' ? 'Filled' : 'Closed' }}</span>
          </div>
        </div>
        <div class="cd-body">
          <section class="card card-pad stack" style="gap:10px"><h3>How it's filling</h3>
            <p class="muted" style="font-size:.88rem">{{ j.pace?.why }}</p>
            @if (j.status === 'open') { <div class="pace-bar"><i [style.width.%]="min(100, j.days_open / (j.target_days || 30) * 100)" [class]="j.pace?.key"></i></div>
              <div class="faint" style="font-size:.78rem">Target: filled within {{ j.target_days || 30 }} days of opening. Change it with Edit.</div> }
          </section>
          <section class="card card-pad stack" style="gap:10px"><h3>Candidates</h3>
            <div class="row" style="font-size:.9rem">
              <a routerLink="/candidates" [queryParams]="{ job: j.id, stage: '' }" (click)="sel.set(null)"><b>{{ j.candidates }}</b> candidates →</a>
              @if (j.new_count) { <span class="chip s-new">{{ j.new_count }} new</span> }
              @if (j.pool_fit) { <a class="chip s-contacted" routerLink="/pool" [queryParams]="{ fit: j.id }" (click)="sel.set(null)" style="text-decoration:none">{{ j.pool_fit }} in pool fit</a> }
            </div>
            <div class="faint" style="font-size:.82rem">Opened {{ date(j.opened_at) }}</div>
          </section>
          @if (j.status === 'open') {
            <section class="card card-pad stack" style="gap:10px"><h3>Application link</h3>
              <div class="link-box"><span>{{ link(j.slug) }}</span>
                <button class="btn sm" (click)="toasts.copy(link(j.slug), 'Link copied')"><app-icon name="copy" />Copy</button>
                <a class="btn sm icon" title="Share on WhatsApp" [href]="share(j)" target="_blank" rel="noopener noreferrer"><app-icon name="chat" /></a></div>
            </section>
          }
          @if (j.skills) { <section class="card card-pad"><h3 style="margin-bottom:8px">Must-have skills</h3><p class="muted" style="font-size:.88rem;white-space:pre-line">{{ j.skills }}</p></section> }
          @if (isStaff()) {
            <div class="row"><button class="btn" (click)="edit(j)"><app-icon name="edit" />Edit</button>
              <button class="btn ghost" (click)="setStatus(j, j.status === 'open' ? 'closed' : 'open')">{{ j.status === 'open' ? 'Close job' : 'Reopen' }}</button>
              <span class="spacer"></span><button class="btn ghost danger" (click)="del(j)"><app-icon name="trash" />Delete</button></div>
          }
        </div>
      </div>
    </div>
  }

  <dialog #dlg>
    <form (ngSubmit)="saveJob()" #form="ngForm">
      <div class="dlg-head"><h2>{{ f.id ? 'Edit job' : 'Open a new job' }}</h2><span class="spacer"></span><button type="button" class="btn ghost sm icon" aria-label="Close" (click)="dlg.close()"><app-icon name="x" /></button></div>
      <div class="dlg-body">
        <label class="field"><span>Job title <em>*</em></span><input class="input" name="title" required placeholder="e.g. Sales Executive" [(ngModel)]="f.title"></label>
        <div class="grid-2">
          <label class="field"><span>Department</span><input class="input" name="department" [(ngModel)]="f.department"></label>
          <label class="field"><span>Hiring manager</span><select class="input" name="hm" [(ngModel)]="f.hiring_manager_id">
            <option [ngValue]="null">— None —</option>
            @for (p of people(); track p.id) { <option [ngValue]="p.id">{{ p.name }}{{ p.role === 'manager' ? '' : ' (' + p.role + ')' }}</option> }</select></label>
        </div>
        <div class="grid-2">
          <label class="field"><span>Salary from (THB/month)</span><input class="input" name="smin" inputmode="numeric" [(ngModel)]="f.salary_min"></label>
          <label class="field"><span>Salary to (THB/month)</span><input class="input" name="smax" inputmode="numeric" [(ngModel)]="f.salary_max"></label>
        </div>
        <label class="field"><span>Target time to fill (days)</span><input class="input" name="target" type="number" min="1" max="365" inputmode="numeric" [(ngModel)]="f.target_days">
          <small class="faint">Used for the On time / Slow / Can't fill on time label. Usually 30.</small></label>
        <label class="field"><span>Must-have skills</span><textarea class="input" name="skills" placeholder="One per line" [(ngModel)]="f.skills"></textarea></label>
      </div>
      <div class="dlg-foot"><button type="button" class="btn" (click)="dlg.close()">Cancel</button><button class="btn primary" [disabled]="!form.valid">{{ f.id ? 'Save' : 'Open job' }}</button></div>
    </form>
  </dialog>`,
})
export class JobsPage {
  api = inject(Api); toasts = inject(Toasts); private route = inject(ActivatedRoute); private confirm = inject(Confirm);
  jobs = signal<any[]>([]); people = signal<any[]>([]);
  q = signal(''); show = signal<'open' | 'closed' | 'all'>('open'); sel = signal<any>(null);
  filters = [{ id: 'open' as const, label: 'Open' }, { id: 'closed' as const, label: 'Closed & filled' }, { id: 'all' as const, label: 'All' }];
  min = Math.min;
  private match = (j: any, f: string) => f === 'all' || (f === 'open' ? j.status === 'open' : j.status !== 'open');
  count(f: string) { return this.jobs().filter((j) => this.match(j, f)).length; }
  list = computed(() => { const q = this.q().trim().toLowerCase();
    return this.jobs().filter((j) => this.match(j, this.show()) && (!q || [j.title, j.department, j.manager_name].join(' ').toLowerCase().includes(q))); });
  open(j: any) { this.sel.set(j); }
  @HostListener('document:keydown.escape') esc() { this.sel.set(null); }
  dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  f: any = {};
  date = fmtDate;
  isStaff = computed(() => this.api.session()?.user?.role !== 'manager');

  constructor() {
    this.load();
    if (this.isStaff()) this.api.get('/users/managers').then((p) => this.people.set(p));
    if (this.route.snapshot.queryParamMap.get('new') && this.isStaff()) setTimeout(() => this.edit());
  }
  async load() { const l = await this.api.get('/jobs'); this.jobs.set(l); const s = this.sel(); if (s) this.sel.set(l.find((x: any) => x.id === s.id) ?? null); }
  link(slug: string) { return applyLink(this.api.session(), slug); }
  share(j: any) { return `https://wa.me/?text=${encodeURIComponent(`We're hiring a ${j.title}! Apply here: ${this.link(j.slug)}`)}`; }
  meta(j: any) { return [j.department, j.manager_name && `Manager: ${j.manager_name}`, (j.salary_min || j.salary_max) && `${money(j.salary_min)} – ${money(j.salary_max)}`].filter(Boolean).join(' · '); }
  edit(j: any = {}) { this.f = { id: j.id, title: j.title ?? '', department: j.department ?? '', hiring_manager_id: j.hiring_manager_id ?? null, salary_min: j.salary_min ?? '', salary_max: j.salary_max ?? '', skills: j.skills ?? '', target_days: j.target_days ?? 30 }; this.dlg().nativeElement.showModal(); }
  async saveJob() {
    try {
      const { id, ...body } = this.f;
      if (id) await this.api.patch(`/jobs/${id}`, body); else await this.api.post('/jobs', body);
      this.toasts.show(id ? 'Job saved' : 'Job opened — share the application link'); this.dlg().nativeElement.close(); this.load();
    } catch (e) { this.toasts.error(e); }
  }
  async del(j: any) {
    const text = j.candidates ? `Its ${j.candidates} candidate${j.candidates === 1 ? '' : 's'} will be kept and moved to the Talent pool. The application link will stop working.` : 'The application link will stop working. This cannot be undone.';
    if (!(await this.confirm.ask(`Delete the job “${j.title}”?`, text, 'Delete job'))) return;
    try { const r = await this.api.del(`/jobs/${j.id}`); this.toasts.show(r.moved ? `Job deleted — ${r.moved} moved to the Talent pool` : 'Job deleted'); this.sel.set(null); this.api.changed.update((n) => n + 1); this.load(); } catch (e) { this.toasts.error(e); }
  }
  async setStatus(j: any, status: string) { await this.api.patch(`/jobs/${j.id}`, { status }); this.toasts.show(status === 'open' ? 'Job reopened' : 'Job closed'); this.load(); }
}
