import { Component, Injectable, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class Toasts {
  list = signal<{ id: number; text: string; error: boolean }[]>([]);
  private n = 0;
  show(text: string, error = false) {
    const id = ++this.n;
    this.list.update((l) => [...l, { id, text, error }]);
    setTimeout(() => this.list.update((l) => l.filter((t) => t.id !== id)), error ? 5000 : 2600);
  }
  error(e: unknown) { this.show((e as Error)?.message || 'Something went wrong', true); }
  async copy(text: string, label = 'Copied') {
    try { await navigator.clipboard.writeText(text); }
    catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    this.show(label);
  }
}

@Component({
  selector: 'app-toasts',
  template: `<div class="toast-wrap" role="status" aria-live="polite">
    @for (t of toasts.list(); track t.id) { <div class="toast" [class.error]="t.error">{{ t.text }}</div> }
  </div>`,
})
export class ToastHost { toasts = inject(Toasts); }
