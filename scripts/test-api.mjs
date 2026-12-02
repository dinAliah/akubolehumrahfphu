// Automated checks for the checkout/webhook/security behaviour. Run:  npm test
// Starts the dev server in --mock mode on a spare port, runs the checks, then stops it.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3111;
const BASE = `http://localhost:${PORT}`;
const MOCK = 'http://localhost:4010';
const TOKEN = 'dev-webhook-token-0123456789abcdef';

const srv = spawn(process.execPath, ['scripts/dev-server.js', '--mock'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const stop = () => srv.kill();
process.on('exit', stop);

async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/privasi.html')).ok && (await fetch(MOCK + '/_state')).status) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

let ipN = 0;
const freshIp = () => `10.0.${Math.floor(++ipN / 250)}.${ipN % 250}`;
const good = (o = {}) => ({ name: 'Ahmad Bin Ali', email: `t${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '012-345 6789', website: '', ...o });
const post = (body, { origin = BASE, ip = freshIp(), type = 'application/json', raw } = {}) =>
  fetch(BASE + '/api/checkout', {
    method: 'POST',
    headers: { 'Content-Type': type, ...(origin ? { Origin: origin } : {}), 'X-Forwarded-For': ip },
    body: raw ?? JSON.stringify(body),
  });
const hook = (payload, token = TOKEN) =>
  fetch(`${BASE}/api/onpay-webhook${token === null ? '' : `?token=${token}`}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': freshIp() }, body: JSON.stringify(payload),
  });
const state = async () => (await fetch(MOCK + '/_state')).json();

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '\n     ', e.message); }
}

await waitUp();
await fetch(MOCK + '/_reset');
console.log('\nCheckout');

await t('rejects requests without an Origin header (403)', async () => assert.equal((await post(good(), { origin: null })).status, 403));
await t('rejects a foreign Origin (403)', async () => assert.equal((await post(good(), { origin: 'https://evil.example' })).status, 403));
await t('rejects non-JSON content type (415 → generic error)', async () => assert.ok([415].includes((await post(null, { type: 'text/plain', raw: 'x=1' })).status)));
await t('rejects oversized body', async () => assert.ok((await post(null, { raw: JSON.stringify({ name: 'a'.repeat(9000) }) })).status === 413));
await t('rejects the honeypot field', async () => assert.equal((await post(good({ website: 'http://spam' }))).status, 400));
await t('validates fields (422 with per-field messages)', async () => {
  const r = await post({ name: '<script>', email: 'nope', phone: '123', website: '' });
  assert.equal(r.status, 422);
  const j = await r.json();
  assert.ok(j.fields.name && j.fields.email && j.fields.phone);
});
await t('accepts a valid order, ignores any client-supplied price, returns an https/Onpay URL with encoded values', async () => {
  const body = good({ name: "Nur Aisyah Binti O'Brien", amount: 1, price: 1, amount_sen: 1 });
  const r = await post(body);
  assert.equal(r.status, 200);
  const j = await r.json();
  const u = new URL(j.redirectUrl);
  assert.equal(u.searchParams.get('email'), body.email);
  assert.equal(u.searchParams.get('phone'), '+60123456789');
  assert.equal(u.searchParams.get('name'), body.name);
  assert.match(j.ref, /^[A-Za-z0-9_-]{20,}$/);
  const o = (await state()).orders.find((x) => x.ref === j.ref);
  assert.equal(o.amount_sen, 4900);
  assert.equal(o.status, 'pending');
  assert.match(o.ip_hash, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(o).includes('10.0.'), 'raw IP must not be stored');
});
await t('IP rate limit: 11th request from one IP is 429', async () => {
  const ip = freshIp();
  let last;
  for (let i = 0; i < 11; i++) last = await post({ name: 'x', email: 'bad', phone: '1' }, { ip });
  assert.equal(last.status, 429);
});
await t('per-email limit: 6th pending order for one e-mail is 429', async () => {
  const email = `limit${Date.now()}@example.com`;
  let last;
  for (let i = 0; i < 6; i++) last = await post(good({ email }));
  assert.equal(last.status, 429);
});

