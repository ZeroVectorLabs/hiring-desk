import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastHost } from './core/toast';

@Component({ selector: 'app-root', imports: [RouterOutlet, ToastHost], template: `<router-outlet /><app-toasts />` })
export class App {
  constructor() {
    // Old-style links (/apply/<job>) from the server version open the same form.
    const m = location.pathname.match(/\/apply(?:\/([^/]+))?\/?$/);
    if (m && !location.hash) location.replace(location.pathname.replace(/apply(\/[^/]+)?\/?$/, '') + '#/apply' + (m[1] ? '/' + m[1] : ''));
    // Password-reset link from email (GitHub Pages version) opens the "new password" screen.
    if (new URLSearchParams(location.search).get('reset') === '1' && !location.hash.startsWith('#/reset')) location.hash = '#/reset';
    try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset['theme'] = t; } catch { /* ignore */ }
  }
}
