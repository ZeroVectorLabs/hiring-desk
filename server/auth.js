// Sessions, login, CSRF, role checks and audit logging.
import { db } from './db.js';
import { config } from './config.js';
import { token, sha256, verifyPassword } from './crypto.js';
import { HttpError } from './util.js';

const COOKIE = config.secureCookies ? '__Host-tf_sid' : 'tf_sid';

export function audit(req, action, entity = null, entityId = null, detail = null) {
  db.prepare('INSERT INTO audit_log (user_id, user_email, action, entity, entity_id, ip, detail) VALUES (?,?,?,?,?,?,?)')
    .run(req?.user?.id ?? null, req?.user?.email ?? null, action, entity, entityId, req?.ip ?? null,
      detail ? JSON.stringify(detail).slice(0, 1000) : null);
}

function parseCookies(h = '') {
  const out = {};
  for (const p of h.split(';')) { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }
  return out;
}

function setCookie(res, value, maxAgeSec) {
  const parts = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`];
  if (config.secureCookies) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createSession(res, user) {
  const sid = token(32);
  const now = Date.now();
  db.prepare('INSERT INTO sessions (id_hash, user_id, csrf, created_at, last_seen_at) VALUES (?,?,?,?,?)')
    .run(sha256(sid), user.id, token(24), now, now);
  setCookie(res, sid, config.sessionMaxHours * 3600);
}

export function destroySession(req, res) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (sid) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(sid));
  setCookie(res, '', 0);
}

// Loads req.user if a valid session exists. Enforces idle + absolute timeouts.
export function sessionMiddleware(req, res, next) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (!sid) return next();
  const h = sha256(sid);
  const s = db.prepare(`SELECT s.*, u.email, u.name, u.role, u.active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?`).get(h);
  const now = Date.now();
  if (!s || !s.active || now - s.last_seen_at > config.sessionIdleMinutes * 60000 || now - s.created_at > config.sessionMaxHours * 3600000) {
    if (s) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(h);
    setCookie(res, '', 0);
    return next();
  }
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?').run(now, h);
  req.user = { id: s.user_id, email: s.email, name: s.name, role: s.role };
  req.csrf = s.csrf;
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in'));
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-CSRF-Token') !== req.csrf)
    return next(new HttpError(403, 'Security check failed. Reload the page.'));
  next();
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : next(new HttpError(403, 'You do not have access to this.'));

// Login with lockout after repeated failures (brute-force protection).
export function login(email, password) {
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim());
  const fail = { ok: false, error: 'Email or password is incorrect.' };
  if (!u) { verifyPassword(password, 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA'); return fail; }
  if (!u.active && !u.pending) return fail;
  if (u.locked_until && new Date(u.locked_until) > new Date())
    return { ok: false, error: 'Account temporarily locked after too many attempts. Try again in 15 minutes.' };
  if (!verifyPassword(String(password || ''), u.password_hash)) {
    const n = u.failed_logins + 1;
    const lock = n >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null;
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : n, lock, u.id);
    return { ...fail, userId: u.id };
  }
  if (u.pending) return { ok: false, error: 'Your account is waiting for an administrator to approve it. You will be able to sign in once approved.' };
  if (!u.active) return fail;
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').run(new Date().toISOString(), u.id);
  return { ok: true, user: u };
}

export function passwordProblem(pw) {
  pw = String(pw || '');
  if (pw.length < 12) return 'Password must be at least 12 characters.';
  if (/^(.)\1+$/.test(pw) || /password|123456|qwerty/i.test(pw)) return 'Please choose a less guessable password.';
  return null;
}
