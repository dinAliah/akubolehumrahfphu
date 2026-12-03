// POST /api/log-akses   { credential }  → first sign-in with Google: verified, logged, returns a signed 30-day session token
//                       { token }       → returning visitor: token checked, logged
//                       (+ page, ref, tz)
//
// Every sign-in/visit becomes one row in a Google Sheet, via a Google Form that is linked to the sheet.
// The Google ID token is verified by Google itself (tokeninfo) and must be issued for OUR client ID.
// The IP address is stored only as a short salted hash. Logging failures never block the visitor.
//
// Env: GOOGLE_CLIENT_ID, ACCESS_LOG_FORM_URL (…/formResponse), ACCESS_LOG_ENTRIES (entry.N,entry.N,… in FIELDS order),
//      ACCESS_SESSION_SECRET (≥16 random chars; falls back to IP_HASH_SALT), IP_HASH_SALT
import crypto from 'node:crypto';
import { sendJson, readJson, isSameOrigin, clientIp, hashIp, rateLimit, safeEqual } from './_lib/http.js';

// Order of the columns/questions in the Google Form (after the automatic Timestamp column).
const FIELDS = ['jenis', 'emel', 'nama', 'domain', 'halaman', 'perujuk', 'lokasi', 'peranti', 'ip'];

const SESSION_MS = 30 * 24 * 3600 * 1000;
const DEV = !process.env.VERCEL && process.env.NODE_ENV !== 'production'; // test overrides are ignored on Vercel
const TOKENINFO = (DEV && process.env.GOOGLE_TOKENINFO_URL) || 'https://oauth2.googleapis.com/tokeninfo';

const secret = () => {
  const s = process.env.ACCESS_SESSION_SECRET || process.env.IP_HASH_SALT || '';
  return s.length >= 16 ? s : '';
};
const mac = (b64) => crypto.createHmac('sha256', secret()).update(b64).digest('base64url');

function sign(payload) {
  if (!secret()) return '';
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${b}.${mac(b)}`;
}

function verifyToken(tok) {
  if (!secret() || typeof tok !== 'string' || tok.length > 1024) return null;
  const [b, sig, extra] = tok.split('.');
  if (!b || !sig || extra !== undefined || !safeEqual(sig, mac(b))) return null;
  try {
    const p = JSON.parse(Buffer.from(b, 'base64url').toString('utf8'));
    return p && p.exp > Date.now() && typeof p.e === 'string' ? p : null;
  } catch { return null; }
}

async function verifyGoogle(credential) {
  const want = process.env.GOOGLE_CLIENT_ID || '';
  if (!want) throw Object.assign(new Error('GOOGLE_CLIENT_ID not set'), { status: 500 });
  if (typeof credential !== 'string' || credential.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential)) {
    throw Object.assign(new Error('bad credential'), { status: 401 });
  }
  const r = await fetch(`${TOKENINFO}?id_token=${encodeURIComponent(credential)}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error('google rejected token'), { status: 401 });
  const j = await r.json();
  const issOk = j.iss === 'accounts.google.com' || j.iss === 'https://accounts.google.com';
  const verified = j.email_verified === true || j.email_verified === 'true';
  if (j.aud !== want || !issOk || !verified || !j.email || !(Number(j.exp) * 1000 > Date.now())) {
    throw Object.assign(new Error('token not for this site'), { status: 401 });
  }
  return { email: String(j.email).toLowerCase(), name: String(j.name || '').slice(0, 120) };
}

// Plain text only, capped, and never starting with a spreadsheet formula character.
const clean = (v, n = 200) => {
  let s = String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return s;
};

function device(ua = '') {
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux|CrOS/.test(ua) ? 'Linux' : 'Lain-lain';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Lain-lain';
  const kind = /Mobi|Android|iPhone|iPod/.test(ua) ? 'mudah alih' : /iPad|Tablet/.test(ua) ? 'tablet' : 'desktop';
  return `${os} · ${br} · ${kind}`;
}

function place(req) {
  const h = (k) => { try { return decodeURIComponent(String(req.headers[k] || '')); } catch { return ''; } };
  return [h('x-vercel-ip-city'), h('x-vercel-ip-country')].filter(Boolean).join(', ');
}

async function writeRow(values) {
  const url = process.env.ACCESS_LOG_FORM_URL || '';
  const entries = (process.env.ACCESS_LOG_ENTRIES || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!url || entries.length !== FIELDS.length) { console.error('[log-akses] ACCESS_LOG_FORM_URL / ACCESS_LOG_ENTRIES not configured'); return false; }
  const u = new URL(url);
  const ok = (u.protocol === 'https:' && u.hostname === 'docs.google.com' && u.pathname.startsWith('/forms/')) || (DEV && u.hostname === 'localhost');
  if (!ok) { console.error('[log-akses] ACCESS_LOG_FORM_URL must be a docs.google.com form'); return false; }
  const body = new URLSearchParams();
  entries.forEach((k, i) => body.set(k, values[FIELDS[i]]));
  const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual', signal: AbortSignal.timeout(7000) });
  if (r.status >= 400) { console.error('[log-akses] form answered', r.status); return false; }
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan tidak dibenarkan.' });

  const ip = clientIp(req);
  if (!rateLimit(`akses:${ip}`, 40, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'Terlalu banyak percubaan.' }, { 'Retry-After': '600' });

  try {
    const body = await readJson(req, 8192);
    let who; let kind; let issued = null;

    if (body.credential !== undefined) {
      who = await verifyGoogle(body.credential);
      kind = 'Log masuk';
      const exp = Date.now() + SESSION_MS;
      const token = sign({ e: who.email, n: who.name, exp });
      if (token) issued = { token, exp };
    } else if (body.token !== undefined) {
      const p = verifyToken(body.token);
      if (!p) return sendJson(res, 401, { error: 'Sesi tamat. Sila log masuk semula.' });
      who = { email: p.e, name: p.n || '' };
      kind = 'Kunjungan semula';
    } else {
      return sendJson(res, 400, { error: 'Permintaan tidak sah.' });
    }

    const page = typeof body.page === 'string' && body.page.startsWith('/') ? body.page : '/';
    const values = {
      jenis: kind,
      emel: clean(who.email),
      nama: clean(who.name),
      domain: clean(req.headers.host, 100),
      halaman: clean(page),
      perujuk: clean(body.ref),
      lokasi: clean(`${place(req)}${typeof body.tz === 'string' && body.tz.length < 60 ? ` (${body.tz})` : ''}`),
      peranti: clean(device(String(req.headers['user-agent'] || ''))),
      ip: hashIp(ip).slice(0, 12),
    };

    let logged = false;
    try { logged = await writeRow(values); } catch (e) { console.error('[log-akses] write failed:', e.message); }

    return sendJson(res, 200, { ok: true, logged, email: who.email, name: who.name, ...(issued || {}) });
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error('[log-akses]', e.message);
    return sendJson(res, status, { error: status === 401 ? 'Log masuk Google tidak sah.' : status >= 500 ? 'Ralat pelayan.' : 'Permintaan tidak sah.' });
  }
}
