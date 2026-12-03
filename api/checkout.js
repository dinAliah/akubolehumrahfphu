// POST /api/checkout   { name, email, phone, website, agent? }  →  { redirectUrl, ref }
//
// 1. validates the customer details (server-side, authoritative)
// 2. records a PENDING order in Supabase with the price taken from env, or from the agent's PUBLISHED page (never from the browser)
// 3. returns the Onpay form URL, prefilled, so the customer lands straight on Onpay's payment step
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PRICE_SEN, ONPAY_FORM_URL, SITE_URL, IP_HASH_SALT
import { sendJson, readJson, isSameOrigin, clientIp, hashIp, rateLimit, newRef } from './_lib/http.js';
import { validateCustomer } from './_lib/validate.js';
import { rest, q } from './_lib/supabase.js';
import { buildPaymentUrl } from './_lib/onpay.js';
import { loadStore } from './_lib/shop.js';

const MAX_PENDING_PER_EMAIL_PER_HOUR = 5;

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan tidak dibenarkan.' });

  const ip = clientIp(req);
  if (!rateLimit(`checkout:${ip}`, 10, 10 * 60 * 1000)) {
    return sendJson(res, 429, { error: 'Terlalu banyak percubaan. Sila cuba lagi sebentar lagi.' }, { 'Retry-After': '600' });
  }

  try {
    const body = await readJson(req);

    // Honeypot: real users never see or fill this field.
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      return sendJson(res, 400, { error: 'Permintaan tidak sah.' });
    }

    const { value, errors } = validateCustomer(body);
    if (errors) return sendJson(res, 422, { error: 'Sila semak maklumat anda.', fields: errors });

    const base = parseInt(process.env.PRICE_SEN || '', 10);
    if (!Number.isInteger(base) || base < 100) throw Object.assign(new Error('PRICE_SEN invalid'), { status: 500 });

    // Reseller storefront: price and attribution come from the published page in the database, not from the request.
    let price = base;
    let agentId = null;
    if (body.agent !== undefined && body.agent !== null && body.agent !== '') {
      const store = await loadStore(body.agent);
      if (!store) return sendJson(res, 404, { error: 'Halaman ejen ini tidak aktif. Sila buka semula pautan daripada ejen anda.' });
      price = store.page.price_sen;
      agentId = store.agent.id;
      if (!Number.isInteger(price) || price < base) throw Object.assign(new Error('agent price invalid'), { status: 500 });
    }

    // Per-email throttle that holds across serverless instances.
    const since = new Date(Date.now() - 3600_000).toISOString();
    const recent = await rest(`orders?select=id&email=eq.${q(value.email)}&status=eq.pending&created_at=gte.${q(since)}&limit=${MAX_PENDING_PER_EMAIL_PER_HOUR}`);
    if (recent.length >= MAX_PENDING_PER_EMAIL_PER_HOUR) {
      return sendJson(res, 429, { error: 'Terlalu banyak percubaan untuk emel ini. Sila cuba sejam lagi atau hubungi kami.' });
    }

    const ref = newRef();
    const redirectUrl = buildPaymentUrl({ ...value, ref, amountSen: price }); // throws if misconfigured, before we write anything

    await rest('orders', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        ref,
        email: value.email,
        name: value.name,
        phone: value.phone,
        amount_sen: price,
        base_sen: base,
        agent_id: agentId,
        currency: 'MYR',
        status: 'pending',
        ip_hash: hashIp(ip),
      },
    });

    return sendJson(res, 200, { redirectUrl, ref });
  } catch (e) {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status >= 500) console.error('[checkout]', e.message, e.detail ? JSON.stringify(e.detail).slice(0, 300) : '');
    const msg = status === 500
      ? 'Maaf, sistem pembayaran tidak dapat dimulakan. Sila cuba sebentar lagi atau hubungi kami.'
      : 'Permintaan tidak sah.';
    return sendJson(res, status, { error: msg });
  }
}
