import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Session {
  needsSetup: boolean;
  user: { id: number; email: string; name: string; role: 'admin' | 'recruiter' | 'manager' } | null;
  csrf: string | null;
  settings: any;
  stages: string[]; exitStages: string[]; sources: string[];
  publicUrl: string; applyTemplate?: string;
  reminders: { email: boolean; teams: boolean; clamav: boolean };
  registrationOpen: boolean; pendingUsers: number; demo?: boolean; backend?: string; notConfigured?: boolean;
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private router = inject(Router);
  readonly demo = environment.demo;
  session = signal<Session | null>(null);
  /** Bumped whenever candidate data changes, so open pages reload. */
  changed = signal(0);
  /** Data requests still loading (used for the one loading placeholder). */
  inflight = signal(0);

  async loadSession() { const s = await this.get<Session>('/session'); this.session.set(s); return s; }

  get<T = any>(path: string) { return this.req<T>('GET', path); }
  post<T = any>(path: string, body: any = {}) { return this.req<T>('POST', path, body); }
  patch<T = any>(path: string, body: any) { return this.req<T>('PATCH', path, body); }
  put<T = any>(path: string, body: any) { return this.req<T>('PUT', path, body); }
  del<T = any>(path: string) { return this.req<T>('DELETE', path); }

  private async req<T>(method: string, path: string, body?: any): Promise<T> {
    let headers = new HttpHeaders({ Accept: 'application/json' });
    if (method !== 'GET') headers = headers.set('X-CSRF-Token', this.session()?.csrf ?? '');
    if (method === 'GET') this.inflight.update((n) => n + 1);
    try {
      return await firstValueFrom(this.http.request<T>(method, '/api' + path, { body, headers }));
    } catch (e) {
      const err = e as HttpErrorResponse;
      if (err.status === 401 && !['/login', '/session'].includes(path)) {
        this.session.update((s) => (s ? { ...s, user: null, csrf: null } : s));
        this.router.navigateByUrl('/login');
      }
      throw new Error(err.error?.error || 'Something went wrong. Please try again.');
    } finally { if (method === 'GET') this.inflight.update((n) => Math.max(0, n - 1)); }
  }

  /** Fetches a file (e.g. a CV) to show inside the app, after the same access check as a download. */
  async file(path: string, fallbackName: string): Promise<{ blob: Blob; name: string }> {
    const res = await firstValueFrom(this.http.get('/api' + path, { responseType: 'blob', observe: 'response' }));
    const cd = res.headers.get('Content-Disposition') || '';
    const name = decodeURIComponent(cd.match(/filename\*=UTF-8''([^;]+)/)?.[1] || cd.match(/filename="([^"]+)"/)?.[1] || fallbackName);
    return { blob: res.body!, name };
  }

  /** Downloads a file (CV or data export) after the server's access check. */
  async download(path: string, fallbackName: string) {
    const res = await firstValueFrom(this.http.get('/api' + path, { responseType: 'blob', observe: 'response' }));
    const cd = res.headers.get('Content-Disposition') || '';
    const name = decodeURIComponent(cd.match(/filename\*=UTF-8''([^;]+)/)?.[1] || cd.match(/filename="([^"]+)"/)?.[1] || fallbackName);
    const url = URL.createObjectURL(res.body!);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
