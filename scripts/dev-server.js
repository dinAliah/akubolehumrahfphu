#!/usr/bin/env node
// Local dev server with zero dependencies.
//   node scripts/dev-server.js            → real env from .env (talks to your real Supabase / Onpay)
//   node scripts/dev-server.js --mock     → fake Supabase + fake Onpay page on :4010, so you can click through the whole flow
// It serves the static files, mounts /api/*.js the way Vercel does, and applies the same
// security headers and redirects that vercel.json defines, so CSP problems show up locally.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const MOCK = process.argv.includes('--mock');

// minimal .env loader (does not override variables that are already set)
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').replace(/\s+#.*$/, '');
  }
} catch { /* no .env */ }

if (MOCK) {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    console.error('Refusing to run mock services in production.');
    process.exit(1);
  }
  Object.assign(process.env, {
    SUPABASE_URL: 'http://localhost:4010',
    SUPABASE_SERVICE_ROLE_KEY: 'dev-service-key',
    PRICE_SEN: process.env.PRICE_SEN || '4900',
    SITE_URL: `http://localhost:${PORT}`,
    IP_HASH_SALT: 'dev-salt',
    ONPAY_FORM_URL: 'http://localhost:4010/onpay/order/form/DEMO?name={name}&email={email}&phone={phone}&ref={ref}&amount={amount}',
    ONPAY_ALLOW_HTTP: '1',
    ONPAY_WEBHOOK_TOKEN: 'dev-webhook-token-0123456789abcdef',
    ADMIN_EMAILS: process.env.ADMIN_EMAILS || 'admin@example.com',
    AUTO_APPROVE_AGENTS: process.env.AUTO_APPROVE_AGENTS || '',
    GOOGLE_CLIENT_ID: 'dev-client.apps.googleusercontent.com',
    GOOGLE_TOKENINFO_URL: 'http://localhost:4010/tokeninfo',
    ACCESS_LOG_FORM_URL: 'http://localhost:4010/forms/d/e/DEMO/formResponse',
    ACCESS_LOG_ENTRIES: 'entry.11,entry.12,entry.13,entry.14,entry.15,entry.16,entry.17,entry.18,entry.19',
    ACCESS_SESSION_SECRET: 'dev-session-secret-0123456789abcdef',
  });
  const { startMock } = await import('./mock-services.js');
  startMock({ port: 4010, siteUrl: `http://localhost:${PORT}` });
}

const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const anchored = (src) => new RegExp('^' + src + '$');
const headerRules = (vercel.headers || []).map((h) => ({ re: anchored(h.source), headers: h.headers }));
const rewriteRules = (vercel.rewrites || []).map((r) => ({ re: anchored(r.source.replace(/:[a-z]+/g, '[^/]+')), to: r.destination }));
const redirectRules = (vercel.redirects || []).map((r) => ({ re: anchored(r.source), to: r.destination }));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const handlers = new Map();
async function loadApi(name) {
  if (!/^[a-z0-9-]+$/.test(name)) return null;
  const file = path.join(ROOT, 'api', `${name}.js`);
  if (!fs.existsSync(file)) return null;
  if (!handlers.has(name)) handlers.set(name, (await import(pathToFileURL(file).href)).default);
  return handlers.get(name);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { res.statusCode = 400; return res.end('Bad request'); }

  const hit = redirectRules.find((r) => r.re.test(pathname));
  if (hit) { res.statusCode = 307; res.setHeader('Location', hit.to); return res.end(); }

  for (const r of headerRules) {
    if (r.re.test(pathname)) for (const h of r.headers) res.setHeader(h.key, MOCK && h.key === 'Content-Security-Policy' ? h.value.replace('img-src ', 'img-src http://localhost:4010 ') : h.value);
  }

  if (pathname.startsWith('/api/')) {
    const fn = await loadApi(pathname.slice(5).replace(/\/$/, ''));
    if (!fn) { res.statusCode = 404; return res.end('Not found'); }
    try { return await fn(req, res); } catch (e) { console.error(e); res.statusCode = 500; return res.end('Server error'); }
  }

  if (pathname === '/') pathname = '/index.html';
  const rw = rewriteRules.find((r) => r.re.test(pathname));
  if (rw) pathname = rw.to;
  const file = path.normalize(path.join(ROOT, pathname));
  if (!file.startsWith(ROOT + path.sep) || /(^|[\\/])\./.test(path.relative(ROOT, file))) { res.statusCode = 404; return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log(`\n  Aku Boleh Umrah → http://localhost:${PORT}${MOCK ? '   (MOCK mode: fake Supabase + fake Onpay)' : ''}\n`);
});
