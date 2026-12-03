// Onpay.my adapter.
//
// ⚠ Onpay.my does not publish its API/webhook format openly, so everything that depends on
//   Onpay's exact wording is isolated here and configurable through env vars:
//     ONPAY_FORM_URL        your product form URL with {name} {email} {phone} {ref} {amount} placeholders
//     ONPAY_FORMS           optional JSON {"4900":"<form url>","5900":"<form url>"}: one Onpay form per allowed price,
//                           for when an Onpay form cannot take the amount from the URL (agents may then only pick these prices)
//     ONPAY_ALLOWED_HOSTS   hosts we may redirect to (default "onpay.my", subdomains included)
//     ONPAY_FIELDS          JSON, overrides the field names read from the webhook payload
//     ONPAY_PAID_STATUSES   comma list of status values that mean "paid"
//   Confirm these against one real test payment (see README, "Sahkan dengan Onpay").

const enc = encodeURIComponent;

export function allowedHosts() {
  return (process.env.ONPAY_ALLOWED_HOSTS || 'onpay.my')
    .split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}

export function hostAllowed(host) {
  host = host.toLowerCase();
  return allowedHosts().some((h) => host === h || host.endsWith('.' + h));
}

function tiers() {
  try {
    const o = process.env.ONPAY_FORMS ? JSON.parse(process.env.ONPAY_FORMS) : null;
    return o && typeof o === 'object' && Object.keys(o).length ? o : null;
  } catch { return null; }
}

/** null = any price between the platform min and max; otherwise the list of prices (sen) agents may choose. */
export function allowedPrices() {
  const t = tiers();
  return t ? Object.keys(t).map(Number).filter(Number.isInteger).sort((a, b) => a - b) : null;
}

/** Builds the Onpay form URL (prefilled), or throws if it is not configured / not allowed. */
export function buildPaymentUrl({ name, email, phone, ref, amountSen }) {
  const t = tiers();
  const tpl = t ? t[String(amountSen)] : process.env.ONPAY_FORM_URL;
  if (!tpl) throw Object.assign(new Error('ONPAY_FORM_URL missing (or no form for this price)'), { status: 500 });
  const filled = tpl
    .replaceAll('{name}', enc(name))
    .replaceAll('{email}', enc(email))
    .replaceAll('{phone}', enc(phone))
    .replaceAll('{phone_local}', enc(phone.replace(/^\+60/, '0')))
    .replaceAll('{ref}', enc(ref))
    .replaceAll('{amount_sen}', String(amountSen))
    .replaceAll('{amount}', (amountSen / 100).toFixed(2));
  let u;
  try { u = new URL(filled); } catch { throw Object.assign(new Error('ONPAY_FORM_URL invalid'), { status: 500 }); }
  const localDev = process.env.ONPAY_ALLOW_HTTP === '1' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  if (!localDev && (u.protocol !== 'https:' || !hostAllowed(u.hostname))) {
    throw Object.assign(new Error('ONPAY_FORM_URL host not allowed'), { status: 500 });
  }
  return u.toString();
}

// ── webhook payload reading ────────────────────────────────────────────────
const DEFAULT_FIELDS = {
  status: ['status', 'payment_status', 'transaction_status', 'order_status'],
  email: ['email', 'customer.email', 'customer_email', 'buyer.email'],
  amount: ['total', 'amount', 'grand_total', 'total_amount', 'jumlah'],
  invoice: ['invoice_no', 'invoice', 'invoice_number', 'order_id', 'sales_number', 'id'],
  ref: ['ref', 'reference', 'custom', 'extra', 'notes', 'order_ref'],
};

function fieldMap() {
  try {
    const o = process.env.ONPAY_FIELDS ? JSON.parse(process.env.ONPAY_FIELDS) : {};
    return Object.fromEntries(Object.entries(DEFAULT_FIELDS).map(([k, v]) => [k, o[k] ? [].concat(o[k]) : v]));
  } catch {
    return DEFAULT_FIELDS;
  }
}

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key.toLowerCase()] = v;
  }
  return out;
}

export function parsePayload(raw, contentType = '') {
  const text = raw.toString('utf8');
  if (/json/i.test(contentType) || text.trim().startsWith('{')) return JSON.parse(text);
  return Object.fromEntries(new URLSearchParams(text));
}

/** Pulls the few fields we need out of whatever shape Onpay sends. Never trusts them for pricing. */
export function extract(payload) {
  const flat = flatten(payload);
  const map = fieldMap();
  const pick = (names) => {
    for (const n of names) {
      const v = flat[n.toLowerCase()];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return null;
  };
  const amountRaw = pick(map.amount);
  const amount = amountRaw && /^[\d.,]+$/.test(amountRaw) ? Math.round(parseFloat(amountRaw.replace(/,/g, '')) * 100) : null;
  return {
    status: pick(map.status),
    email: pick(map.email)?.toLowerCase() ?? null,
    amountSen: Number.isFinite(amount) ? amount : null,
    invoice: pick(map.invoice),
    ref: pick(map.ref),
    keys: Object.keys(flat), // for diagnostics: names only, never values
  };
}

export function isPaidStatus(status) {
  const paid = (process.env.ONPAY_PAID_STATUSES || 'confirmed,paid,success,successful,completed,disahkan,berjaya')
    .split(',').map((s) => s.trim().toLowerCase());
  return paid.includes(String(status).toLowerCase());
}
