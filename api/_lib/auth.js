// Verifies a Supabase access token by asking Supabase itself (signature + expiry are checked there).
import { safeEqual } from './http.js';

export async function requireUser(req) {
  const m = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/.exec(String(req.headers.authorization || ''));
  if (!m) throw Object.assign(new Error('no token'), { status: 401 });
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const r = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${m[1]}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Object.assign(new Error('bad token'), { status: 401 });
  const u = await r.json();
  if (!u?.id || !u.email) throw Object.assign(new Error('bad token'), { status: 401 });
  if (!(u.email_confirmed_at || u.confirmed_at)) throw Object.assign(new Error('email not confirmed'), { status: 403 });
  return { id: u.id, email: String(u.email).toLowerCase() };
}

export function isAdmin(user) {
  return (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)
    .some((e) => safeEqual(e, user.email));
}
