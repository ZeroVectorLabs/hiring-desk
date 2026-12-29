// GitHub Pages version: the browser talks to Supabase directly.
// Access control is enforced by the database (Row Level Security + functions in supabase/schema.sql);
// this file only translates the app's /api calls into Supabase calls.
import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, from, map } from 'rxjs';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { STAGES } from './util';
import { handle, pubSettings, useSnapshot } from './demo-backend';

class Fail extends Error { constructor(public status: number, msg: string) { super(msg); } }

let client: SupabaseClient | null = null;
let configLoaded = false;
async function sb(): Promise<SupabaseClient | null> {
  if (configLoaded) return client;
  configLoaded = true;
  try {
    const cfg = await fetch('config.json', { cache: 'no-store' }).then((r) => r.json());
    if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
      client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'hiring-desk-auth' } });
    }
  } catch { /* not configured */ }
  return client;
}
async function need() { const c = await sb(); if (!c) throw new Fail(503, 'The database is not connected yet. See README → GitHub Pages.'); return c; }
const base = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const check = <T = any>(r: { data: T; error: any } | any): any => { if (r.error) throw new Fail(400, friendly(r.error.message)); return r.data; };
function friendly(m = '') {
  if (/Invalid login credentials/i.test(m)) return 'Email or password is incorrect.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first — check your inbox for the link.';
  if (/Database error saving new user|not been added/i.test(m)) return 'This email has not been added yet. Ask an HR admin to add it (Settings → Add an HR colleague), then try again.';
  if (/already registered/i.test(m)) return 'This email already has a login. Use “Sign in” or “Forgot password”.';
  if (/JWT|not authenticated/i.test(m)) return 'Please sign in';
  return m || 'Something went wrong. Please try again.';
}

async function me(c: SupabaseClient) {
  const { data } = await c.auth.getUser();
  if (!data.user) return null;
  const { data: p } = await c.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  return p && p.active && !p.pending ? p : null;
}

/** Everything the signed-in person may see (the database filters it), in the shape the shared logic expects. */
async function snapshot(c: SupabaseClient, uid: string, withAudit = false) {
  const [profiles, jobs, cands, hist, settings, tpl, audit, fits] = await Promise.all([
    c.from('profiles').select('*'), c.from('jobs').select('*'), c.from('candidates').select('*'),
    c.from('stage_history').select('*'), c.from('settings').select('*'), c.from('templates').select('*'),
    withAudit ? c.from('audit_log').select('*').order('id', { ascending: false }).limit(300) : Promise.resolve({ data: [] as any[], error: null }),
    c.from('candidate_fits').select('*'),
  ]);
  const st: Record<string, string> = Object.fromEntries(check(settings).map((r: any) => [r.key, r.value]));
  const snap = {
    seq: {}, me: uid,
    users: check(profiles).map((p: any) => ({ ...p })),
    jobs: check(jobs),
    candidates: check(cands).map((x: any) => ({ ...x, earliest_start: x.earliest_start ?? null })),
    history: check(hist).map((h: any) => ({ candidate_id: h.candidate_id, from_stage: h.from_stage, to_stage: h.to_stage, by: h.changed_by, changed_at: h.changed_at })),
    audit: check(audit as any),
    templates: check(tpl),
    fits: check(fits),
    settings: { company_name: st['company_name'], retention_months: Number(st['retention_months'] || 12), reminder_time: st['reminder_time'], consent_version: st['consent_version'],
      registration_open: st['registration_open'] === 'true', allowed_domains: st['allowed_domains'] || '', consent_text_raw: st['consent_text'] },
  };
  useSnapshot(snap);
  return snap;
}

