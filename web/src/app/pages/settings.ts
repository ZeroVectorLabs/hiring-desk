import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Toasts } from '../core/toast';
import { Icon } from '../core/icon';
import { fmtDateTime } from '../core/util';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, Icon],
  template: `
  <div class="page-head"><div class="grow"><h1>Settings</h1><p>Company details, privacy rules, reminders and who has access.</p></div></div>

  @if (pending().length) {
    <section class="card" style="margin-bottom:16px;border-color:var(--accent)">
      <div class="card-head"><h2><app-icon name="users" />Access requests ({{ pending().length }})</h2><span class="hint">Check you know this person before approving</span></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Name</th><th>Email</th><th>Says they are</th><th>Requested</th><th>Give access as</th><th></th></tr></thead>
        <tbody>@for (u of pending(); track u.id) {
          <tr><td><b>{{ u.name }}</b></td><td class="muted">{{ u.email }}</td><td class="muted">{{ u.requested_note || '—' }}</td><td class="muted">{{ dt(u.created_at) }}</td>
            <td><select class="input sm" style="width:auto" #role><option value="manager">Hiring manager (own jobs)</option><option value="recruiter">Recruiter (all jobs)</option><option value="admin">Admin</option></select></td>
            <td class="num"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">
              <button class="btn sm primary" (click)="approve(u, role.value)"><app-icon name="check" />Approve</button>
              <button class="btn sm danger" (click)="decline(u)">Decline</button></div></td></tr>
        }</tbody>
      </table></div>
    </section>
  }

  @if (st) {
  <div class="report-grid">
    <section class="card card-pad stack"><h2>Company &amp; privacy</h2>
      <label class="field"><span>Company name</span><input class="input" [(ngModel)]="st.company_name"></label>
      <label class="field"><span>Keep data of people not hired for (months)</span><input class="input" type="number" min="1" max="60" [(ngModel)]="st.retention_months"></label>
      <p class="faint" style="font-size:.8rem">After this period without activity, candidates who were not hired are anonymised automatically: name, contacts, notes and CV are deleted; anonymous numbers stay for reports.</p>
      @if (!online()) {
        <label class="row" style="font-weight:560"><input type="checkbox" style="width:18px;height:18px;accent-color:var(--accent)" [(ngModel)]="st.registration_open">Allow people to request an account (sign-up page)</label>
        <label class="field"><span>Only allow these email domains</span><input class="input" placeholder="e.g. siamsupply.co.th (leave empty to allow any email)" [(ngModel)]="st.allowed_domains"></label>
        <p class="faint" style="font-size:.8rem">New accounts can see nothing until you approve them here and pick their role. Sign-up link: {{ signup }}</p>
      }
      <label class="field"><span>Consent text shown on the application form</span><textarea class="input" style="min-height:140px" [(ngModel)]="st.consent_text_raw"></textarea></label>
      <p class="faint" style="font-size:.8rem">Current version: {{ st.consent_version }}. Changing the wording creates a new version; each candidate's record keeps the version they agreed to.</p>
      <div class="row"><button class="btn primary" (click)="saveSettings()">Save settings</button><button class="btn ghost" (click)="retention()">Run retention check now</button></div>
    </section>

    <section class="card card-pad stack"><h2>Daily reminder</h2>
      <label class="field"><span>Send every morning at</span><input class="input" type="time" [(ngModel)]="st.reminder_time"></label>
      <div class="row">
        <span class="chip" [class.green]="r()?.email">Email {{ r()?.email ? 'on' : 'not set up' }}</span>
        <span class="chip" [class.green]="r()?.teams">Teams {{ r()?.teams ? 'on' : 'not set up' }}</span>
        <span class="chip" [class.green]="r()?.clamav">Virus scan {{ r()?.clamav ? 'on' : 'not set up' }}</span>
      </div>
      @if (online()) { <div class="callout info"><app-icon name="mail" /><div>Email/Teams reminders run in the server version. In this online version, the Today page (and its red badge) is your daily reminder.</div></div> }
      @else if (!r()?.email && !r()?.teams) { <div class="callout info"><app-icon name="mail" /><div>Your IT contact adds the Outlook (SMTP) or Teams webhook details to the .env file once. Until then, the Today page is your reminder.</div></div> }
      <div class="field"><span>Preview of today’s message</span><pre class="input" style="height:auto;white-space:pre-wrap;font-family:var(--mono);font-size:.78rem;padding:12px;max-height:220px;overflow:auto">{{ digest() }}</pre></div>
      <div><button class="btn sm" [disabled]="!r()?.email && !r()?.teams" (click)="send()">Send now</button></div>
    </section>

    @if (online()) {
    <section class="card wide">
      <div class="card-head"><h2><app-icon name="users" />Add an HR colleague</h2><span class="hint">Only people added here can create a login</span></div>
      <form class="row" style="padding:0 20px 16px;align-items:end" (ngSubmit)="invite()" #inv="ngForm">
        <label class="field" style="flex:1 1 180px"><span>Name</span><input class="input" name="iname" required [(ngModel)]="ni.name"></label>
        <label class="field" style="flex:1 1 220px"><span>Work email</span><input class="input" name="iemail" type="email" email required [(ngModel)]="ni.email"></label>
        <label class="field" style="flex:0 1 180px"><span>Access</span><select class="input" name="irole" [(ngModel)]="ni.role"><option value="recruiter">HR staff</option><option value="admin">HR admin (+ settings)</option></select></label>
        <button class="btn primary" [disabled]="!inv.valid"><app-icon name="plus" />Add</button>
      </form>
      @if (invites().length) {
        <div class="table-wrap"><table class="table"><thead><tr><th>Waiting to set up their login</th><th>Email</th><th>Access</th><th>Added</th><th></th></tr></thead>
          <tbody>@for (i of invites(); track i.email) { <tr><td><b>{{ i.name }}</b></td><td class="muted">{{ i.email }}</td><td>{{ i.role === 'admin' ? 'HR admin' : 'HR staff' }}</td><td class="muted">{{ dt(i.invited_at) }}</td>
            <td class="num"><button class="btn sm ghost" (click)="toasts.copy(inviteText(i), 'Message copied')"><app-icon name="copy" />Copy message</button> <button class="btn sm danger" (click)="uninvite(i)">Remove</button></td></tr> }</tbody></table></div>
      }
      <p class="faint" style="font-size:.8rem;padding:0 20px 16px">Then send them this link: <b>{{ setupLink }}</b> — they use the same email and choose their own password.</p>
    </section>
    }
    <section class="card wide">
      <div class="card-head"><h2>{{ online() ? 'HR team' : 'People with access' }}</h2><span class="spacer"></span>@if (online()) { <span class="hint">New people sign up with the link above; you approve them here.</span> } @else { <button class="btn sm primary" (click)="addDlg().nativeElement.showModal()"><app-icon name="plus" />Add user</button> }</div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>@for (u of active(); track u.id) {
          <tr [style.opacity]="u.active ? 1 : .5"><td><b>{{ u.name }}</b></td><td class="muted">{{ u.email }}</td>
            <td><select class="input sm" style="width:auto" [disabled]="u.id === meId()" (change)="setRole(u, $any($event.target).value)">
              @for (ro of (online() ? rolesOnline : roles); track ro.v) { <option [value]="ro.v" [selected]="ro.v === u.role">{{ ro.l }}</option> }</select></td>
            <td class="muted">{{ u.last_login_at ? dt(u.last_login_at) : 'Never' }}</td>
            <td class="num">@if (u.id === meId()) { <span class="faint">You</span> } @else {
              <div class="row" style="justify-content:flex-end">@if (!online()) { <button class="btn sm ghost" (click)="resetPw(u)">Reset password</button> }
                <button class="btn sm" [class.danger]="u.active" (click)="toggle(u)">{{ u.active ? 'Remove access' : 'Restore' }}</button></div> }</td></tr>
        }</tbody>
      </table></div>
    </section>
  </div>
  }

  <dialog #add>
    <form (ngSubmit)="addUser()" #af="ngForm">
      <div class="dlg-head"><h2>Add a user</h2></div>
      <div class="dlg-body">
        <label class="field"><span>Name</span><input class="input" name="name" required [(ngModel)]="nu.name"></label>
        <label class="field"><span>Work email</span><input class="input" name="email" type="email" required email [(ngModel)]="nu.email"></label>
        <label class="field"><span>Role</span><select class="input" name="role" [(ngModel)]="nu.role">
          <option value="manager">Hiring manager — sees only their own jobs</option><option value="recruiter">Recruiter — sees all jobs</option><option value="admin">Admin — everything incl. settings</option></select></label>
        <label class="field"><span>Temporary password (12+ characters)</span><input class="input" name="password" minlength="12" required autocomplete="off" [(ngModel)]="nu.password"></label>
        <p class="faint" style="font-size:.8rem">Give the password to the person in person or by phone, not in the same message as the link.</p>
      </div>
      <div class="dlg-foot"><button type="button" class="btn" (click)="add.close()">Cancel</button><button class="btn primary" [disabled]="!af.valid">Add user</button></div>
    </form>
  </dialog>`,
})
export class SettingsPage {
  api = inject(Api);
  users = signal<any[]>([]); digest = signal(''); st: any = null;
  nu: any = { name: '', email: '', role: 'manager', password: '' };
  addDlg = viewChild.required<ElementRef<HTMLDialogElement>>('add');
  roles = [{ v: 'manager', l: 'Hiring manager' }, { v: 'recruiter', l: 'Recruiter' }, { v: 'admin', l: 'Admin' }];
  rolesOnline = [{ v: 'recruiter', l: 'HR staff' }, { v: 'admin', l: 'HR admin' }, { v: 'manager', l: 'Hiring manager (own jobs only)' }];
  invites = signal<any[]>([]); ni: any = { name: '', email: '', role: 'recruiter' };
  setupLink = location.origin + location.pathname + '#/register';
  toasts = inject(Toasts);
  pending = computed(() => this.users().filter((u) => u.pending));
  active = computed(() => this.users().filter((u) => !u.pending));
  meId = computed(() => this.api.session()?.user?.id);
  r = computed(() => this.api.session()?.reminders);
  online = computed(() => this.api.session()?.backend === 'supabase');
  signup = location.origin + location.pathname + '#/register';
  dt = (d: string) => fmtDateTime(d);

