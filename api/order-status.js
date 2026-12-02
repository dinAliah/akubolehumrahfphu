// GET /api/order-status?ref=<ref>  →  { status: 'pending' | 'paid' }
// The ref is a 128-bit random value only the buyer's browser knows. Nothing personal is returned.
import { sendJson, rateLimit, clientIp } from './_lib/http.js';
import { rest, q } from './_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  if (!rateLimit(`status:${clientIp(req)}`, 40, 60_000)) return sendJson(res, 429, { error: 'Too many requests' });

  const ref = new URL(req.url, 'http://x').searchParams.get('ref') || '';
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(ref)) return sendJson(res, 400, { error: 'Invalid ref' });

  try {
    const [o] = await rest(`orders?select=status&ref=eq.${q(ref)}&limit=1`);
    if (!o) return sendJson(res, 404, { error: 'Not found' });
    return sendJson(res, 200, { status: o.status === 'paid' ? 'paid' : 'pending' });
  } catch (e) {
    console.error('[order-status]', e.message);
    return sendJson(res, 500, { error: 'Server error' });
  }
}
