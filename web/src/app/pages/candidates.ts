import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Api } from '../core/api';
import { Confirm } from '../core/confirm';
import { Toasts as T2 } from '../core/toast';
import { Icon } from '../core/icon';
import { Drawer } from '../core/drawer';
import { ago, fmtShort, localDate } from '../core/util';
import { Empty, Person, StageSelect, WaButton } from './common';
import { UploadCvs } from './upload';

@Component({
  selector: 'app-candidates',
  imports: [Icon, Person, StageSelect, WaButton, Empty, UploadCvs],
  template: `
  <div class="page-head"><div class="grow"><h1>Candidates</h1></div>
    <span class="faint">{{ list().length }} candidate{{ list().length === 1 ? '' : 's' }}</span>
    @if (api.session()?.user?.role !== 'manager') { <app-upload-cvs [presetJob]="f().job" /> }</div>
  <div class="row" style="margin-bottom:14px">
    <label class="search"><app-icon name="search" /><span class="sr-only">Search</span>
      <input class="input" type="search" placeholder="Search by name" [value]="f().q" (input)="onSearch($any($event.target).value)"></label>
    <select class="input" style="width:auto" aria-label="Job" (change)="set('job', $any($event.target).value)">
      <option value="">All jobs</option>@for (j of jobs(); track j.id) { <option [value]="j.id" [selected]="f().job == j.id">{{ j.title }}</option> }</select>
    <select class="input" style="width:auto" aria-label="Step" (change)="set('stage', $any($event.target).value)">
      <option value="active" [selected]="f().stage === 'active'">Active</option><option value="" [selected]="f().stage === ''">All steps</option>
      @for (st of stages(); track st) { <option [value]="st" [selected]="f().stage === st">{{ st }}</option> }</select>
    <select class="input" style="width:auto" aria-label="Source" (change)="set('source', $any($event.target).value)">
      <option value="">All sources</option>@for (x of api.session()?.sources; track x) { <option [value]="x" [selected]="f().source === x">{{ x }}</option> }</select>
  </div>
  <section class="card">
    @if (list().length) {
      <div class="table-wrap"><table class="table responsive cand-table">
        <thead><tr><th>Candidate</th><th>Step</th><th>Follow-up</th><th class="hide-sm">Source</th><th class="hide-sm">Experience</th><th class="hide-sm">Applied</th><th class="num"></th></tr></thead>
        <tbody>
          @for (c of list(); track c.id) {
            @let overdue = c.next_follow_up && c.next_follow_up < today && !['Hired','Rejected','Withdrawn','New'].includes(c.stage);
            <tr class="row-link" tabindex="0" [class.is-new]="c.stage === 'New'" [class.is-overdue]="overdue" (click)="rowOpen($event, c.id)" (keydown.enter)="rowOpen($event, c.id)">
              <td data-span><app-person [c]="c" [sub]="c.job_title + (c.phone ? ', ' + c.phone : '')" /></td>
              <td><app-stage-select [c]="c" />
                @if (c.screen_outcome || c.screen_note) {
                  <button type="button" class="screen-line" [class.stop]="c.screen_outcome === 'stop'" [title]="c.screen_note || ''" (click)="drawer.open(c.id)">
                    <app-icon [name]="c.screen_outcome === 'stop' ? 'x' : 'check'" />{{ c.screen_note || (c.screen_outcome === 'stop' ? 'Not continued' : 'Continued') }}</button>
                } @else if (c.stage === 'Phone screening') {
                  <button type="button" class="btn sm screen-add" (click)="drawer.open(c.id)"><app-icon name="edit" />Add result</button>
                }
              </td>
              <td>
                @if (overdue) { <span class="chip red">Overdue, {{ short(c.next_follow_up) }}</span> }
                @else if (c.next_follow_up === today) { <span class="chip amber">Today</span> }
                @else if (c.next_follow_up) { {{ short(c.next_follow_up) }} }
                @else if (c.stage === 'New') { <span class="faint">Not contacted</span> } @else { <span class="faint">—</span> }
              </td>
              <td class="hide-sm">{{ c.source }}</td>
              <td class="hide-sm muted">{{ c.experience }}</td>
              <td class="hide-sm muted">{{ ago(c.applied_at) }}</td>
              <td class="num"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><app-wa [c]="c" />
                @if (c.has_cv) { <button class="btn sm icon" title="Download CV" aria-label="Download CV" (click)="api.download('/candidates/' + c.id + '/cv', 'cv')"><app-icon name="file" /></button> }@if (api.session()?.user?.role !== 'manager') { <button class="btn sm icon danger" title="Delete candidate and CV" [attr.aria-label]="'Delete ' + c.full_name" (click)="del(c)"><app-icon name="trash" /></button> }</div></td>
            </tr>
          }
        </tbody>
      </table></div>
    } @else { <app-empty text="No candidates match these filters." /> }
  </section>`,
})
export class CandidatesPage {
  private cf = inject(Confirm); private t2 = inject(T2);
  async del(c: any) {
    if (!(await this.cf.ask(`Delete ${c.full_name}?`, 'Their details, notes, history and CV will be permanently deleted. This cannot be undone.', 'Delete permanently'))) return;
    try { await this.api.del(`/candidates/${c.id}`); this.t2.show('Candidate deleted'); this.api.changed.update((n) => n + 1); } catch (e) { this.t2.error(e); }
  }
  api = inject(Api); private route = inject(ActivatedRoute); private router = inject(Router); drawer = inject(Drawer);
  rowOpen(e: Event, id: number) { if ((e.target as HTMLElement).closest('button, a, select, input, textarea, label, .person, app-stage-select')) return; this.drawer.open(id); }
  today = localDate(); short = fmtShort; ago = ago;
  jobs = signal<any[]>([]); list = signal<any[]>([]);
  f = signal({ q: '', job: '', stage: 'active', source: '' });
  stages = computed(() => [...(this.api.session()?.stages ?? []), ...(this.api.session()?.exitStages ?? [])]);
  private timer: any;

  constructor() {
    const p = this.route.snapshot.queryParamMap;
    this.f.set({ q: p.get('q') ?? '', job: p.get('job') ?? '', stage: p.get('stage') ?? 'active', source: p.get('source') ?? '' });
    if (p.get('id')) this.drawer.open(+p.get('id')!);
    this.api.get('/jobs').then((j) => this.jobs.set(j));
    effect(() => { this.api.changed(); this.load(this.f()); });
  }
  async load(f: any) {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '') as any).toString();
    this.list.set(await this.api.get('/candidates?' + qs));
  }
  set(k: string, v: string) {
    this.f.update((f) => ({ ...f, [k]: v }));
    this.router.navigate([], { queryParams: { ...this.f(), q: this.f().q || null }, replaceUrl: true });
  }
  onSearch(v: string) { clearTimeout(this.timer); this.timer = setTimeout(() => this.set('q', v), 250); }
}
