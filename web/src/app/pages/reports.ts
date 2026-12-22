import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Icon } from '../core/icon';
import { fmtDate, fmtDateTime } from '../core/util';
import { Empty } from './common';

const COLORS: Record<string, string> = { New: 'var(--sky)', Contacted: 'var(--accent)', 'Interview scheduled': 'var(--violet)', Interviewed: 'oklch(65% 0.15 320)', 'Offer sent': 'var(--amber)', Hired: 'var(--green)', Rejected: 'var(--line-2)', Withdrawn: 'var(--text-3)' };

@Component({
  selector: 'app-reports',
  imports: [Icon, Empty],
  template: `
  @if (r(); as r) {
  <div class="page-head"><div class="grow"><h1>Hiring report</h1><p>{{ api.session()?.settings?.company_name }} · updated {{ dt(r.generated_at) }}</p></div>
    <div class="row no-print"><button class="btn primary" (click)="print()"><app-icon name="print" />Save as PDF</button></div></div>
  <div class="bento">
    <div class="card stat"><div class="label">Open jobs</div><div class="value">{{ r.kpis.open_jobs }}</div><div class="sub">Still hiring</div></div>
    <div class="card stat"><div class="label">CVs this week</div><div class="value">{{ r.kpis.cvs_this_week }}</div><div class="sub">{{ r.kpis.cvs_this_month }} this month</div></div>
    <div class="card stat"><div class="label">Active candidates</div><div class="value">{{ r.kpis.active_candidates }}</div><div class="sub">In progress · {{ r.kpis.pool_size ?? 0 }} in talent pool</div></div>
    <div class="card stat"><div class="label">Avg. time to hire</div><div class="value">{{ r.kpis.avg_time_to_hire !== null ? r.kpis.avg_time_to_hire + 'd' : '—' }}</div><div class="sub">{{ r.kpis.hires_this_year }} hires this year</div></div>
  </div>
  <div class="report-grid">
    <section class="card"><div class="card-head"><h2>Hiring funnel</h2><span class="hint">Candidates who reached each step</span></div>
      <div class="funnel">@for (f of r.funnel; track f.stage) { <div class="r"><span>{{ f.stage }}</span><div class="track"><i [style.width.%]="f.count / maxFunnel() * 100"></i></div><b class="num">{{ f.count }}</b></div> }</div></section>

    <section class="card"><div class="card-head"><h2>Sources</h2><span class="hint">Where candidates came from</span></div>
      @if (r.sources.length) { <div class="table-wrap"><table class="table"><thead><tr><th>Source</th><th class="num">CVs</th><th class="num">Interviewed</th><th class="num">Hired</th><th class="num">Hire rate</th></tr></thead>
        <tbody>@for (x of r.sources; track x.source) { <tr><td>{{ x.source }}</td><td class="num">{{ x.total }}</td><td class="num">{{ x.interviewed }}</td><td class="num">{{ x.hired }}</td><td class="num">{{ x.hire_rate }}%</td></tr> }</tbody></table></div>
      } @else { <app-empty text="No applications yet." icon="chart" /> }</section>

    <section class="card wide"><div class="card-head"><h2>Pipeline by job</h2><span class="hint">Weekly</span></div>
      <div class="legend">@for (st of stages(); track st) { <span><i [style.background]="color(st)"></i>{{ st }}</span> }</div>
      @if (r.pipeline.length) { <div class="table-wrap"><table class="table"><thead><tr><th>Job</th><th>Mix</th>@for (st of stages(); track st) { <th class="num">{{ st }}</th> }</tr></thead>
        <tbody>@for (row of r.pipeline; track row.job_id) { <tr><td><b>{{ row.title }}</b></td>
          <td><div class="stack-bar">@for (st of stages(); track st) { @if (row[st]) { <i [title]="st + ': ' + row[st]" [style.width.%]="row[st] / total(row) * 100" [style.background]="color(st)"></i> } }</div></td>
          @for (st of stages(); track st) { <td class="num">@if (row[st]) { {{ row[st] }} } @else { <span class="faint">0</span> }</td> }</tr> }</tbody></table></div>
      } @else { <app-empty text="No jobs yet." icon="chart" /> }</section>

    <section class="card"><div class="card-head"><h2>CVs received</h2><span class="hint">Last 7 days / this month</span></div>
      @if (r.received.length) { <div class="table-wrap"><table class="table"><thead><tr><th>Job</th><th class="num">Week</th><th class="num">Month</th><th class="num">Total</th></tr></thead>
        <tbody>@for (x of r.received; track x.title) { <tr><td>{{ x.title }}</td><td class="num">{{ x.week }}</td><td class="num">{{ x.month }}</td><td class="num">{{ x.total }}</td></tr> }</tbody></table></div>
      } @else { <app-empty text="No CVs yet." icon="chart" /> }</section>

    <section class="card"><div class="card-head"><h2>Open jobs</h2><span class="hint">Days open</span></div>
      @if (r.open_jobs.length) { <div class="table-wrap"><table class="table"><thead><tr><th>Job</th><th>Opened</th><th class="num">Days</th><th class="num">CVs</th></tr></thead>
        <tbody>@for (x of r.open_jobs; track x.title) { <tr><td>{{ x.title }}</td><td>{{ date(x.opened_at) }}</td><td class="num"><span class="chip" [class.red]="x.days_open > 45" [class.amber]="x.days_open > 30 && x.days_open <= 45">{{ x.days_open }}</span></td><td class="num">{{ x.candidates }}</td></tr> }</tbody></table></div>
      } @else { <app-empty text="No open jobs." icon="chart" /> }</section>

    <section class="card wide"><div class="card-head"><h2>Time to hire</h2><span class="hint">Monthly</span></div>
      @if (r.time_to_hire.length) { <div class="table-wrap"><table class="table"><thead><tr><th>Job</th><th>Opened</th><th>Hired on</th><th class="num">Days from opening</th><th class="num">Days from first CV</th></tr></thead>
        <tbody>@for (x of r.time_to_hire; track $index) { <tr><td>{{ x.title }}</td><td>{{ date(x.opened_at) }}</td><td>{{ date(x.hired_on) }}</td><td class="num"><b>{{ x.days_from_open }}</b></td><td class="num">{{ x.days_from_first_cv }}</td></tr> }</tbody></table></div>
      } @else { <app-empty text="No hires yet." icon="chart" /> }</section>
  </div>
  }`,
})
export class ReportsPage {
  api = inject(Api);
  r = signal<any>(null);
  stages = computed(() => [...(this.api.session()?.stages ?? []), ...(this.api.session()?.exitStages ?? [])]);
  maxFunnel = computed(() => Math.max(1, ...(this.r()?.funnel ?? []).map((f: any) => f.count)));
  date = fmtDate; dt = fmtDateTime;
  constructor() { this.api.get('/reports').then((r) => this.r.set(r)); }
  color(st: string) { return COLORS[st]; }
  total(row: any) { return this.stages().reduce((a, st) => a + row[st], 0) || 1; }
  print() { window.print(); }
}
