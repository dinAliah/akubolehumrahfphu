// Small, dependency-free HTTP helpers shared by the serverless functions.
// Files starting with "_" inside /api are NOT deployed as routes by Vercel.
import crypto from 'node:crypto';

export function sendJson(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

/** Reads the raw body with a hard size cap (default 4 KB). */
export function readRaw(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      if (tooBig) return;
      size += c.length;
      if (size > limit) {
        tooBig = true;
        chunks.length = 0;
        req.resume(); // discard the rest so we can still answer with a clean 413
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => { if (!tooBig) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

export async function readJson(req, limit = 4096) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) {
    throw Object.assign(new Error('Unsupported content type'), { status: 415 });
  }
  const raw = await readRaw(req, limit);
  try {
    const data = JSON.parse(raw.toString('utf8'));
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('bad');
    return data;
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

/** Browsers always send Origin on cross-site and fetch() POSTs. It must match our own host. */
export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const o = new URL(origin);
    if (o.host === req.headers.host) return true;
    if (process.env.SITE_URL && o.origin === new URL(process.env.SITE_URL).origin) return true;
  } catch { /* fall through */ }
  return false;
}

export function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xff || req.socket?.remoteAddress || 'unknown';
}

/** We store a salted hash of the IP, never the IP itself. */
export function hashIp(ip) {
  const salt = process.env.IP_HASH_SALT || '';
  return crypto.createHash('sha256').update(salt + '|' + ip).digest('hex').slice(0, 32);
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  if (x.length !== y.length) {
    crypto.timingSafeEqual(x, x); // keep timing roughly constant
    return false;
  }
  return crypto.timingSafeEqual(x, y);
}

// ── best-effort in-memory rate limit (per warm serverless instance) ──────────
// The DB-based per-email limit in checkout.js is the one that holds across instances.
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.reset <= now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= max;
}

export const newRef = () => crypto.randomBytes(16).toString('base64url'); // 128-bit, unguessable
