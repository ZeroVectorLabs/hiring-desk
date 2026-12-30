import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';

@Component({
  selector: 'app-templates',
  imports: [FormsModule],
  template: `
  <div class="page-head"><div class="grow"><h1>Message templates</h1>
    <p>Ready-made messages you can send from a candidate’s page. Placeholders: {{ placeholders }}</p></div></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(380px,100%),1fr));gap:16px">
    @for (t of list(); track t.key) {
      <section class="card card-pad stack">
        <label class="field"><span>Name</span><input class="input" [(ngModel)]="t.name"></label>
        <label class="field"><span>Email subject</span><input class="input" [(ngModel)]="t.subject"></label>
        <label class="field"><span>Message</span><textarea class="input" style="min-height:200px" [(ngModel)]="t.body"></textarea></label>
        <div><button class="btn sm" [class.primary]="dirty(t)" [disabled]="!dirty(t)" (click)="save(t)">Save template</button></div>
      </section>
    }
  </div>`,
})
export class TemplatesPage {
  private api = inject(Api); private toasts = inject(Toasts);
  list = signal<any[]>([]);
  placeholders = '{name} {position} {company} {interview_date} {sender}';
  private saved = new Map<string, string>();
  private sig = (t: any) => JSON.stringify([t.name, t.subject, t.body]);
  constructor() { this.api.get('/templates').then((l) => { l.forEach((t: any) => this.saved.set(t.key, this.sig(t))); this.list.set(l); }); }
  dirty(t: any) { return this.saved.get(t.key) !== this.sig(t); }
  async save(t: any) { try { await this.api.put(`/templates/${t.key}`, t); this.saved.set(t.key, this.sig(t)); this.toasts.show('Template saved'); } catch (e) { this.toasts.error(e); } }
}
