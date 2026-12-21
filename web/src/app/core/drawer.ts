import { Injectable, signal } from '@angular/core';

/** Which candidate's detail panel is open. */
@Injectable({ providedIn: 'root' })
export class Drawer {
  id = signal<number | null>(null);
  open(id: number) { this.id.set(id); }
  close() { this.id.set(null); }
}