console.log('\nWebhook');
const email = `buyer${Date.now()}@example.com`;
let ref;
await t('setup: create pending order', async () => { const r = await post(good({ email })); ref = (await r.json()).ref; assert.ok(ref); });
await t('no token → 401', async () => assert.equal((await hook({ status: 'confirmed', email }, null)).status, 401));
await t('wrong token → 401', async () => assert.equal((await hook({ status: 'confirmed', email }, 'x'.repeat(34))).status, 401));
await t('unknown payload → 422 (so you notice mapping problems)', async () => assert.equal((await hook({ hello: 'world' })).status, 422));
await t('pending/cancelled status is ignored', async () => {
  const j = await (await hook({ status: 'pending', email })).json();
  assert.equal(j.ignored, 'not-paid');
  assert.equal((await state()).purchases.filter((p) => p.email === email).length, 0);
});
await t('amount below price is ignored', async () => {
  const j = await (await hook({ status: 'confirmed', email, total: '1.00' })).json();
  assert.equal(j.ignored, 'amount-too-low');
});
await t('status endpoint says pending before payment', async () => {
  const j = await (await fetch(`${BASE}/api/order-status?ref=${ref}`)).json();
  assert.equal(j.status, 'pending');
});
await t('confirmed payment → order paid, purchase created, invite e-mail sent', async () => {
  const r = await hook({ status: 'confirmed', email, total: '49.00', invoice_no: '8167' });
  assert.equal(r.status, 200);
  const s = await state();
  assert.equal(s.orders.find((o) => o.ref === ref).status, 'paid');
  assert.equal(s.purchases.filter((p) => p.email === email).length, 1);
  const inv = s.invites.filter((i) => i.email === email);
  assert.equal(inv.length, 1);
  assert.match(inv[0].redirect_to, /\/set-password\.html$/);
});
await t('repeated webhook is idempotent (no second purchase or invite)', async () => {
  const j = await (await hook({ status: 'confirmed', email, total: '49.00' })).json();
  assert.equal(j.duplicate, true);
  const s = await state();
  assert.equal(s.purchases.filter((p) => p.email === email).length, 1);
  assert.equal(s.invites.filter((i) => i.email === email).length, 1);
});
await t('status endpoint says paid afterwards', async () => {
  assert.equal((await (await fetch(`${BASE}/api/order-status?ref=${ref}`)).json()).status, 'paid');
});
await t('paid event with no matching order still grants access to the paying e-mail', async () => {
  const e2 = `direct${Date.now()}@example.com`;
  assert.equal((await hook({ status: 'confirmed', customer: { email: e2 }, total: '49.00' })).status, 200);
  assert.equal((await state()).purchases.filter((p) => p.email === e2).length, 1);
});
await t('order-status rejects malformed refs (400) and unknown refs (404)', async () => {
  assert.equal((await fetch(`${BASE}/api/order-status?ref=../../etc`)).status, 400);
  assert.equal((await fetch(`${BASE}/api/order-status?ref=${'a'.repeat(22)}`)).status, 404);
});

console.log('\nRedirect safety');
await t('refuses to build a payment URL for a non-Onpay host', async () => {
  const { buildPaymentUrl } = await import(pathToFileURL(path.join(ROOT, 'api/_lib/onpay.js')));
  const saved = { ...process.env };
  process.env.ONPAY_ALLOW_HTTP = '';
  process.env.ONPAY_FORM_URL = 'https://evil.example/pay?e={email}';
  assert.throws(() => buildPaymentUrl({ name: 'a', email: 'a@b.co', phone: '+60123456789', ref: 'r' }));
  process.env.ONPAY_FORM_URL = 'https://onpay.my.evil.example/x';
  assert.throws(() => buildPaymentUrl({ name: 'a', email: 'a@b.co', phone: '+60123456789', ref: 'r' }));
  process.env.ONPAY_FORM_URL = 'http://shop.onpay.my/x';
  assert.throws(() => buildPaymentUrl({ name: 'a', email: 'a@b.co', phone: '+60123456789', ref: 'r' }), /not allowed/);
  process.env.ONPAY_FORM_URL = 'https://shop.onpay.my/order/form/ABC?e={email}';
  assert.ok(buildPaymentUrl({ name: 'a', email: 'a+b@b.co', phone: '+60123456789', ref: 'r' }).includes('a%2Bb%40b.co'));
  Object.assign(process.env, saved);
});

console.log('\nHeaders & exposure');
await t('landing page has a strict CSP (no unsafe-inline for scripts)', async () => {
  const csp = (await fetch(BASE + '/')).headers.get('content-security-policy');
  assert.ok(csp.includes("script-src 'self'") && !/script-src[^;]*unsafe/.test(csp) && csp.includes("frame-ancestors 'none'"));
});
await t('security headers present', async () => {
  const h = (await fetch(BASE + '/')).headers;
  for (const k of ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'strict-transport-security', 'permissions-policy']) assert.ok(h.get(k), k);
});
await t('internal files are not served (schema, scripts, api/_lib, .env.example, zip, README)', async () => {
  for (const p of ['/supabase/schema.sql', '/scripts/dev-server.js', '/api/_lib/supabase.js', '/.env.example', '/akubolehumrahfphu.zip', '/README.md', '/package.json']) {
    const r = await fetch(BASE + p, { redirect: 'manual' });
    assert.ok(r.status === 307 || r.status === 404, `${p} → ${r.status}`);
  }
});
await t('no secrets in any public JS/HTML', async () => {
  for (const p of ['/js/config.js', '/js/home.js', '/js/checkout.js', '/index.html']) {
    const txt = await (await fetch(BASE + p)).text();
    assert.ok(!/SUPABASE_SERVICE_ROLE_KEY|ONPAY_WEBHOOK_TOKEN|dev-service-key|dev-webhook-token/.test(txt), p);
  }
});

console.log(`\n${pass} passed, ${fail} failed\n`);
stop();
process.exit(fail ? 1 : 0);
