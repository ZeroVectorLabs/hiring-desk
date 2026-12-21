import { Component, computed, inject, input, output } from '@angular/core';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';
import { Icon } from '../core/icon';
import { firstName, initials, stageClass, waLink } from '../core/util';
import { Drawer } from '../core/drawer';

/** One-click step change. Hiring managers see it read-only. */
@Component({
  selector: 'app-stage-select',
  template: `
  <select [class]="'stage-select ' + cls(stage())" [attr.aria-label]="'Step for ' + c().full_name" [disabled]="api.session()?.user?.role === 'manager'"
    (click)="$event.stopPropagation()" (change)="change($event)">
    @for (st of stages(); track st) { <option [value]="st" [selected]="st === stage()">{{ st }}</option> }
  </select>`,
})
export class StageSelect {
  api = inject(Api); private toasts = inject(Toasts);
  c = input.required<any>();
  changed = output<any>();
  stage = computed(() => this.c().stage as string);
  stages = computed(() => [...(this.api.session()?.stages ?? []), ...(this.api.session()?.exitStages ?? [])]);
  cls = stageClass;
  async change(e: Event) {
    const sel = e.target as HTMLSelectElement; const next = sel.value;
    try {
      const upd = await this.api.patch(`/candidates/${this.c().id}`, { stage: next });
      this.toasts.show(`${firstName(this.c().full_name)} → ${next}`);
      this.api.changed.update((n) => n + 1);
      this.changed.emit(upd);
    } catch (err) { sel.value = this.stage(); this.toasts.error(err); }
  }
}

@Component({
  selector: 'app-person',
  template: `
  <div class="person" role="button" tabindex="0" (click)="drawer.open(c().id)" (keydown.enter)="drawer.open(c().id)">
    <div class="avatar">{{ ini(c().full_name) }}</div>
    <div style="min-width:0"><b>{{ c().full_name }} @if (c().duplicate_of) { <span class="chip amber" title="This person has applied before">Duplicate</span> }</b>
      <small>{{ sub() ?? c().job_title }}</small></div>
  </div>`,
})
export class Person {
  drawer = inject(Drawer);
  c = input.required<any>(); sub = input<string | null>(null);
  ini = initials;
}

@Component({
  selector: 'app-wa',
  imports: [Icon],
  template: `@if (c().phone) {
    <a class="btn sm icon" [href]="href()" target="_blank" rel="noopener noreferrer" title="WhatsApp" [attr.aria-label]="'WhatsApp ' + c().full_name" (click)="$event.stopPropagation()"><app-icon name="chat" /></a>
  }`,
})
export class WaButton {
  c = input.required<any>();
  href = computed(() => waLink(this.c().phone, `Hi ${firstName(this.c().full_name)}, thanks for applying for ${this.c().job_title}. `));
}

@Component({
  selector: 'app-empty',
  imports: [Icon],
  template: `<div class="empty"><app-icon [name]="icon()" /><div>{{ text() }}</div></div>`,
})
export class Empty { text = input(''); icon = input('inbox'); }
