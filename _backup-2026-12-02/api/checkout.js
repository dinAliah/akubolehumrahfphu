// POST /api/checkout  → { url }  (Stripe Checkout, MYR)
// Requires header:  Authorization: Bearer <supabase access token>
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, STRIPE_SECRET_KEY, PRICE_SEN (e.g. 4900), SITE_URL

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { SUPABASE_URL, SUPABASE_ANON_KEY, STRIPE_SECRET_KEY, PRICE_SEN, SITE_URL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !STRIPE_SECRET_KEY || !PRICE_SEN) {
    return res.status(500).json({ error: 'Server belum dikonfigurasi (env vars).' });
  }

  // 1) Identify the buyer from their Supabase session token
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Sila log masuk.' });
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
  });
  if (!who.ok) return res.status(401).json({ error: 'Sesi tidak sah. Sila log masuk semula.' });
  const user = await who.json();

  // 2) Create the Checkout Session. The amount is fixed server-side, never trusted from the browser.
  const base = (SITE_URL || `https://${req.headers.host}`).replace(/\/$/, '');
  const body = new URLSearchParams({
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'myr',
    'line_items[0][price_data][unit_amount]': String(parseInt(PRICE_SEN, 10)),
    'line_items[0][price_data][product_data][name]': 'Aku Boleh Umrah: eBook + Audio + Video',
    client_reference_id: user.id,
    customer_email: user.email,
    success_url: `${base}/app.html#/dashboard?paid=1`,
    cancel_url: `${base}/#harga`,
  });

  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const s = await r.json();
  if (!r.ok) return res.status(502).json({ error: s.error?.message || 'Stripe error' });
  return res.status(200).json({ url: s.url });
}
