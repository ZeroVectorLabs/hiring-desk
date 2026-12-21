// Encryption at rest, keyed hashing and password hashing. Node built-ins only.
import crypto from 'node:crypto';
import { config } from './config.js';

// Derive separate keys for separate purposes (key separation, ISO 27001 A.8.24).
const encKey = crypto.hkdfSync('sha256', config.masterKey, Buffer.alloc(0), 'talentflow:enc:v1', 32);
const macKey = crypto.hkdfSync('sha256', config.masterKey, Buffer.alloc(0), 'talentflow:mac:v1', 32);

// AES-256-GCM. Output: base64("v1" | iv(12) | tag(16) | ciphertext)
export function encrypt(plain) {
  if (plain === null || plain === undefined || plain === '') return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(encKey), iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

export function decrypt(blob) {
  if (!blob) return '';
  if (!blob.startsWith('v1:')) return '';
  const raw = Buffer.from(blob.slice(3), 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(encKey), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

export function encryptBuffer(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(encKey), iv);
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([Buffer.from('TFv1'), iv, c.getAuthTag(), ct]);
}

export function decryptBuffer(buf) {
  if (buf.subarray(0, 4).toString() !== 'TFv1') throw new Error('Unknown file format');
  const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(encKey), buf.subarray(4, 16));
  d.setAuthTag(buf.subarray(16, 32));
  return Buffer.concat([d.update(buf.subarray(32)), d.final()]);
}

// Keyed hash (blind index) so we can detect duplicates without storing plain email/phone.
export function blindIndex(value) {
  if (!value) return null;
  return crypto.createHmac('sha256', Buffer.from(macKey)).update(String(value)).digest('hex');
}

export function normEmail(e) { return String(e || '').trim().toLowerCase(); }
export function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '66' + d.slice(1); // Thai local -> international
  return d;
}

// Password hashing: scrypt (memory-hard), per-user salt, constant-time compare.
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function verifyPassword(pw, stored) {
  try {
    const [, s, h] = stored.split('$');
    const hash = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 64, SCRYPT);
    return crypto.timingSafeEqual(hash, Buffer.from(h, 'base64'));
  } catch { return false; }
}

export function token(bytes = 32) { return crypto.randomBytes(bytes).toString('base64url'); }
export function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
