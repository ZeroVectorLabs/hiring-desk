import { Component, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';

/** App-wide "Are you sure?" dialog. */
@Injectable({ providedIn: 'root' })
export class Confirm {
  req = signal<{ title: string; text: string; ok: string; safe?: boolean; resolve: (v: boolean) => void } | null>(null);
  ask(title: string, text: string, ok = 'Delete', safe = false) { return new Promise<boolean>((resolve) => this.req.set({ title, text, ok, safe, resolve })); }
}

@Component({
  selector: 'app-confirm',
  template: `<dialog #d (close)="answer(false)">
    @if (c.req(); as r) {
      <div class="dlg-head"><h2>{{ r.title }}</h2></div>
      <div class="dlg-body"><p class="muted">{{ r.text }}</p></div>
      <div class="dlg-foot"><button class="btn" (click)="answer(false)">Cancel</button><button class="btn" [class.danger-solid]="!r.safe" [class.primary]="r.safe" (click)="answer(true)">{{ r.ok }}</button></div>
    }
  </dialog>`,
})
export class ConfirmHost {
  c = inject(Confirm);
  d = viewChild.required<ElementRef<HTMLDialogElement>>('d');
  constructor() { effect(() => { if (this.c.req()) setTimeout(() => this.d().nativeElement.open || this.d().nativeElement.showModal()); }); }
  answer(v: boolean) { const r = this.c.req(); if (!r) return; this.c.req.set(null); r.resolve(v); if (this.d().nativeElement.open) this.d().nativeElement.close(); }
}
