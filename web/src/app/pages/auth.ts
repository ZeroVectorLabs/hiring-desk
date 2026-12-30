import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Icon } from '../core/icon';
import { LangSwitch } from '../core/i18n';

const FRAME_TOP = `<div class="row"><div class="brand-mark"><svg viewBox="0 0 100 100" aria-hidden="true" width="100%" height="100%"><circle cx="48" cy="31" r="17" fill="#7DFA9E"/><path d="M14 82V74c0-15 12-26 27-26h14c10 0 18 4 23 11L66 86H18a4 4 0 0 1-4-4z" fill="#7DFA9E"/><path d="M51 70l12 12 24-29" fill="none" stroke="#03301D" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/><path d="M51 70l12 12 24-29" fill="none" stroke="#F8F6F0" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg></div><b>Hiring Desk</b><span class="spacer"></span><app-lang /></div>`;

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink, Icon, LangSwitch],
  template: `
  <div class="auth"><div class="card">
    ${FRAME_TOP}
    <div><h1>Welcome back</h1><p class="muted" style="margin-top:6px">Sign in to see who needs a reply today.</p></div>
    @if (api.demo) {
      <div class="demo-hint"><b>Online demo</b> — fictional data only.<br>Admin: <code>nida&#64;example.com</code><br>Hiring manager: <code>arisa&#64;example.com</code><br>Password: <code>demo-password-2026</code>
        <div style="margin-top:8px"><button type="button" class="btn sm" (click)="fill()">Fill in admin login</button></div></div>
    }
    <form class="stack" (ngSubmit)="submit()">
      <label class="field"><span>Work email</span><input class="input" name="email" type="email" autocomplete="username" required [(ngModel)]="email"></label>
      <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required [(ngModel)]="password"></label>
      @if (error()) { <p class="chip red" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</p> }
      <button class="btn primary" style="height:42px" [disabled]="busy()">Sign in</button>
      @if (api.session()?.backend === 'supabase') { <p class="muted" style="text-align:center;font-size:var(--fs-body)">First time? <a routerLink="/register">Set up your login</a><br><span class="faint" style="font-size:var(--fs-small)">Your HR admin must add your email first.</span></p> }
      @else if (api.session()?.registrationOpen) { <p class="muted" style="text-align:center;font-size:var(--fs-body)">New here? <a routerLink="/register">Create an account</a></p> }
      @if (api.session()?.backend === 'supabase') { <p class="muted" style="text-align:center;font-size:var(--fs-body)"><a href="" (click)="$event.preventDefault(); forgot()">Forgot password?</a></p> }
      @if (info()) { <div class="callout info"><app-icon name="mail" /><div>{{ info() }}</div></div> }
    </form>
    <p class="faint" style="font-size:var(--fs-small);display:flex;gap:6px;align-items:center"><app-icon name="shield" />Candidate data is encrypted and every access is logged.</p>
  </div></div>`,
})
export class LoginPage {
  api = inject(Api); private router = inject(Router);
  email = ''; password = ''; error = signal(''); busy = signal(false); info = signal('');
  async forgot() {
    this.error.set(''); this.info.set('');
    if (!this.email) { this.error.set('Type your work email above first.'); return; }
    try { await this.api.post('/forgot', { email: this.email }); this.info.set('If this email has an account, a password reset link is on its way. Check your inbox.'); }
    catch (e) { this.error.set((e as Error).message); }
  }
  fill() { this.email = 'nida@example.com'; this.password = 'demo-password-2026'; }
  async submit() {
    this.error.set(''); this.busy.set(true);
    try { await this.api.post('/login', { email: this.email, password: this.password }); await this.api.loadSession(); this.router.navigateByUrl('/today'); }
    catch (e) { this.error.set((e as Error).message); }
    this.busy.set(false);
  }
}

@Component({
  selector: 'app-register',
  imports: [FormsModule, RouterLink, Icon, LangSwitch],
  template: `
  <div class="auth"><div class="card">
    ${FRAME_TOP}
    @if (online()) {
      <div><h1>Set up your login</h1><p class="muted" style="margin-top:6px">Only for HR colleagues an admin has already added in <b>Settings → Add an HR colleague</b>. Use that same email and choose a password.</p></div>
      <form class="stack" (ngSubmit)="submit()">
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" [(ngModel)]="f.website">
        <label class="field"><span>Work email</span><input class="input" name="email" type="email" autocomplete="username" required [(ngModel)]="f.email"></label>
        <label class="field"><span>Choose a password (12+ characters)</span><input class="input" name="password" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="f.password"></label>
        <label class="field"><span>Repeat password</span><input class="input" name="password2" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="f.password2"></label>
        @if (error()) { <p class="chip red" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</p> }
        <button class="btn primary" style="height:42px" [disabled]="busy()">Create my login</button>
        <p class="muted" style="text-align:center;font-size:var(--fs-body)">Already set up? <a routerLink="/login">Sign in</a></p>
      </form>
    } @else if (!api.session()?.registrationOpen) {
      <div><h1>Registration is closed</h1><p class="muted" style="margin-top:6px">Ask your HR administrator to create an account for you.</p></div>
      <a class="btn" routerLink="/login">Back to sign in</a>
    } @else if (sent()) {
      <div><h1>Request sent</h1></div>
      <div class="callout info"><app-icon name="check" /><div><b>Thank you. </b>An administrator will review your request and choose what you can see. You can sign in once it is approved.</div></div>
      <a class="btn" routerLink="/login">Back to sign in</a>
    } @else {
      <div><h1>Create an account</h1><p class="muted" style="margin-top:6px">For hiring managers and HR staff. An administrator approves each new account before it can see any candidate.</p></div>
      <form class="stack" (ngSubmit)="submit()">
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" [(ngModel)]="f.website">
        <label class="field"><span>Full name</span><input class="input" name="name" autocomplete="name" required [(ngModel)]="f.name"></label>
        <label class="field"><span>Work email</span><input class="input" name="email" type="email" autocomplete="username" required [(ngModel)]="f.email"></label>
        <label class="field"><span>Your role or department <span class="faint">(optional)</span></span><input class="input" name="note" maxlength="200" placeholder="e.g. Sales Manager — hiring for my team" [(ngModel)]="f.note"></label>
        <label class="field"><span>Password (12+ characters)</span><input class="input" name="password" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="f.password"></label>
        <label class="field"><span>Repeat password</span><input class="input" name="password2" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="f.password2"></label>
        @if (error()) { <p class="chip red" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</p> }
        <button class="btn primary" style="height:42px" [disabled]="busy()">Request access</button>
        <p class="muted" style="text-align:center;font-size:var(--fs-body)">Already have an account? <a routerLink="/login">Sign in</a></p>
      </form>
    }
    <p class="faint" style="font-size:var(--fs-small);display:flex;gap:6px;align-items:center"><app-icon name="shield" />Candidate data is encrypted and every access is logged.</p>
  </div></div>`,
})
export class RegisterPage {
  api = inject(Api); private router = inject(Router);
  online = computed(() => this.api.session()?.backend === 'supabase');
  f = { name: '', email: '', note: '', password: '', password2: '', website: '' };
  error = signal(''); busy = signal(false); sent = signal(false);
  async submit() {
    this.error.set('');
    if (this.f.password !== this.f.password2) { this.error.set('Passwords do not match.'); return; }
    this.busy.set(true);
    try {
      const r = await this.api.post('/register', this.f);
      if (r?.signedIn) { await this.api.loadSession(); this.router.navigateByUrl('/today'); } else this.sent.set(true);
    } catch (e) { this.error.set((e as Error).message); }
    this.busy.set(false);
  }
}

