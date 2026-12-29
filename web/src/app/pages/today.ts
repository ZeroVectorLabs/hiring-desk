import { currentLocale } from '../core/i18n';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';
import { Icon } from '../core/icon';
import { ago, applyLink, fmtDateTime, fmtShort, plusDays, stageClass, icsEvent, downloadIcs } from '../core/util';
import { Drawer } from '../core/drawer';
import { Empty, Person, StageSelect, WaButton } from './common';

@Component({
  selector: 'app-today',
  imports: [RouterLink, Icon, Person, StageSelect, WaButton, Empty],
  template: `
  @if (t(); as t) {
  <div class="page-head">
    <div class="grow">
      <div class="hello"><app-icon name="spark" />{{ dateLabel }}</div>
      <h1>{{ greet }}, {{ firstName() }}</h1>
      <p>{{ total() ? 'You have ' + total() + ' candidate' + (total() === 1 ? '' : 's') + ' waiting on you today.' : 'You’re all caught up. Nice work.' }}</p>
    </div>
    @if (isStaff()) {
      <div class="row"><a class="btn" routerLink="/reports"><app-icon name="chart" />Reports</a>
        <a class="btn primary" routerLink="/jobs" [queryParams]="{ new: 1 }"><app-icon name="plus" />New job</a></div>
    }
  </div>

  @if (s()?.pendingUsers) {
    <a class="callout info" routerLink="/settings" style="margin-bottom:16px;color:var(--text);text-decoration:none"><app-icon name="users" />
      <div><b>{{ s()?.pendingUsers }} account request{{ s()?.pendingUsers === 1 ? '' : 's' }} waiting for approval. </b>Review in Settings →</div></a>
  }

  <div class="bento">
    <div class="card stat red"><div class="ico"><app-icon name="alert" /></div><div class="label">Overdue</div><div class="value">{{ t.overdue.length }}</div><div class="sub">Follow-up date has passed</div></div>
    <div class="card stat amber"><div class="ico"><app-icon name="clock" /></div><div class="label">Reply today</div><div class="value">{{ t.dueToday.length }}</div><div class="sub">Follow-ups due {{ short(t.date) }}</div></div>
    <div class="card stat sky"><div class="ico"><app-icon name="inbox" /></div><div class="label">New applicants</div><div class="value">{{ t.fresh.length }}</div><div class="sub">Not contacted yet</div></div>
    <div class="card stat violet"><div class="ico"><app-icon name="cal" /></div><div class="label">Calls &amp; interviews</div><div class="value">{{ t.upcoming.length }}</div><div class="sub">In the next 7 days</div></div>
  </div>

  <div class="today-grid">
    <section class="card">
      <div class="card-head"><h2>Your to-do</h2><span class="hint">Change a step with one click</span></div>
      @if (total()) {
        @for (g of groups(); track g.title) {
          @if (g.list.length) {
            <div class="task-group"><span [class]="'chip dot ' + g.color">{{ g.list.length }}</span>{{ g.title }}</div>
            <ul class="task-list">
              @for (c of g.list; track c.id) {
                <li class="task">
                  <app-person [c]="c" [sub]="g.kind === 'new' ? c.job_title + ' · applied ' + ago(c.applied_at) : c.job_title + ' · ' + c.stage" />
                  <div class="actions">
                    @if (g.kind === 'new') { <span class="chip s-new hide-sm">{{ c.source }}</span> }
                    @if (g.kind === 'overdue') { <span class="chip red hide-sm">Due {{ short(c.next_follow_up) }}</span> }
                    @if (g.kind === 'screen') { <button class="btn sm" (click)="drawer.open(c.id)"><app-icon name="phone" />Book call</button> }
                    @if (g.kind === 'result') { <button class="btn sm primary" (click)="drawer.open(c.id)"><app-icon name="check" />Add result</button> }
                    <app-wa [c]="c" />
                    @if (g.kind !== 'new') { <button class="btn sm hide-sm" title="Remind me in 2 days" (click)="snooze(c)"><app-icon name="clock" />+2d</button> }
                    <app-stage-select [c]="c" />
                  </div>
                </li>
              }
            </ul>
          }
        }
      } @else { <app-empty text="Nothing waiting. New applications will appear here automatically." icon="check" /> }
      <div style="height:8px"></div>
    </section>

    <div class="stack">
      <section class="card">
        <div class="card-head"><h2><app-icon name="link" />Application link</h2><span class="hint">Send on WhatsApp or email</span></div>
        <div class="share">
          @if (isStaff()) {
            <select class="input sm" aria-label="Job" (change)="slug.set($any($event.target).value)">
              <option value="">All open jobs</option>
              @for (j of openJobs(); track j.id) { <option [value]="j.slug">{{ j.title }}</option> }
            </select>
          }
          <div class="link-box"><span>{{ link() }}</span><button class="btn sm" (click)="toasts.copy(link(), 'Link copied')"><app-icon name="copy" />Copy</button></div>
          <div class="row">
            <button class="btn sm" (click)="toasts.copy('Hi! Thanks for your interest. Please apply here and upload your CV: ' + link(), 'Message copied')"><app-icon name="chat" />Copy WhatsApp reply</button>
            <a class="btn sm ghost" [href]="link()" target="_blank" rel="noopener">Preview form</a>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>Upcoming calls &amp; interviews</h2>
          @if (t.upcoming.length) { <button class="btn sm ghost" title="Download all as one calendar file. Your phone's calendar reminds you 30 minutes before each one." (click)="allToCalendar()"><app-icon name="calendar" />Add all to calendar</button> }</div>
        @if (t.upcoming.length) {
          <ul class="task-list">
            @for (c of t.upcoming; track $index) {
              <li class="task"><app-person [c]="c" [sub]="c.kind + ' · ' + c.job_title + (c.kind === 'Interview' ? ' · with ' + (c.interviewer || 'TBC') : '')" />
                <span [class]="'chip ' + (c.kind === 'Interview' ? 's-interview-scheduled' : 's-phone-screening')">{{ dt(c.at) }}</span></li>
            }
          </ul>
          <p class="faint" style="font-size:.78rem;padding:0 18px 14px">Add them to your phone's calendar to get a reminder 30 minutes before each call or interview.</p>
        } @else { <app-empty text="No phone screens or interviews booked this week." icon="cal" /> }
      </section>

      <section class="card">
        <div class="card-head"><h2>Pipeline right now</h2><a class="hint" routerLink="/candidates">{{ active().length }} active →</a></div>
        <div class="mini-pipe">
          @for (r of pipe(); track r.st) {
            <div class="r"><span [class]="'chip ' + stageClass(r.st)" style="justify-self:start">{{ r.st }}</span>
              <div class="bar"><i [style.width.%]="r.pct"></i></div><b class="num">{{ r.n }}</b></div>
          }
        </div>
      </section>
    </div>
  </div>
  }`,
})
export class TodayPage {
  api = inject(Api); toasts = inject(Toasts); drawer = inject(Drawer);
  s = this.api.session;
  t = signal<any>(null); jobs = signal<any[]>([]); active = signal<any[]>([]); slug = signal('');
  ago = ago; short = fmtShort; dt = fmtDateTime; stageClass = stageClass;
  dateLabel = new Date().toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
  greet = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; })();
  firstName = computed(() => this.s()?.user?.name.split(' ')[0]);
  isStaff = computed(() => this.s()?.user?.role !== 'manager');
  total = computed(() => { const t = this.t(); return t ? t.overdue.length + t.dueToday.length + t.fresh.length + (t.needScreen?.length || 0) + (t.screenResult?.length || 0) : 0; });
  groups = computed(() => { const t = this.t(); return [
    { title: 'Overdue', list: t.overdue, kind: 'overdue', color: 'red' },
    { title: 'Reply today', list: t.dueToday, kind: 'today', color: 'amber' },
    { title: 'New — not contacted yet', list: t.fresh, kind: 'new', color: 's-new' },
    { title: 'Phone screen done? Add the result', list: t.screenResult || [], kind: 'result', color: 's-phone-screening' },
    { title: 'Needs a phone screen', list: t.needScreen || [], kind: 'screen', color: 's-phone-screening' }]; });
  openJobs = computed(() => this.jobs().filter((j) => j.status === 'open'));
  link = computed(() => applyLink(this.s(), this.slug()));
  pipe = computed(() => {
    const rows = (this.s()?.stages ?? []).slice(0, 6).map((st) => ({ st, n: this.active().filter((c) => c.stage === st).length }));
    const max = Math.max(1, ...rows.map((r) => r.n)); return rows.map((r) => ({ ...r, pct: (r.n / max) * 100 }));
  });

  constructor() { effect(() => { this.api.changed(); this.load(); }); }
  async load() {
    const [t, jobs, active] = await Promise.all([this.api.get('/today'), this.api.get('/jobs'), this.api.get('/candidates?stage=active')]);
    this.t.set(t); this.jobs.set(jobs); this.active.set(active);
  }
  allToCalendar() {
    const ev = this.t().upcoming.map((c: any) => icsEvent({ title: `${c.kind}: ${c.full_name}`, start: c.at, minutes: c.kind === 'Interview' ? 60 : 20,
      description: [c.job_title, c.phone && `Phone: ${c.phone}`, c.kind === 'Interview' && c.interviewer && `Interviewer: ${c.interviewer}`].filter(Boolean).join('\n') }));
    downloadIcs(ev, 'hiring-desk-week.ics');
  }
  async snooze(c: any) {
    await this.api.patch(`/candidates/${c.id}`, { next_follow_up: plusDays(2) });
    this.toasts.show(`Follow-up moved to ${fmtShort(plusDays(2))}`); this.api.changed.update((n) => n + 1);
  }
}
