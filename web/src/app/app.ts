import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastHost } from './core/toast';

@Component({ selector: 'app-root', imports: [RouterOutlet, ToastHost], template: `<router-outlet /><app-toasts />` })
export class App {
  constructor() {
    // Old-style links (/apply/<job>) from the server version open the same form.
    const m = location.pathname.match(/\/apply(?:\/([^/]+))?\/?$/);
    if (m && !location.hash) location.replace(location.pathname.replace(/apply(\/[^/]+)?\/?$/, '') + '#/apply' + (m[1] ? '/' + m[1] : ''));
    try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset['theme'] = t; } catch { /* ignore */ }
  }
}
