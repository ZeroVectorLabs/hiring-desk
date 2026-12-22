import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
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

  @if (jobs().length) {
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px">
      @for (j of jobs(); track j.id) {
        <section class="card card-pad stack" style="gap:12px" [style.opacity]="j.status === 'open' ? 1 : .75">
          <div class="row" style="align-items:start">
            <div style="flex:1;min-width:0"><h2>{{ j.title }}</h2><div class="muted" style="font-size:.85rem">{{ meta(j) }}</div></div>
            <span class="chip" [class.green]="j.status === 'open'" [class.s-hired]="j.status === 'filled'">{{ j.status === 'open' ? 'Open · ' + j.days_open + ' days' : j.status === 'filled' ? 'Filled' : 'Closed' }}</span>
          </div>
          <div class="row" style="font-size:.86rem">
            <a routerLink="/candidates" [queryParams]="{ job: j.id, stage: '' }"><b>{{ j.candidates }}</b> candidates</a>
            @if (j.new_count) { <span class="chip s-new">{{ j.new_count }} new</span> }
            @if (j.pool_fit) { <a class="chip s-contacted" routerLink="/pool" [queryParams]="{ fit: j.id }" style="text-decoration:none">{{ j.pool_fit }} in pool fit</a> }
            <span class="faint">Opened {{ date(j.opened_at) }}</span>
          </div>
          @if (j.skills) { <p class="muted" style="font-size:.85rem;white-space:pre-line">{{ j.skills }}</p> }
          @if (j.status === 'open') {
            <div class="link-box"><span>{{ link(j.slug) }}</span>
              <button class="btn sm" (click)="toasts.copy(link(j.slug), 'Link copied')"><app-icon name="copy" />Copy</button>
              <a class="btn sm icon" title="Share on WhatsApp" [href]="share(j)" target="_blank" rel="noopener noreferrer"><app-icon name="chat" /></a></div>
          }
          @if (isStaff()) {
            <div class="row"><button class="btn sm" (click)="edit(j)">Edit</button>
              <button class="btn sm ghost" (click)="setStatus(j, j.status === 'open' ? 'closed' : 'open')">{{ j.status === 'open' ? 'Close job' : 'Reopen' }}</button>
              <span class="spacer"></span><button class="btn sm ghost danger" (click)="del(j)"><app-icon name="trash" />Delete</button></div>
          }
        </section>
      }
    </div>
  } @else { <div class="card"><app-empty text="No jobs yet. Open your first job to get an application link." icon="brief" /></div> }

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
        <label class="field"><span>Must-have skills</span><textarea class="input" name="skills" placeholder="One per line" [(ngModel)]="f.skills"></textarea></label>
      </div>
      <div class="dlg-foot"><button type="button" class="btn" (click)="dlg.close()">Cancel</button><button class="btn primary" [disabled]="!form.valid">{{ f.id ? 'Save' : 'Open job' }}</button></div>
    </form>
  </dialog>`,
})
export class JobsPage {
  api = inject(Api); toasts = inject(Toasts); private route = inject(ActivatedRoute); private confirm = inject(Confirm);
  jobs = signal<any[]>([]); people = signal<any[]>([]);
  dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  f: any = {};
  date = fmtDate;
  isStaff = computed(() => this.api.session()?.user?.role !== 'manager');

  constructor() {
    this.load();
    if (this.isStaff()) this.api.get('/users/managers').then((p) => this.people.set(p));
    if (this.route.snapshot.queryParamMap.get('new') && this.isStaff()) setTimeout(() => this.edit());
  }
  async load() { this.jobs.set(await this.api.get('/jobs')); }
  link(slug: string) { return applyLink(this.api.session(), slug); }
  share(j: any) { return `https://wa.me/?text=${encodeURIComponent(`We're hiring a ${j.title}! Apply here: ${this.link(j.slug)}`)}`; }
  meta(j: any) { return [j.department, j.manager_name && `Manager: ${j.manager_name}`, (j.salary_min || j.salary_max) && `${money(j.salary_min)} – ${money(j.salary_max)}`].filter(Boolean).join(' · '); }
  edit(j: any = {}) { this.f = { id: j.id, title: j.title ?? '', department: j.department ?? '', hiring_manager_id: j.hiring_manager_id ?? null, salary_min: j.salary_min ?? '', salary_max: j.salary_max ?? '', skills: j.skills ?? '' }; this.dlg().nativeElement.showModal(); }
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
    try { const r = await this.api.del(`/jobs/${j.id}`); this.toasts.show(r.moved ? `Job deleted — ${r.moved} moved to the Talent pool` : 'Job deleted'); this.api.changed.update((n) => n + 1); this.load(); } catch (e) { this.toasts.error(e); }
  }
  async setStatus(j: any, status: string) { await this.api.patch(`/jobs/${j.id}`, { status }); this.toasts.show(status === 'open' ? 'Job reopened' : 'Job closed'); this.load(); }
}