async function sniffCv(file: File) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['pdf', 'doc', 'docx'].includes(ext)) throw new Fail(400, 'Your CV must be a PDF or Word file (.pdf, .doc, .docx).');
  if (file.size > 10 * 1024 * 1024) throw new Fail(400, 'Your CV is too large (max 10 MB).');
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const magic: Record<string, number[]> = { pdf: [0x25, 0x50, 0x44, 0x46], docx: [0x50, 0x4b, 0x03, 0x04], doc: [0xd0, 0xcf, 0x11, 0xe0] };
  if (!magic[ext].every((b, i) => head[i] === b)) throw new Fail(400, 'Your CV must be a PDF or Word file (.pdf, .doc, .docx).');
  const type = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }[ext]!;
  return { ext, type };
}

async function route(method: string, path: string, q: URLSearchParams, b: any): Promise<any> {
  // ---- public (no sign-in) ----
  if (method === 'GET' && path === '/public/info') return check(await (await need()).rpc('public_info'));
  if (method === 'POST' && path === '/public/apply') {
    const c = await need(); const f = (k: string) => String(b.get(k) ?? '').trim();
    if (f('website')) return { ok: true }; // bot trap
    const file = b.get('cv') as File | null;
    if (!file || !file.name) throw new Fail(400, 'Please attach your CV (PDF or Word).');
    const { ext, type } = await sniffCv(file);
    const cvPath = `applications/${crypto.randomUUID()}.${ext}`;
    const up = await c.storage.from('cvs').upload(cvPath, file, { contentType: type, upsert: false });
    if (up.error) throw new Fail(400, 'Your CV did not upload. Please try again.');
    const payload: any = {}; for (const k of ['job', 'full_name', 'phone', 'email', 'experience', 'expected_salary', 'earliest_start', 'source', 'consent', 'consent_version']) payload[k] = f(k);
    check(await c.rpc('submit_application', { p: { ...payload, cv_path: cvPath, cv_name: file.name.slice(0, 120) } }));
    return { ok: true };
  }

  const c = await sb();
  if (method === 'GET' && path === '/session') {
    if (!c) return { notConfigured: true, needsSetup: false, user: null, stages: STAGES, exitStages: ['Rejected', 'Withdrawn'], sources: [], registrationOpen: false };
    const needsSetup = !!check(await c.rpc('needs_setup'));
    const info: any = check(await c.rpc('public_info'));
    const u = await me(c);
    const base0 = { needsSetup, csrf: u ? 'supabase' : null, stages: STAGES, exitStages: ['Rejected', 'Withdrawn'], sources: info.sources, publicUrl: base(),
      applyTemplate: base() + '#/apply/{slug}', reminders: { email: false, teams: false, clamav: false }, registrationOpen: !!info.registration_open, backend: 'supabase' };
    if (!u) return { ...base0, user: null, settings: null, pendingUsers: 0 };
    const snap = await snapshot(c, u.id);
    const s = pubSettings();
    return { ...base0, user: { id: u.id, email: u.email, name: u.name, role: u.role }, settings: s, pendingUsers: u.role === 'admin' ? snap.users.filter((x: any) => x.pending).length : 0 };
  }
  if (!c) throw new Fail(503, 'The database is not connected yet.');

  if (method === 'POST' && path === '/login') {
    const r = await c.auth.signInWithPassword({ email: String(b.email || '').trim(), password: String(b.password || '') });
    if (r.error) throw new Fail(401, friendly(r.error.message));
    const { data: p } = await c.from('profiles').select('*').eq('id', r.data.user.id).maybeSingle();
    if (!p || p.pending || !p.active) {
      await c.auth.signOut();
      throw new Fail(401, p?.pending ? 'Your account is waiting for an administrator to approve it. You will be able to sign in once approved.' : 'Email or password is incorrect.');
    }
    await c.rpc('log_event', { p_action: 'auth.login', p_entity: 'user', p_entity_id: p.id });
    return { ok: true };
  }
  if (method === 'POST' && (path === '/register' || path === '/setup')) {
    if (b.website) return { ok: true };
    if (String(b.password || '').length < 12) throw new Fail(400, 'Password must be at least 12 characters.');
    const r = await c.auth.signUp({ email: String(b.email || '').trim().toLowerCase(), password: b.password,
      options: { emailRedirectTo: base(), data: { name: String(b.name || '').trim(), note: b.note || '', company: b.company || '' } } });
    if (r.error) throw new Fail(400, friendly(r.error.message));
    if (!r.data.session) throw new Fail(400, 'Account created. Please confirm your email (check your inbox), then sign in.');
    await c.rpc('log_event', { p_action: 'auth.login', p_entity: 'user', p_entity_id: r.data.user?.id ?? '' }).then(() => 0, () => 0);
    return { ok: true, signedIn: true };
  }
  if (method === 'POST' && path === '/forgot') {
    const r = await c.auth.resetPasswordForEmail(String(b.email || '').trim(), { redirectTo: base() + '?reset=1' });
    if (r.error) throw new Fail(400, friendly(r.error.message));
    return { ok: true };
  }
  if (method === 'POST' && path === '/reset') {
    if (String(b.password || '').length < 12) throw new Fail(400, 'Password must be at least 12 characters.');
    check(await c.auth.updateUser({ password: b.password })); await c.auth.signOut(); return { ok: true };
  }
  if (method === 'POST' && path === '/logout') { await c.rpc('log_event', { p_action: 'auth.logout', p_entity: 'user', p_entity_id: null }).then(() => 0, () => 0); await c.auth.signOut(); return { ok: true }; }

  const u = await me(c);
  if (!u) throw new Fail(401, 'Please sign in');
  const staff = u.role !== 'manager';
  const snap = await snapshot(c, u.id, path === '/audit');
  const log = (action: string, entity: string, id: any, detail?: string) => c.rpc('log_event', { p_action: action, p_entity: entity, p_entity_id: String(id), p_detail: detail ?? null });
  let m: RegExpMatchArray | null;

  // ---- candidates ----
  if ((m = path.match(/^\/candidates\/(\d+)$/))) {
    const id = +m[1];
    if (method === 'GET') { const r = handle('GET', path, q, b); await log('candidate.viewed', 'candidate', id); return r; }
    if (method === 'PATCH') {
      const allowed = staff ? ['stage', 'next_follow_up', 'interviewer', 'interview_at', 'screen_at', 'screen_note', 'screen_outcome', 'score', 'notes'] : ['score', 'notes', 'interviewer', 'interview_at'];
      const patch: any = {}; for (const k of allowed) if (k in b) patch[k] = b[k] === '' ? null : b[k];
      if ('notes' in patch && patch.notes === null) patch.notes = '';
      check(await c.from('candidates').update(patch).eq('id', id).select('id').single());
      await snapshot(c, u.id); return handle('GET', path, q, b);
    }
  }
  if ((m = path.match(/^\/candidates\/(\d+)\/cv$/))) {
    const cand = snap.candidates.find((x: any) => x.id === +m![1]);
    if (!cand?.cv_path) throw new Fail(404, 'No CV on file');
    const dl = await c.storage.from('cvs').download(cand.cv_path);
    if (dl.error) throw new Fail(403, 'Could not open this CV.');
    await log(q.get('view') ? 'candidate.cv_viewed' : 'candidate.cv_downloaded', 'candidate', cand.id);
    const ext = cand.cv_path.split('.').pop();
    return { __file: true, blob: dl.data, name: `CV-${cand.full_name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '_')}.${ext}` };
  }
  if ((m = path.match(/^\/candidates\/(\d+)\/export$/))) {
    if (!staff) throw new Fail(403, 'You do not have access to this.');
    const r = handle('GET', path, q, b); await log('candidate.exported', 'candidate', m[1]); return r;
  }
  if ((m = path.match(/^\/candidates\/(\d+)$/)) && method === 'DELETE') {
    const p = check(await c.rpc('delete_candidate', { p_id: +m[1] })) as string | null;
    if (p) await c.storage.from('cvs').remove([p]);
    return { ok: true };
  }
  if ((m = path.match(/^\/jobs\/(\d+)$/)) && method === 'DELETE') return { moved: check(await c.rpc('delete_job', { p_id: +m[1] })) };
  if ((m = path.match(/^\/candidates\/(\d+)\/erase$/))) {
    const p = check(await c.rpc('erase_candidate', { p_id: +m[1], p_reason: b.reason || 'Candidate request' })) as string | null;
    if (p) await c.storage.from('cvs').remove([p]);
    return { ok: true };
  }

  // ---- HR uploads old CVs (talent pool or a job) ----
  if (method === 'POST' && path === '/candidates/upload') {
    if (!staff) throw new Fail(403, 'You do not have access to this.');
    const files = b.getAll('files') as File[]; const meta = JSON.parse(String(b.get('meta') || '[]'));
    const common = { job_id: String(b.get('job_id') || ''), source: String(b.get('source') || 'Old CV'), consent_basis: String(b.get('consent_basis') || '') };
    if (!files.length) throw new Fail(400, 'Choose at least one CV.');
    const added: number[] = []; const failed: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i]; const m0 = meta[i] || {};
      try {
        const { ext, type } = await sniffCv(file);
        const cvPath = `pool/${crypto.randomUUID()}.${ext}`;
        const up = await c.storage.from('cvs').upload(cvPath, file, { contentType: type, upsert: false });
        if (up.error) throw new Fail(400, 'upload failed');
        added.push(check(await c.rpc('add_candidate', { p: { ...common, ...m0, cv_path: cvPath, cv_name: file.name.slice(0, 120) } })));
      } catch (e: any) { failed.push(`${m0.full_name || file.name}: ${e.message}`); }
    }
    return { added: added.length, failed };
  }
  if ((m = path.match(/^\/candidates\/(\d+)\/fits$/)) && method === 'POST') { check(await c.rpc('set_fits', { p_id: +m[1], p_job_ids: (b.job_ids || []).map(Number) })); await snapshot(c, u.id); return handle('GET', `/candidates/${m[1]}`, q, b); }
  if ((m = path.match(/^\/candidates\/(\d+)\/pool$/)) && method === 'POST') { check(await c.rpc('move_to_pool', { p_id: +m[1] })); await snapshot(c, u.id); return handle('GET', `/candidates/${m[1]}`, q, b); }
  if ((m = path.match(/^\/candidates\/(\d+)\/move$/)) && method === 'POST') { check(await c.rpc('move_to_job', { p_id: +m[1], p_job_id: +b.job_id })); await snapshot(c, u.id); return handle('GET', `/candidates/${m[1]}`, q, b); }

  // ---- jobs ----
  if (method === 'POST' && path === '/jobs') {
    if (String(b.title || '').trim().length < 2) throw new Fail(400, 'Please give the job a title.');
    let slug = String(b.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'job'; const s0 = slug; let i = 1;
    const { data: all } = await c.from('jobs').select('slug');
    while ((all || []).some((j: any) => j.slug === slug)) slug = `${s0}-${++i}`;
    const row = check(await c.from('jobs').insert({ title: b.title.trim(), slug, department: b.department || null, salary_min: +b.salary_min || null, salary_max: +b.salary_max || null, skills: b.skills || null, hiring_manager_id: b.hiring_manager_id || null, target_days: Math.min(365, Math.max(1, +b.target_days || 30)) }).select('id, slug').single());
    return row;
  }
  if ((m = path.match(/^\/jobs\/(\d+)$/)) && method === 'PATCH') {
    const patch = 'status' in b ? { status: b.status, closed_at: b.status === 'open' ? null : new Date().toISOString().slice(0, 10) }
      : { title: b.title, department: b.department || null, salary_min: +b.salary_min || null, salary_max: +b.salary_max || null, skills: b.skills || null, hiring_manager_id: b.hiring_manager_id || null, target_days: Math.min(365, Math.max(1, +b.target_days || 30)) };
    check(await c.from('jobs').update(patch).eq('id', +m[1]).select('id').single()); return { ok: true };
  }

  // ---- templates / users / settings ----
  if ((m = path.match(/^\/templates\/(\w+)$/)) && method === 'PUT') { check(await c.from('templates').update({ name: b.name, subject: b.subject, body: b.body }).eq('key', m[1]).select('key').single()); return { ok: true }; }
  if (method === 'GET' && path === '/invites') return check(await c.from('staff_invites').select('*').is('used_at', null).order('invited_at', { ascending: false }));
  if (method === 'POST' && path === '/invites') { check(await c.rpc('invite_staff', { p_email: b.email, p_name: b.name, p_role: b.role || 'recruiter' })); return { ok: true }; }
  if ((m = path.match(/^\/invites\/(.+)$/)) && method === 'DELETE') { check(await c.rpc('remove_invite', { p_email: decodeURIComponent(m[1]) })); return { ok: true }; }
  if (method === 'POST' && path === '/users') throw new Fail(400, `In the online version, people sign up at ${base()}#/register and you approve them under Access requests.`);
  if ((m = path.match(/^\/users\/([0-9a-f-]{36})\/(approve|decline)$/))) {
    check(await (m[2] === 'approve' ? c.rpc('approve_user', { p_id: m[1], p_role: b.role || 'manager' }) : c.rpc('decline_user', { p_id: m[1] }))); return { ok: true };
  }
  if ((m = path.match(/^\/users\/([0-9a-f-]{36})$/)) && method === 'PATCH') {
    if (b.password) throw new Fail(400, 'People reset their own password with “Forgot password” on the sign-in page.');
    const patch: any = {}; if (b.role) patch.role = b.role; if ('active' in b) patch.active = !!b.active;
    check(await c.from('profiles').update(patch).eq('id', m[1]).select('id').single()); return { ok: true };
  }
  if (method === 'PUT' && path === '/settings') {
    check(await c.rpc('save_settings', { p: { company_name: b.company_name, retention_months: String(b.retention_months), reminder_time: b.reminder_time,
      registration_open: b.registration_open ? 'true' : 'false', allowed_domains: b.allowed_domains ?? '', consent_text: b.consent_text } }));
    await snapshot(c, u.id); return pubSettings();
  }
  if (method === 'POST' && path === '/retention/run') {
    const r: any = check(await c.rpc('run_retention'));
    if (r.paths?.length) await c.storage.from('cvs').remove(r.paths);
    return { anonymised: r.anonymised };
  }
  if (method === 'POST' && path === '/digest/send') throw new Fail(400, 'Email/Teams reminders need the server version. On GitHub Pages, the Today page is your reminder.');
  if (method === 'POST' && path === '/me/password') { check(await c.auth.updateUser({ password: b.next })); return { ok: true }; }
  if (method === 'GET' && path === '/reports') { await log('report.viewed', 'report', ''); }

  // ---- everything else is read-only and handled by the shared logic on the snapshot ----
  if (method === 'GET') return handle('GET', path, q, b);
  throw new Fail(404, 'Not found');
}

export const supabaseBackend: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn): Observable<HttpEvent<unknown>> => {
  if (!environment.supabase || !req.url.startsWith('/api/')) return next(req);
  const url = new URL(req.url, location.origin);
  return from(route(req.method, url.pathname.slice(4), url.searchParams, req.body ?? {}).then(
    (out) => {
      if (out?.__file) {
        const blob = out.blob ?? new Blob([out.body], { type: out.type });
        return new HttpResponse({ status: 200, body: blob, headers: req.headers.set('Content-Disposition', `attachment; filename="${out.name}"`) });
      }
      return new HttpResponse({ status: 200, body: out });
    },
    (e: any) => { throw new HttpErrorResponse({ status: e.status || 500, error: { error: e.message || 'Something went wrong' }, url: req.url }); },
  )).pipe(map((r) => r as HttpEvent<unknown>));
};