@Component({
  selector: 'app-setup',
  imports: [FormsModule, Icon, LangSwitch],
  template: `
  <div class="auth"><div class="card">
    ${FRAME_TOP}
    <div><h1>First-time setup</h1><p class="muted" style="margin-top:6px">Create the administrator account. You can add hiring managers later.</p></div>
    <form class="stack" (ngSubmit)="submit()">
      <label class="field"><span>Company name</span><input class="input" name="company" required [(ngModel)]="f.company"></label>
      <label class="field"><span>Your name</span><input class="input" name="name" required [(ngModel)]="f.name"></label>
      <label class="field"><span>Work email</span><input class="input" name="email" type="email" autocomplete="username" required [(ngModel)]="f.email"></label>
      <label class="field"><span>Password (12+ characters)</span><input class="input" name="password" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="f.password"></label>
      <label class="field"><span>Repeat password</span><input class="input" name="password2" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="f.password2"></label>
      @if (error()) { <p class="chip red" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</p> }
      <button class="btn primary" style="height:42px">Create admin account</button>
    </form>
  </div></div>`,
})
export class SetupPage {
  api = inject(Api); private router = inject(Router);
  f = { company: '', name: '', email: '', password: '', password2: '' }; error = signal('');
  async submit() {
    if (this.f.password !== this.f.password2) { this.error.set('Passwords do not match.'); return; }
    try { await this.api.post('/setup', this.f); await this.api.loadSession(); this.router.navigateByUrl('/today'); } catch (e) { this.error.set((e as Error).message); }
  }
}

@Component({
  selector: 'app-reset',
  imports: [FormsModule, RouterLink, Icon, LangSwitch],
  template: `
  <div class="auth"><div class="card">
    ${FRAME_TOP}
    @if (done()) {
      <div><h1>Password changed</h1><p class="muted" style="margin-top:6px">You can now sign in with your new password.</p></div>
      <a class="btn primary" href="./#/login">Sign in</a>
    } @else {
      <div><h1>Choose a new password</h1><p class="muted" style="margin-top:6px">At least 12 characters.</p></div>
      <form class="stack" (ngSubmit)="submit()">
        <label class="field"><span>New password</span><input class="input" name="password" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="pw"></label>
        <label class="field"><span>Repeat password</span><input class="input" name="password2" type="password" minlength="12" autocomplete="new-password" required [(ngModel)]="pw2"></label>
        @if (error()) { <p class="chip red" style="white-space:normal;padding:8px 12px;border-radius:10px">{{ error() }}</p> }
        <button class="btn primary" style="height:42px">Save new password</button>
        <a routerLink="/login" class="muted" style="text-align:center;font-size:var(--fs-body)">Back to sign in</a>
      </form>
    }
  </div></div>`,
})
export class ResetPage {
  api = inject(Api); pw = ''; pw2 = ''; error = signal(''); done = signal(false);
  async submit() {
    if (this.pw !== this.pw2) { this.error.set('Passwords do not match.'); return; }
    try { await this.api.post('/reset', { password: this.pw }); this.done.set(true); history.replaceState(null, '', location.pathname + '#/reset'); }
    catch (e) { this.error.set((e as Error).message + ' The link may have expired — request a new one from the sign-in page.'); }
  }
}

@Component({
  selector: 'app-connect',
  imports: [Icon, LangSwitch],
  template: `
  <div class="auth"><div class="card">
    ${FRAME_TOP}
    <div><h1>Almost ready</h1><p class="muted" style="margin-top:6px">This copy of Hiring Desk isn't connected to its database yet.</p></div>
    <div class="callout info"><app-icon name="shield" /><div>Your administrator adds the Supabase project address and public key to <b>config.json</b>, as described in the README (section “GitHub Pages”). Nothing else is needed.</div></div>
  </div></div>`,
})
export class ConnectPage {}
