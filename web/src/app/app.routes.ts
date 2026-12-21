import { Routes, CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { Api } from './core/api';
import { Shell } from './pages/shell';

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
  { path: 'apply', loadComponent: () => import('./pages/apply').then((m) => m.ApplyPage) },
  { path: 'apply/:slug', loadComponent: () => import('./pages/apply').then((m) => m.ApplyPage) },
  { path: 'login', canActivate: [guest], loadComponent: () => import('./pages/auth').then((m) => m.LoginPage) },
  { path: 'register', canActivate: [guest], loadComponent: () => import('./pages/auth').then((m) => m.RegisterPage) },
  { path: 'connect', loadComponent: () => import('./pages/auth').then((m) => m.ConnectPage) },
  { path: 'reset', loadComponent: () => import('./pages/auth').then((m) => m.ResetPage) },
  { path: 'setup', loadComponent: () => import('./pages/auth').then((m) => m.SetupPage) },
  {
    path: '', component: Shell, canActivate: [session], canActivateChild: [session],
    children: [
      { path: 'today', title: 'Today · Hiring Desk', loadComponent: () => import('./pages/today').then((m) => m.TodayPage) },
      { path: 'candidates', title: 'Candidates · Hiring Desk', loadComponent: () => import('./pages/candidates').then((m) => m.CandidatesPage) },
      { path: 'jobs', title: 'Jobs · Hiring Desk', loadComponent: () => import('./pages/jobs').then((m) => m.JobsPage) },
      { path: 'reports', title: 'Reports · Hiring Desk', loadComponent: () => import('./pages/reports').then((m) => m.ReportsPage) },
      { path: 'templates', title: 'Messages · Hiring Desk', data: { roles: ['admin', 'recruiter'] }, loadComponent: () => import('./pages/templates').then((m) => m.TemplatesPage) },
      { path: 'settings', title: 'Settings · Hiring Desk', data: { roles: ['admin'] }, loadComponent: () => import('./pages/settings').then((m) => m.SettingsPage) },
      { path: 'audit', title: 'Audit log · Hiring Desk', data: { roles: ['admin'] }, loadComponent: () => import('./pages/settings').then((m) => m.AuditPage) },
      { path: '', pathMatch: 'full', redirectTo: 'today' },
    ],
  },
  { path: '**', redirectTo: 'today' },
];
