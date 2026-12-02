// Minimal Supabase REST/Auth client using the SERVICE ROLE key (server only, never sent to browsers).

function env() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) throw Object.assign(new Error('Supabase env missing'), { status: 500 });
  return { url, key };
}

export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const { url, key } = env();
  const r = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!r.ok) throw Object.assign(new Error(`Supabase ${method} ${path.split('?')[0]} → ${r.status}`), { status: 502, detail: data });
  return data;
}

/**
 * Sends the "set your password" invitation e-mail (creates the auth user if needed).
 * Returns 'invited' | 'exists'. An existing user is not an error: access is granted by e-mail.
 */
export async function inviteUser({ email, name, redirectTo }) {
  const { url, key } = env();
  const q = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
  const r = await fetch(`${url}/auth/v1/invite${q}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, data: { full_name: name } }),
    signal: AbortSignal.timeout(8000),
  });
  if (r.ok) return 'invited';
  if (r.status === 422 || r.status === 409) return 'exists';
  throw Object.assign(new Error(`Supabase invite → ${r.status}`), { status: 502 });
}

export const q = encodeURIComponent;
