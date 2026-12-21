// Upload safety: file type is checked by its content (magic bytes), not by its name.
// If ClamAV is installed (CLAMSCAN_PATH), every CV is virus-scanned before it is stored.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';

const ALLOWED = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4b, 0x03, 0x04] }, // ZIP
  doc: { mime: 'application/msword', magic: [0xd0, 0xcf, 0x11, 0xe0] }, // OLE
};

export function detectType(buf, originalName) {
  const ext = path.extname(originalName || '').slice(1).toLowerCase();
  const t = ALLOWED[ext];
  if (!t) return null;
  if (!t.magic.every((b, i) => buf[i] === b)) return null;
  if (ext === 'docx' && !buf.includes(Buffer.from('word/'))) return null; // ZIP must be a Word document
  if (ext === 'pdf' && /\/JavaScript|\/JS\s|\/Launch|\/EmbeddedFile/.test(buf.toString('latin1'))) return { ...t, ext, risky: true };
  return { ...t, ext };
}

export function virusScan(buf) {
  return new Promise((resolve) => {
    if (!config.clamscanPath) return resolve('unscanned');
    const tmp = path.join(os.tmpdir(), 'tf-' + crypto.randomBytes(8).toString('hex'));
    fs.writeFileSync(tmp, buf, { mode: 0o600 });
    execFile(config.clamscanPath, ['--no-summary', tmp], { timeout: 60000 }, (err) => {
      fs.rmSync(tmp, { force: true });
      if (!err) return resolve('clean');
      resolve(err.code === 1 ? 'infected' : 'unscanned');
    });
  });
}
