import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { config } from './config.js';
import './db.js';
import { sessionMiddleware } from './auth.js';
import { api } from './routes/api.js';
import { publicRouter } from './routes/public.js';
import { startScheduler } from './services/jobs.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);

// Security headers: strict CSP (no inline scripts, no third-party code), no framing, no sniffing.
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'self'"],
      'connect-src': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'base-uri': ["'none'"],
      'object-src': ["'none'"],
      ...(config.secureCookies ? { 'upgrade-insecure-requests': [] } : {}),
    },
  },
  hsts: config.secureCookies ? { maxAge: 31536000, includeSubDomains: true } : false,
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'no-referrer' },
}));
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});

app.use(sessionMiddleware);
app.use('/api/public', publicRouter);
app.use('/api', api);

const pub = path.join(config.root, 'public');
app.get(['/apply', '/apply/:slug'], (req, res) => res.sendFile(path.join(pub, 'apply.html')));
app.use(express.static(pub, { index: 'index.html', dotfiles: 'deny', maxAge: 0 }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Errors: friendly message to the user, no stack traces or internals leaked.
app.use((err, req, res, next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
});

app.listen(config.port, config.host, () => {
  console.log(`\n  Hiring Desk is running\n  Staff app:        ${config.publicUrl}\n  Application link: ${config.publicUrl}/apply\n`);
  startScheduler();
});
