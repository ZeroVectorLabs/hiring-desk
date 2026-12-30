import { Component, computed, effect, inject, signal } from '@angular/core';
import { Drawer } from '../core/drawer';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { Api } from '../core/api';
import { Icon } from '../core/icon';
import { Toasts } from '../core/toast';
import { initials } from '../core/util';
import { resetDemo } from '../core/demo-backend';
import { CandidateDrawer } from './candidate-drawer';
import { Skeleton } from './common';
import { I18n, LangSwitch } from '../core/i18n';


interface NavItem { path: string; label: string; icon: string; roles?: string[]; admin?: boolean }
const NAV: NavItem[] = [
  { path: 'today', label: 'Today', icon: 'today' },
  { path: 'candidates', label: 'Candidates', icon: 'users' },
  { path: 'pool', label: 'Talent pool', icon: 'layers', roles: ['admin', 'recruiter'] },
  { path: 'jobs', label: 'Jobs', icon: 'brief' },
  { path: 'reports', label: 'Reports', icon: 'chart' },
  { path: 'templates', label: 'Messages', icon: 'mail', roles: ['admin', 'recruiter'] },
  { path: 'settings', label: 'Settings', icon: 'gear', roles: ['admin'], admin: true },
  { path: 'audit', label: 'Audit log', icon: 'shield', roles: ['admin'], admin: true },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgTemplateOutlet, Icon, CandidateDrawer, LangSwitch, Skeleton],
  template: `
  <div class="shell">
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark"><svg viewBox="0 0 100 100" aria-hidden="true" width="100%" height="100%"><circle cx="48" cy="31" r="17" fill="#7DFA9E"/><path d="M14 82V74c0-15 12-26 27-26h14c10 0 18 4 23 11L66 86H18a4 4 0 0 1-4-4z" fill="#7DFA9E"/><path d="M51 70l12 12 24-29" fill="none" stroke="#03301D" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/><path d="M51 70l12 12 24-29" fill="none" stroke="#F8F6F0" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div>Hiring Desk</div></div>
      <nav class="nav" aria-label="Main">
        @for (n of main(); track n.path) { <ng-container *ngTemplateOutlet="link; context: { $implicit: n }" /> }
        @if (adminItems().length) { <div class="nav-sep">Admin</div> }
        @for (n of adminItems(); track n.path) { <ng-container *ngTemplateOutlet="link; context: { $implicit: n }" /> }
      </nav>
      <div class="sidebar-foot">
        <app-lang />
        <div class="row" style="gap:6px">
          <button class="btn ghost sm" (click)="toggleTheme()"><app-icon name="moon" />Theme</button>
          <button class="btn ghost sm" (click)="logout()"><app-icon name="logout" />Sign out</button>
        </div>
        <div class="me"><div class="avatar">{{ initials(s()?.user?.name) }}</div>
          <div class="who"><b>{{ s()?.user?.name }}</b><span>{{ s()?.user?.role === 'manager' ? 'Hiring manager' : s()?.user?.role }}</span></div></div>
      </div>
    </aside>

    <main class="main">
      <div class="mobile-top"><div class="brand-mark"><svg viewBox="0 0 100 100" aria-hidden="true" width="100%" height="100%"><circle cx="48" cy="31" r="17" fill="#7DFA9E"/><path d="M14 82V74c0-15 12-26 27-26h14c10 0 18 4 23 11L66 86H18a4 4 0 0 1-4-4z" fill="#7DFA9E"/><path d="M51 70l12 12 24-29" fill="none" stroke="#03301D" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/><path d="M51 70l12 12 24-29" fill="none" stroke="#F8F6F0" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg></div><b>Hiring Desk</b><span class="spacer"></span><app-lang /></div>
      @if (api.demo) {
        <div class="demo-bar no-print"><app-icon name="alert" /><span><b>Online demo.</b> Fictional data, saved only in this browser. Nothing is sent anywhere.</span>
          <span class="spacer"></span><button class="btn sm" (click)="reset()"><app-icon name="refresh" />Reset demo</button></div>
      }
      <div class="page" [class.page-wait]="pageLoading()"><router-outlet /></div>
      @if (pageLoading()) { <app-skeleton /> }
    </main>

    <nav class="bottom-nav" aria-label="Main">
      @for (n of items().slice(0, 4); track n.path) {
        <a [routerLink]="'/' + n.path" routerLinkActive #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null" (click)="more.set(false)">
          <app-icon [name]="n.icon" />{{ n.label }}
          @if (n.path === 'today' && badge()) { <span class="count">{{ badge() }}</span> }
        </a>
      }
      <button type="button" class="more-btn" [attr.aria-expanded]="more()" (click)="more.set(!more())" [class.on]="more() || moreActive()">
        <app-icon name="menu" />More
      </button>
    </nav>
    @if (more()) {
      <div class="more-backdrop" (click)="more.set(false)"></div>
      <div class="more-sheet" role="menu">
        @for (n of items().slice(4); track n.path) {
          <a [routerLink]="'/' + n.path" routerLinkActive #rl2="routerLinkActive" [attr.aria-current]="rl2.isActive ? 'page' : null" (click)="more.set(false)"><app-icon [name]="n.icon" />{{ n.label }}</a>
        }
        <hr />
        <button type="button" (click)="toggleTheme()"><app-icon name="moon" />Theme</button>
        <button type="button" (click)="more.set(false); logout()"><app-icon name="logout" />Sign out</button>
        <div class="more-user"><b>{{ s()?.user?.name }}</b>, <span>{{ s()?.user?.role === 'manager' ? 'Hiring manager' : s()?.user?.role }}</span></div>
      </div>
    }
  </div>

  <ng-template #link let-n>
    <a [routerLink]="'/' + n.path" routerLinkActive #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null">
      <app-icon [name]="n.icon" />{{ n.label }}
      @if (n.path === 'today' && badge()) { <span class="count">{{ badge() }}</span> }
      @if (n.path === 'settings' && s()?.pendingUsers) { <span class="count" title="Access requests">{{ s()?.pendingUsers }}</span> }
    </a>
  </ng-template>

  @if (drawer.id(); as id) { <app-candidate-drawer [candidateId]="id" /> }
  `,
})
export class Shell {
  api = inject(Api); drawer = inject(Drawer); i18n = inject(I18n); private router = inject(Router); private toasts = inject(Toasts);
  s = this.api.session; initials = initials;
  badge = signal(0);
  more = signal(false); private lastPath = '';
  // One loading placeholder for every screen: shown from navigation until the screen's data has arrived
  pageLoading = signal(true); private waitTimer: any; private maxTimer: any;
  private startWait() { this.pageLoading.set(true); clearTimeout(this.maxTimer); this.maxTimer = setTimeout(() => this.pageLoading.set(false), 8000); }
  private _w = effect(() => { const n = this.api.inflight(); clearTimeout(this.waitTimer);
    if (n === 0 && this.pageLoading()) this.waitTimer = setTimeout(() => { if (this.api.inflight() === 0) this.pageLoading.set(false); }, 60); });
  url = signal(location.hash);
  private _u = inject(Router).events.subscribe((e) => { if (e instanceof NavigationEnd) { const path = e.urlAfterRedirects.split('?')[0]; if (path !== this.lastPath && !/[?&]id=/.test(e.urlAfterRedirects)) this.drawer.close(); if (path !== this.lastPath) this.startWait(); this.lastPath = path; this.url.set(e.urlAfterRedirects); this.more.set(false); } });
  moreActive = computed(() => { this.url(); return this.items().slice(4).some((n) => this.url().replace(/^#/, '').startsWith('/' + n.path)); });
  items = computed(() => NAV.filter((n) => !n.roles || n.roles.includes(this.s()?.user?.role ?? '')));
  main = computed(() => this.items().filter((n) => !n.admin));
  adminItems = computed(() => this.items().filter((n) => n.admin));

  constructor() {
    effect(() => { this.api.changed(); this.refreshBadge(); });
  }
  async refreshBadge() {
    try { const t = await this.api.get('/today'); this.badge.set(t.overdue.length + t.dueToday.length + t.fresh.length); } catch { /* ignore */ }
  }
  toggleTheme() {
    const el = document.documentElement;
    const cur = el.dataset['theme'] || 'dark';
    el.dataset['theme'] = cur === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', el.dataset['theme']); } catch { /* ignore */ }
  }
  async logout() {
    await this.api.post('/logout'); this.api.session.set(null); this.drawer.close();
    await this.api.loadSession(); this.router.navigateByUrl('/login');
  }
  async reset() {
    resetDemo(); this.drawer.close(); this.toasts.show('Demo data reset');
    await this.api.loadSession();
    if (!this.api.session()?.user) this.router.navigateByUrl('/login'); else this.api.changed.update((n) => n + 1);
  }
}