  constructor() { this.load(); }
  async load() {
    const [st, users, d] = await Promise.all([this.api.get('/settings'), this.api.get('/users'), this.api.get('/digest')]);
    this.st = st; this.users.set(users); this.digest.set(d.text);
    if (this.online()) this.invites.set(await this.api.get('/invites'));
  }
  private async refresh() { await this.api.loadSession(); await this.load(); }
  async invite() {
    try { await this.api.post('/invites', this.ni); this.toasts.show(`${this.ni.name} added — send them the set-up link`); this.ni = { name: '', email: '', role: 'recruiter' }; this.load(); }
    catch (e) { this.toasts.error(e); }
  }
  async uninvite(i: any) { await this.api.del('/invites/' + encodeURIComponent(i.email)); this.toasts.show('Removed'); this.load(); }
  inviteText(i: any) { return `Hi ${i.name.split(' ')[0]}, I've added you to our recruitment tracker. Open ${this.setupLink} and set up your login with this email (${i.email}).`; }
  async approve(u: any, role: string) { await this.api.post(`/users/${u.id}/approve`, { role }); this.toasts.show(`${u.name} approved`); this.refresh(); }
  async decline(u: any) { await this.api.post(`/users/${u.id}/decline`); this.toasts.show('Request declined and deleted'); this.refresh(); }
  async saveSettings() {
    try {
      const s = this.st;
      await this.api.put('/settings', { company_name: s.company_name, registration_open: s.registration_open, allowed_domains: s.allowed_domains, retention_months: s.retention_months, reminder_time: s.reminder_time, consent_text: s.consent_text_raw });
      this.toasts.show('Settings saved'); this.refresh();
    } catch (e) { this.toasts.error(e); }
  }
  async retention() { const r = await this.api.post('/retention/run'); this.toasts.show(`Retention check done: ${r.anonymised} anonymised`); }
  async send() { try { const r = await this.api.post('/digest/send'); this.toasts.show('Sent via ' + r.channels.join(' + ')); } catch (e) { this.toasts.error(e); } }
  async setRole(u: any, role: string) { await this.api.patch(`/users/${u.id}`, { role }); this.toasts.show('Role updated'); }
  async toggle(u: any) { await this.api.patch(`/users/${u.id}`, { active: !u.active }); this.toasts.show(u.active ? 'Access removed' : 'Access restored'); this.load(); }
  async resetPw(u: any) {
    const pw = prompt('New temporary password (12+ characters):'); if (!pw) return;
    try { await this.api.patch(`/users/${u.id}`, { password: pw }); this.toasts.show('Password reset'); } catch (e) { this.toasts.error(e); }
  }
  async addUser() {
    try { await this.api.post('/users', this.nu); this.toasts.show('User added'); this.addDlg().nativeElement.close(); this.nu = { name: '', email: '', role: 'manager', password: '' }; this.load(); }
    catch (e) { this.toasts.error(e); }
  }
}

