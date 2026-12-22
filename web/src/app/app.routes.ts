import { Component } from '@angular/core';
@Component({ selector: 'app-blank', template: '' }) class Blank {}
import { Routes, CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { Api } from './core/api';
import { Shell } from './pages/shell';
import { ApplyPage } from './pages/apply';
import { LoginPage, RegisterPage, ConnectPage, ResetPage, SetupPage } from './pages/auth';
import { TodayPage } from './pages/today';
import { CandidatesPage } from './pages/candidates';
import { JobsPage } from './pages/jobs';
import { PoolPage } from './pages/pool';
import { ReportsPage } from './pages/reports';
import { TemplatesPage } from './pages/templates';
import { SettingsPage, AuditPage } from './pages/settings';

const session: CanActivateFn = async (route) => {
  const api = inject(Api), router = inject(Router);
  const s = api.session() ?? (await api.loadSession());
  const role = s.user?.role;
  if ((s as any).notConfigured) return router.parseUrl('/connect');
  if (s.needsSetup) return router.parseUrl('/setup');
  if (!s.user) return router.parseUrl('/login');
  const roles = route.data?.['roles'] as string[] | undefined;
  return !roles || roles.includes(role!) ? true : router.parseUrl('/today');
};
const guest: CanActivateFn = async () => {
  const api = inject(Api), router = inject(Router);
  const s = api.session() ?? (await api.loadSession());
  if ((s as any).notConfigured) return router.parseUrl('/connect');
  return s.user ? router.parseUrl('/today') : true;
};

export const routes: Routes = [
  { path: 'apply', component: ApplyPage },
  { path: 'apply/:slug', component: ApplyPage },
  { path: 'login', canActivate: [guest], component: LoginPage },
  { path: 'register', canActivate: [guest], component: RegisterPage },
  { path: 'connect', component: ConnectPage },
  { path: '_', component: Blank },
  { path: 'reset', component: ResetPage },
  { path: 'setup', component: SetupPage },
  {
    path: '', component: Shell, canActivate: [session], canActivateChild: [session],
    children: [
      { path: 'today', title: 'Today · Hiring Desk', component: TodayPage },
      { path: 'candidates', title: 'Candidates · Hiring Desk', component: CandidatesPage },
      { path: 'pool', title: 'Talent pool · Hiring Desk', data: { roles: ['admin', 'recruiter'] }, component: PoolPage },
      { path: 'jobs', title: 'Jobs · Hiring Desk', component: JobsPage },
      { path: 'reports', title: 'Reports · Hiring Desk', component: ReportsPage },
      { path: 'templates', title: 'Messages · Hiring Desk', data: { roles: ['admin', 'recruiter'] }, component: TemplatesPage },
      { path: 'settings', title: 'Settings · Hiring Desk', data: { roles: ['admin'] }, component: SettingsPage },
      { path: 'audit', title: 'Audit log · Hiring Desk', data: { roles: ['admin'] }, component: AuditPage },
      { path: '', pathMatch: 'full', redirectTo: 'today' },
    ],
  },
  { path: '**', redirectTo: 'today' },
];
