// POST /api/webhook  ← Stripe (event: checkout.session.completed)
// Verifies the signature, then records the purchase in Supabase with the service-role key.
// Env: STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import crypto from 'node:crypto';

const raw = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

function verify(payload, header, secret) {
  const parts = Object.fromEntries((header || '').split(',').map((p) => p.split('=')));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false; // replay window
  const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${payload}`).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

  const payload = (await raw(req)).toString('utf8');
  if (!verify(payload, req.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET)) {
    return res.status(400).send('Invalid signature');
  }

  const event = JSON.parse(payload);
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object;
    if (s.payment_status === 'paid' && s.client_reference_id) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/purchases?on_conflict=stripe_session_id`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=ignore-duplicates',
        },
        body: JSON.stringify({
          user_id: s.client_reference_id,
          stripe_session_id: s.id,
          amount_sen: s.amount_total,
          currency: s.currency,
          status: 'paid',
        }),
      });
      if (!r.ok) return res.status(500).send('DB write failed'); // Stripe will retry
    }
  }
  return res.status(200).json({ received: true });
}
