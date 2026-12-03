// GET /api/shop?slug=<agent slug>  →  the agent's PUBLISHED storefront content (public, cacheable).
// Nothing private is returned (no ids, no user data). Suspended or unpublished agents answer 404.
import { sendJson, rateLimit, clientIp } from './_lib/http.js';
import { loadStore } from './_lib/shop.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  if (!rateLimit(`shop:${clientIp(req)}`, 120, 60_000)) return sendJson(res, 429, { error: 'Too many requests' });
  try {
    const slug = new URL(req.url, 'http://x').searchParams.get('slug') || '';
    const store = await loadStore(slug);
    if (!store) return sendJson(res, 404, { error: 'Not found' }, { 'Cache-Control': 'public, s-maxage=15' });
    return sendJson(res, 200, { slug, page: store.page }, { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' });
  } catch (e) {
    console.error('[shop]', e.message);
    return sendJson(res, 500, { error: 'Server error' });
  }
}
