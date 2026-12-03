// POST /api/onpay-webhook?token=<ONPAY_WEBHOOK_TOKEN>   ← Onpay (form → Webhook)
//
// Set this URL in Onpay: Borang → (your form) → Webhook. Onpay requires an HTTP 200 reply.
// Security model:
//   • the secret token in the URL authenticates the caller (constant-time compare)
//   • nothing in the payload decides the price; we only read status / e-mail / (optional) amount
//   • idempotent: a repeated webhook never creates a second purchase or e-mail
//   • access is granted to the e-mail Onpay reports, even if no matching pending order exists
//
// Env: ONPAY_WEBHOOK_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SITE_URL, PRICE_SEN, ONPAY_MIN_SEN (optional)
import { sendJson, readRaw, safeEqual, rateLimit, clientIp, newRef } from './_lib/http.js';
import { rest, inviteUser, q } from './_lib/supabase.js';
import { parsePayload, extract, isPaidStatus } from './_lib/onpay.js';
import { cleanEmail } from './_lib/validate.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });

  const expected = process.env.ONPAY_WEBHOOK_TOKEN || '';
  if (expected.length < 24) {
    console.error('[onpay-webhook] ONPAY_WEBHOOK_TOKEN missing or too short (min 24 chars)');
    return sendJson(res, 500, { error: 'Not configured' });
  }
  const token = new URL(req.url, 'http://x').searchParams.get('token') || '';
  if (!rateLimit(`wh:${clientIp(req)}`, 60, 60_000)) return sendJson(res, 429, { error: 'Too many requests' });
  if (!safeEqual(token, expected)) return sendJson(res, 401, { error: 'Unauthorized' });

  try {
    const raw = await readRaw(req, 32 * 1024);
    const payload = parsePayload(raw, req.headers['content-type']);
    const info = extract(payload);

    if (!info.status) {
      // Tell the developer which field names arrived (names only, no personal data) so ONPAY_FIELDS can be set.
      console.error('[onpay-webhook] no status field. keys =', info.keys.join(','));
      return sendJson(res, 422, { error: 'Unrecognised payload' });
    }
    if (!isPaidStatus(info.status)) return sendJson(res, 200, { ok: true, ignored: 'not-paid' });

    const email = cleanEmail(info.email);
    if (!email) {
      console.error('[onpay-webhook] paid event without a usable e-mail. keys =', info.keys.join(','));
      return sendJson(res, 422, { error: 'No customer e-mail' });
    }

    // Idempotency: Onpay may deliver the same event more than once.
    // Same invoice + e-mail already paid → done. Without an invoice number, a paid order for this e-mail in the last hour counts as a retry.
    const paidWindow = new Date(Date.now() - 3600_000).toISOString();
    const [already] = info.invoice
      ? await rest(`orders?select=id&status=eq.paid&email=eq.${q(email)}&onpay_invoice=eq.${q(info.invoice)}&limit=1`)
      : await rest(`orders?select=id&status=eq.paid&email=eq.${q(email)}&paid_at=gte.${q(paidWindow)}&limit=1`);
    if (already) return sendJson(res, 200, { ok: true, duplicate: true });

    // Find the pending order: by our ref if Onpay echoes it, otherwise newest pending for this e-mail.
    let order = null;
    if (info.ref && /^[A-Za-z0-9_-]{16,40}$/.test(info.ref)) {
      [order] = await rest(`orders?select=*&ref=eq.${q(info.ref)}&limit=1`);
    }
    if (!order) {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      [order] = await rest(`orders?select=*&email=eq.${q(email)}&status=eq.pending&created_at=gte.${q(since)}&order=created_at.desc&limit=1`);
    }

    if (order?.status === 'paid') return sendJson(res, 200, { ok: true, duplicate: true });

    // The amount Onpay reports must cover what THIS order was priced at (agent prices differ).
    // ONPAY_MIN_SEN overrides it, e.g. when you accept coupon codes on the Onpay form.
    const minSen = parseInt(process.env.ONPAY_MIN_SEN || '0', 10) || order?.amount_sen || parseInt(process.env.PRICE_SEN || '0', 10);
    if (info.amountSen !== null && minSen > 0 && info.amountSen < minSen) {
      console.error('[onpay-webhook] amount below minimum', info.amountSen, '<', minSen);
      return sendJson(res, 200, { ok: true, ignored: 'amount-too-low' });
    }

    const paidAt = new Date().toISOString();
    if (order) {
      await rest(`orders?id=eq.${q(order.id)}`, {
        method: 'PATCH', prefer: 'return=minimal',
        body: { status: 'paid', paid_at: paidAt, onpay_invoice: info.invoice },
      });
    } else {
      // Paid on Onpay without a pending order here (e.g. they opened the Onpay link directly).
      [order] = await rest('orders', {
        method: 'POST', prefer: 'return=representation',
        body: {
          ref: newRef(), email, name: String(payload.name ?? payload.customer?.name ?? '').slice(0, 80) || null,
          amount_sen: info.amountSen ?? parseInt(process.env.PRICE_SEN || '0', 10), currency: 'MYR',
          status: 'paid', paid_at: paidAt, onpay_invoice: info.invoice,
        },
      });
    }

    // Grant access (unique on order_id → safe to repeat).
    await rest('purchases?on_conflict=order_id', {
      method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
      body: { order_id: order.id, email, status: 'paid', amount_sen: order.amount_sen, currency: 'MYR' },
    });

    // Send the "set your password" e-mail. A failure here must not make Onpay retry the whole webhook.
    try {
      const base = (process.env.SITE_URL || '').replace(/\/$/, '');
      await inviteUser({ email, name: order.name || email.split('@')[0], redirectTo: base ? `${base}/set-password.html` : undefined });
    } catch (e) {
      console.error('[onpay-webhook] invite failed (purchase is saved; user can use "Lupa kata laluan"):', e.message);
    }

    return sendJson(res, 200, { ok: true });
  } catch (e) {
    console.error('[onpay-webhook]', e.message, e.detail ? JSON.stringify(e.detail).slice(0, 300) : '');
    if (e.status === 413) return sendJson(res, 413, { error: 'Payload too large' });
    return sendJson(res, 500, { error: 'Server error' });
  }
}
