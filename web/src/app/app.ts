import { Component, inject } from '@angular/core';
import { NavigationError, Router, RouterOutlet } from '@angular/router';
import { ToastHost } from './core/toast';
import { ConfirmHost } from './core/confirm';
import { I18n } from './core/i18n';

@Component({ selector: 'app-root', imports: [RouterOutlet, ToastHost, ConfirmHost], template: `<router-outlet /><app-toasts /><app-confirm />` })
export class App {
  constructor() {
    inject(I18n).start();
    // After a new version is published, an open page may ask for screens that no longer exist.
    // Reload once to pick up the new version instead of silently staying on the same page.
    inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationError && /dynamically imported module|Loading chunk|Importing a module script failed/i.test(String(e.error?.message ?? e.error))) {
        try { if (sessionStorage.getItem('hd-reloaded') !== e.url) { sessionStorage.setItem('hd-reloaded', e.url); location.assign(location.pathname + '#' + e.url); location.reload(); } } catch { location.reload(); }
      }
    });
    // Old-style links (/apply/<job>) from the server version open the same form.
    const m = location.pathname.match(/\/apply(?:\/([^/]+))?\/?$/);
    if (m && !location.hash) location.replace(location.pathname.replace(/apply(\/[^/]+)?\/?$/, '') + '#/apply' + (m[1] ? '/' + m[1] : ''));
    // Password-reset link from email (GitHub Pages version) opens the "new password" screen.
    if (new URLSearchParams(location.search).get('reset') === '1' && !location.hash.startsWith('#/reset')) location.hash = '#/reset';
    try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset['theme'] = t; } catch { /* ignore */ }
  }
}
