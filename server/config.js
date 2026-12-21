// Central configuration. Values come from environment variables (.env) with safe defaults.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (no extra dependency)
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const dataDir = path.resolve(root, process.env.DATA_DIR || 'data');
fs.mkdirSync(path.join(dataDir, 'cv'), { recursive: true, mode: 0o700 });

// Master key for encryption at rest (AES-256-GCM). Prefer an env var / secret manager.
// For local use we generate one on first run and store it with owner-only permissions.
function loadMasterKey() {
  if (process.env.MASTER_KEY) {
    const k = Buffer.from(process.env.MASTER_KEY, 'base64');
    if (k.length !== 32) throw new Error('MASTER_KEY must be 32 bytes, base64 encoded');
    return k;
  }
  const keyFile = path.join(dataDir, '.master.key');
  if (!fs.existsSync(keyFile)) {
    fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
    console.warn('[security] Generated a new local encryption key at', keyFile, '- back it up securely. Without it, stored data cannot be read.');
  }
  return Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64');
}

export const config = {
  root,
  dataDir,
  cvDir: path.join(dataDir, 'cv'),
  dbFile: path.join(dataDir, 'recruitment.db'),
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '127.0.0.1', // local only by default
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, ''),
  secureCookies: process.env.SECURE_COOKIES === 'true' || (process.env.PUBLIC_URL || '').startsWith('https://'),
  masterKey: loadMasterKey(),
  sessionIdleMinutes: Number(process.env.SESSION_IDLE_MINUTES || 30),
  sessionMaxHours: Number(process.env.SESSION_MAX_HOURS || 8),
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 10),
  clamscanPath: process.env.CLAMSCAN_PATH || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '',
  },
  teamsWebhook: process.env.TEAMS_WEBHOOK_URL || '',
  timezone: process.env.TZ_NAME || 'Asia/Bangkok',
};