const LABELS: Record<string, string> = {
  'candidate.viewed': 'Viewed candidate', 'candidate.cv_downloaded': 'Downloaded CV', 'candidate.updated': 'Updated candidate', 'candidate.applied': 'New application',
  'candidate.erased': 'Erased personal data', 'candidate.exported': 'Exported data', 'auth.login': 'Signed in', 'auth.login_failed': 'Failed sign-in', 'auth.logout': 'Signed out',
  'user.registration_requested': 'Account requested', 'user.approved': 'Account approved', 'user.declined': 'Request declined',
};

@Component({
  selector: 'app-audit',
  template: `
  <div class="page-head"><div class="grow"><h1>Audit log</h1><p>Every sign-in, view, download and change of candidate data. Entries cannot be edited or deleted.</p></div></div>
  <section class="card"><div class="table-wrap"><table class="table">
    <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
    <tbody>@for (r of rows(); track r.id) {
      <tr><td class="muted" style="white-space:nowrap">{{ dt(r.at) }}</td>
        <td>@if (r.user_email) { {{ r.user_email }} } @else { <span class="faint">{{ r.action === 'candidate.applied' ? 'Candidate (public form)' : '—' }}</span> }</td>
        <td><span class="chip" [class.red]="r.action.includes('failed') || r.action.includes('erased')">{{ label(r.action) }}</span></td>
        <td class="muted">{{ r.entity ? r.entity + (r.entity_id ? ' #' + r.entity_id : '') : '' }}</td>
        <td class="faint" style="font-family:var(--mono);font-size:.75rem;max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{ r.detail }}</td></tr>
    }</tbody>
  </table></div></section>`,
})
export class AuditPage {
  private api = inject(Api);
  rows = signal<any[]>([]);
  dt = (d: string) => fmtDateTime(d);
  label = (a: string) => LABELS[a] ?? a;
  constructor() { this.api.get('/audit?limit=300').then((r) => this.rows.set(r)); }
}
