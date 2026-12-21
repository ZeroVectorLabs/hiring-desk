// Public endpoints used by the candidate application page. No login.
// Candidates can only submit; they can never list or read any data.
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { encryptBuffer } from '../crypto.js';
import { openJobsPublic, getJobBySlug, createCandidate, publicSettings } from '../repo.js';
import { detectType, virusScan } from '../services/scan.js';
import { audit } from '../auth.js';
import { str, intOrNull, dateOrNull, SOURCES, EXPERIENCE, HttpError } from '../util.js';

export const publicRouter = express.Router();

// Simple in-memory rate limit: max 8 applications per IP per hour.
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const list = (hits.get(req.ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= 8) return next(new HttpError(429, 'Too many applications from this connection. Please try again later.'));
  list.push(now); hits.set(req.ip, list);
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1, fields: 20, fieldSize: 4000 },
});

publicRouter.get('/info', (req, res) => {
  const s = publicSettings();
  res.json({ company_name: s.company_name, consent_text: s.consent_text, consent_version: s.consent_version,
    jobs: openJobsPublic(), sources: SOURCES, experience: EXPERIENCE, max_upload_mb: config.maxUploadMb });
});

publicRouter.post('/apply', rateLimit, upload.single('cv'), async (req, res, next) => {
  try {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // honeypot: bots fill hidden fields
    const job = getJobBySlug(str(b.job, 60));
    if (!job || job.status !== 'open') throw new HttpError(400, 'This job is no longer open.');
    const d = {
      job_id: job.id,
      full_name: str(b.full_name, 120),
      phone: str(b.phone, 30),
      email: str(b.email, 160),
      experience: str(b.experience, 40),
      expected_salary: intOrNull(b.expected_salary, 0, 10_000_000),
      earliest_start: dateOrNull(str(b.earliest_start, 10)),
      source: str(b.source, 20),
    };
    if (d.full_name.length < 2) throw new HttpError(400, 'Please enter your full name.');
    if (!/^[+\d][\d\s\-()]{6,}$/.test(d.phone)) throw new HttpError(400, 'Please enter a valid phone number.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) throw new HttpError(400, 'Please enter a valid email address.');
    if (!EXPERIENCE.includes(d.experience)) throw new HttpError(400, 'Please choose your years of experience.');
    if (!SOURCES.includes(d.source)) throw new HttpError(400, 'Please tell us how you heard about the job.');
    if (b.consent !== 'yes') throw new HttpError(400, 'Please tick the consent box to apply.');
    if (b.consent_version !== publicSettings().consent_version) throw new HttpError(409, 'The consent text has changed. Please reload the page.');
    if (!req.file) throw new HttpError(400, 'Please attach your CV (PDF or Word).');

    const type = detectType(req.file.buffer, req.file.originalname);
    if (!type) throw new HttpError(400, 'Your CV must be a PDF or Word file (.pdf, .doc, .docx).');
    const scan = type.risky ? 'flagged' : await virusScan(req.file.buffer);
    if (scan === 'infected') { audit(req, 'apply.rejected_infected', 'job', job.id); throw new HttpError(400, 'We could not accept this file. Please upload a different copy of your CV.'); }

    // Random server-side name; encrypted at rest; stored outside the web root.
    const fileId = crypto.randomUUID() + '.bin';
    fs.writeFileSync(path.join(config.cvDir, fileId), encryptBuffer(req.file.buffer), { mode: 0o600 });

    const r = createCandidate({ ...d, cv_file: fileId, cv_name: str(req.file.originalname, 120), cv_mime: type.mime, cv_size: req.file.size,
      cv_scan: scan, consent_version: b.consent_version });
    req.user = null;
    audit(req, 'candidate.applied', 'candidate', r.id, { job: job.title, duplicate: r.duplicate });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'LIMIT_FILE_SIZE') return next(new HttpError(400, `Your CV is too large (max ${config.maxUploadMb} MB).`));
    next(e);
  }
});
