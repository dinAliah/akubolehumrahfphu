// Automated checks for the checkout/webhook/security behaviour. Run:  npm test
// Starts the dev server in --mock mode on a spare port, runs the checks, then stops it.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

console.log('\nAgent portal');
const tok = (email) => `demo.${Buffer.from(email).toString('base64url')}.local`;
const A = tok('agent-a@example.com'), B = tok('agent-b@example.com'), ADMIN = tok('admin@example.com'), NOCONF = tok('unconfirmed1@example.com');
const ag = (action, { method = 'POST', token = A, json, raw, type, origin = BASE } = {}) =>
  fetch(`${BASE}/api/agent?action=${action}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(origin ? { Origin: origin } : {}),
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(type ? { 'Content-Type': type } : {}) },
    body: raw ?? (json !== undefined ? JSON.stringify(json) : undefined),
  });
const me = async (token) => (await ag('me', { method: 'GET', token })).json();
const pngBytes = (n = 400) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(n, 7)]);
const draftOf = (o = {}) => ({ brand: 'Ejen Alpha', whatsapp: '0123456789', price_sen: 5990, theme: { accent: '#5fcf9a', dark: '#06120d', light: '#eaf5ef' },
  title: 'Umrah Alpha', lead: 'Teks <b>ringkas</b>', note: 'Ejen Selangor', perks: ['Satu', 'Dua'], faq: [{ q: 'Soalan?', a: 'Jawapan.' }], hero_img: null, gallery: [], ...o });

await t('no token → 401; unconfirmed e-mail → 403; foreign origin POST → 403', async () => {
  assert.equal((await ag('me', { method: 'GET', token: null })).status, 401);
  assert.equal((await ag('me', { method: 'GET', token: NOCONF })).status, 403);
  assert.equal((await ag('apply', { json: { brand: 'X1', slug: 'xx1', whatsapp: '0123456789' }, origin: 'https://evil.example' })).status, 403);
  assert.equal((await ag('me', { method: 'GET', token: 'garbage' })).status, 401);
});
await t('apply validates slug (reserved/invalid), brand and WhatsApp', async () => {
  const r = await ag('apply', { json: { brand: 'A', slug: 'admin', whatsapp: '12' } });
  assert.equal(r.status, 422);
  const j = await r.json();
  assert.ok(j.fields.slug && j.fields.brand && j.fields.whatsapp);
  assert.equal((await ag('apply', { json: { brand: 'Ok Brand', slug: 'a--b', whatsapp: '0123456789' } })).status, 422);
  assert.equal((await ag('apply', { json: { brand: 'Ok Brand', slug: '-bad', whatsapp: '0123456789' } })).status, 422);
});
await t('apply creates a PENDING agent; second apply and duplicate slug are 409', async () => {
  assert.equal((await ag('apply', { json: { brand: 'Ejen Alpha', slug: 'alpha', whatsapp: '012-345 6789' } })).status, 200);
  assert.equal((await me(A)).agent.status, 'pending');
  assert.equal((await ag('apply', { json: { brand: 'Again', slug: 'alpha2', whatsapp: '0123456789' } })).status, 409);
  assert.equal((await ag('apply', { token: B, json: { brand: 'Ejen Beta', slug: 'alpha', whatsapp: '0198765432' } })).status, 409);
  assert.equal((await ag('apply', { token: B, json: { brand: 'Ejen Beta', slug: 'beta', whatsapp: '0198765432' } })).status, 200);
});
await t('pending agent can save but not publish; public page is 404', async () => {
  assert.equal((await ag('save', { json: { draft: draftOf() } })).status, 200);
  assert.equal((await ag('publish', { json: {} })).status, 403);
  assert.equal((await fetch(`${BASE}/api/shop?slug=alpha`)).status, 404);
});
await t('only ADMIN_EMAILS can list/approve agents', async () => {
  assert.equal((await ag('admin_list', { method: 'GET', token: A })).status, 403);
  assert.equal((await ag('admin_set', { token: A, json: { slug: 'alpha', status: 'active' } })).status, 403);
  assert.equal((await ag('admin_set', { token: ADMIN, json: { slug: 'alpha', status: 'active' } })).status, 200);
  assert.equal((await ag('admin_set', { token: ADMIN, json: { slug: 'beta', status: 'active' } })).status, 200);
  assert.equal((await me(A)).agent.status, 'active');
  assert.equal((await me(ADMIN)).isAdmin, true);
  assert.equal((await me(A)).isAdmin, false);
});
await t('price must be within [base, max] and a multiple of 10 sen', async () => {
  for (const p of [4800, 14710, 5995, -1, 'abc', null]) {
    const r = await ag('save', { json: { draft: draftOf({ price_sen: p }) } });
    assert.equal(r.status, 422, String(p));
    assert.ok((await r.json()).fields.price);
  }
  assert.equal((await ag('save', { json: { draft: draftOf({ price_sen: 4900 }) } })).status, 200);
  assert.equal((await ag('save', { json: { draft: draftOf({ price_sen: 14700 }) } })).status, 200);
});
await t('colours: low contrast / too-light dark / too-dark light / bad format are rejected', async () => {
  const bad = [
    { accent: '#222222', dark: '#0a0805', light: '#f5eddc' },
    { accent: '#d6b25e', dark: '#cccccc', light: '#f5eddc' },
    { accent: '#d6b25e', dark: '#0a0805', light: '#333333' },
    { accent: 'red', dark: '#0a0805', light: '#f5eddc' },
    { accent: 'url(javascript:x)', dark: '#0a0805', light: '#f5eddc' },
  ];
  for (const theme of bad) {
    const r = await ag('save', { json: { draft: draftOf({ theme }) } });
    assert.equal(r.status, 422, JSON.stringify(theme));
    assert.ok((await r.json()).fields.theme);
  }
});
let imgA;
await t('upload: type/size/magic-byte checks, then a real image is stored publicly', async () => {
  assert.equal((await ag('upload', { raw: 'hello world'.repeat(40), type: 'text/plain' })).status, 415);
  assert.equal((await ag('upload', { raw: Buffer.from('<script>alert(1)</script>'.repeat(20)), type: 'image/png' })).status, 422);
  assert.equal((await ag('upload', { raw: Buffer.alloc(2 * 1024 * 1024 + 10, 1), type: 'image/png' })).status, 413);
  assert.equal((await ag('upload', { token: null, raw: pngBytes(), type: 'image/png' })).status, 401);
  const r = await ag('upload', { raw: pngBytes(), type: 'image/png' });
  assert.equal(r.status, 200);
  imgA = (await r.json()).url;
  assert.match(imgA, /\/storage\/v1\/object\/public\/agent-assets\/[0-9a-f-]{36}\/[a-f0-9]{24}\.png$/);
  const g = await fetch(imgA);
  assert.equal(g.status, 200);
  assert.equal(g.headers.get('content-type'), 'image/png');
});
await t('images must be your own uploads: foreign URLs, other agents’ files and javascript: are rejected', async () => {
  for (const u of ['https://evil.example/x.png', 'javascript:alert(1)', imgA.replace(/\/[^/]+$/, '/../x.png'), imgA.replace('.png', '.svg'), `${MOCK}/storage/v1/object/public/agent-assets/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}/${'a'.repeat(24)}.png`]) {
    const r = await ag('save', { json: { draft: draftOf({ hero_img: u }) } });
    assert.equal(r.status, 422, u);
    assert.ok((await r.json()).fields.images);
  }
  assert.equal((await ag('save', { token: B, json: { draft: draftOf({ brand: 'Ejen Beta', hero_img: imgA }) } })).status, 422, 'B cannot use A’s image');
});
await t('save + publish: public /api/shop returns the PUBLISHED page only, with no private ids', async () => {
  assert.equal((await ag('save', { json: { draft: draftOf({ hero_img: imgA, gallery: [imgA] }) } })).status, 200);
  assert.equal((await fetch(`${BASE}/api/shop?slug=alpha`)).status, 404, 'saved draft is not public yet');
  // publish uses the SAVED draft, never a body supplied with the request
  assert.equal((await ag('publish', { json: { draft: draftOf({ price_sen: 4900, title: 'HACK' }) } })).status, 200);
  const j = await (await fetch(`${BASE}/api/shop?slug=alpha`)).json();
  assert.equal(j.page.price_sen, 5990);
  assert.equal(j.page.title, 'Umrah Alpha');
  assert.equal(j.page.whatsapp, '60123456789');
  assert.equal(j.page.hero_img, imgA);
  assert.ok(!/user_id|agent_id|"id"/.test(JSON.stringify(j)));
});
await t('editing the draft after publishing does not change the live page until published again', async () => {
  assert.equal((await ag('save', { json: { draft: draftOf({ price_sen: 7000, title: 'Draf baharu' }) } })).status, 200);
  const live = (await (await fetch(`${BASE}/api/shop?slug=alpha`)).json()).page;
  assert.equal(live.price_sen, 5990);
  assert.equal((await ag('save', { json: { draft: draftOf() } })).status, 200);
});
await t('agent isolation: B’s edits never touch A’s page', async () => {
  assert.equal((await ag('save', { token: B, json: { draft: draftOf({ brand: 'Ejen Beta', price_sen: 4900, title: 'Beta' }) } })).status, 200);
  assert.equal((await ag('publish', { token: B, json: {} })).status, 200);
  assert.equal((await (await fetch(`${BASE}/api/shop?slug=alpha`)).json()).page.title, 'Umrah Alpha');
  assert.equal((await (await fetch(`${BASE}/api/shop?slug=beta`)).json()).page.price_sen, 4900);
  assert.equal((await me(B)).agent.slug, 'beta');
});
await t('shop endpoint rejects odd slugs', async () => {
  for (const s of ['', '../x', 'A', 'x'.repeat(40), 'alpha%00']) assert.equal((await fetch(`${BASE}/api/shop?slug=${encodeURIComponent(s)}`)).status, 404, s);
});
let agentRef, agentEmail;
await t('checkout via /a/alpha uses the agent’s price (5990), ignores client price, records agent + base price', async () => {
  agentEmail = `agentbuyer${Date.now()}@example.com`;
  const r = await post({ ...good({ email: agentEmail, amount: 1, price_sen: 1 }), agent: 'alpha' });
  assert.equal(r.status, 200);
  const j = await r.json();
  agentRef = j.ref;
  assert.equal(new URL(j.redirectUrl).searchParams.get('amount'), '59.90');
  const o = (await state()).orders.find((x) => x.ref === j.ref);
  assert.equal(o.amount_sen, 5990); assert.equal(o.base_sen, 4900); assert.ok(o.agent_id);
});
await t('checkout without an agent is still the base price with no agent attached', async () => {
  const j = await (await post(good())).json();
  const o = (await state()).orders.find((x) => x.ref === j.ref);
  assert.equal(o.amount_sen, 4900); assert.equal(o.base_sen, 4900); assert.equal(o.agent_id ?? null, null);
});
await t('checkout for an unknown / invalid agent slug is 404 (never falls back silently)', async () => {
  assert.equal((await post({ ...good(), agent: 'nobody' })).status, 404);
  assert.equal((await post({ ...good(), agent: '../x' })).status, 404);
});
await t('webhook: the amount must cover THIS order’s agent price', async () => {
  assert.equal((await (await hook({ status: 'confirmed', email: agentEmail, total: '49.00' })).json()).ignored, 'amount-too-low');
  assert.equal((await hook({ status: 'confirmed', email: agentEmail, total: '59.90' })).status, 200);
  const s = await state();
  assert.equal(s.orders.find((o) => o.ref === agentRef).status, 'paid');
  assert.equal(s.purchases.filter((p) => p.email === agentEmail).length, 1);
});
await t('stats: counts, revenue and margin are right; e-mails masked; B sees none of A’s orders', async () => {
  const a = await (await ag('stats', { method: 'GET', token: A })).json();
  assert.equal(a.paid, 1); assert.equal(a.revenue_sen, 5990); assert.equal(a.margin_sen, 1090);
  assert.ok(a.recent.every((r) => /^.\*\*\*@/.test(r.who)), JSON.stringify(a.recent));
  assert.ok(!JSON.stringify(a).includes(agentEmail));
  const b = await (await ag('stats', { method: 'GET', token: B })).json();
  assert.equal(b.total, 0);
});
await t('unpublish takes the page down; republish brings it back', async () => {
  assert.equal((await ag('unpublish', { json: {} })).status, 200);
  assert.equal((await fetch(`${BASE}/api/shop?slug=alpha`)).status, 404);
  assert.equal((await post({ ...good(), agent: 'alpha' })).status, 404);
  assert.equal((await ag('publish', { json: {} })).status, 200);
  assert.equal((await fetch(`${BASE}/api/shop?slug=alpha`)).status, 200);
});
await t('suspending an agent removes the page, blocks checkout, uploads and edits', async () => {
  assert.equal((await ag('admin_set', { token: ADMIN, json: { slug: 'alpha', status: 'suspended' } })).status, 200);
  assert.equal((await fetch(`${BASE}/api/shop?slug=alpha`)).status, 404);
  assert.equal((await post({ ...good(), agent: 'alpha' })).status, 404);
  assert.equal((await ag('save', { json: { draft: draftOf() } })).status, 403);
  assert.equal((await ag('upload', { raw: pngBytes(), type: 'image/png' })).status, 403);
  assert.equal((await ag('admin_set', { token: ADMIN, json: { slug: 'alpha', status: 'bogus' } })).status, 400);
});
await t('API error bodies never leak internals', async () => {
  const r = await ag('nonsense', { json: {} });
  assert.equal(r.status, 400);
  assert.ok(!/supabase|stack|at \w+ \(/i.test(await r.text()));
});

console.log('\nRedirect safety');
await t('refuses to build a payment URL for a non-Onpay host', async () => {
  const { buildPaymentUrl } = await import(path.join(ROOT, 'api/_lib/onpay.js'));
  const saved = { ...process.env };
  process.env.ONPAY_ALLOW_HTTP = '';
  process.env.ONPAY_FORM_URL = 'https://evil.example/pay?e={email}';
  assert.throws(() => buildPaymentUrl({ name: 'a', email: 'a@b.co', phone: '+60123456789', ref: 'r', amountSen: 4900 }));
  process.env.ONPAY_FORM_URL = 'https://onpay.my.evil.example/x';
  assert.throws(() => buildPaymentUrl({ name: 'a', email: 'a@b.co', phone: '+60123456789', ref: 'r', amountSen: 4900 }));
  process.env.ONPAY_FORM_URL = 'http://shop.onpay.my/x';
  assert.throws(() => buildPaymentUrl({ name: 'a', email: 'a@b.co', phone: '+60123456789', ref: 'r', amountSen: 4900 }), /not allowed/);
  process.env.ONPAY_FORM_URL = 'https://shop.onpay.my/order/form/ABC?e={email}';
  assert.ok(buildPaymentUrl({ name: 'a', email: 'a+b@b.co', phone: '+60123456789', ref: 'r', amountSen: 4900 }).includes('a%2Bb%40b.co'));
  Object.assign(process.env, saved);
});

console.log('\nHeaders & exposure');
await t('landing page has a strict CSP (no unsafe-inline for scripts)', async () => {
  const csp = (await fetch(BASE + '/')).headers.get('content-security-policy');
  assert.ok(csp.includes("script-src 'self'") && !/script-src[^;]*unsafe/.test(csp) && csp.includes("frame-ancestors 'self'"));
});
await t('security headers present', async () => {
  const h = (await fetch(BASE + '/')).headers;
  for (const k of ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'strict-transport-security', 'permissions-policy']) assert.ok(h.get(k), k);
});
// ── Gmail gate: /api/log-akses ──────────────────────────────────────────────
const gTok = (c) => `demo.${Buffer.from(JSON.stringify(c)).toString('base64url')}.local`;
const goodClaims = (o = {}) => ({ iss: 'https://accounts.google.com', aud: 'dev-client.apps.googleusercontent.com', email: 'Ali@Gmail.com', email_verified: 'true', name: 'Ali Bin Abu', exp: String(Math.floor(Date.now() / 1000) + 3000), ...o });
const akses = (body, { origin = BASE, ip = freshIp(), ua = 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36' } = {}) =>
  fetch(BASE + '/api/log-akses', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), 'X-Forwarded-For': ip, 'User-Agent': ua, 'x-vercel-ip-city': 'Kuala%20Lumpur', 'x-vercel-ip-country': 'MY' }, body: JSON.stringify(body) });
let sess;
await t('log-akses: foreign/missing Origin → 403; GET → 405', async () => {
  assert.equal((await akses({ credential: gTok(goodClaims()) }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await akses({ credential: gTok(goodClaims()) }, { origin: null })).status, 403);
  assert.equal((await fetch(BASE + '/api/log-akses')).status, 405);
});
await t('log-akses: bad / foreign-audience / unverified / non-Google tokens → 401, nothing logged', async () => {
  await fetch(MOCK + '/_reset');
  for (const c of ['nonsense', 'a.b.c', gTok(goodClaims({ aud: 'someone-else.apps.googleusercontent.com' })), gTok(goodClaims({ email_verified: 'false' })), gTok(goodClaims({ iss: 'https://evil.example' })), gTok(goodClaims({ exp: '1' }))]) {
    assert.equal((await akses({ credential: c })).status, 401, c);
  }
  assert.equal((await state()).accesslog.length, 0);
});
await t('log-akses: a real sign-in is logged to the sheet (verified e-mail, device, place, hashed IP) and returns a session token', async () => {
  const r = await akses({ credential: gTok(goodClaims()), page: '/?utm_source=tiktok', ref: 'https://www.tiktok.com/', tz: 'Asia/Kuala_Lumpur' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.ok && j.logged && j.token && j.exp > Date.now());
  assert.equal(j.email, 'ali@gmail.com');
  sess = j.token;
  const row = (await state()).accesslog.at(-1);
  assert.equal(row['entry.11'], 'Log masuk');
  assert.equal(row['entry.12'], 'ali@gmail.com');
  assert.equal(row['entry.13'], 'Ali Bin Abu');
  assert.match(row['entry.15'], /utm_source=tiktok/);
  assert.match(row['entry.17'], /Kuala Lumpur, MY/);
  assert.match(row['entry.18'], /Android · Chrome · mudah alih/);
  assert.match(row['entry.19'], /^[0-9a-f]{12}$/);
});
await t('log-akses: session token logs a return visit; tampered / garbage tokens → 401', async () => {
  const r = await akses({ token: sess, page: '/' });
  assert.equal(r.status, 200);
  assert.equal((await state()).accesslog.at(-1)['entry.11'], 'Kunjungan semula');
  const [b, sig] = sess.split('.');
  const forged = Buffer.from(JSON.stringify({ e: 'ceo@gmail.com', exp: Date.now() + 1e9 })).toString('base64url');
  for (const tk of [`${forged}.${sig}`, `${b}.x${sig}`, 'abc', `${sess}.extra`]) assert.equal((await akses({ token: tk })).status, 401, tk);
});
await t('log-akses: spreadsheet formulas in the Google name are neutralised', async () => {
  await akses({ credential: gTok(goodClaims({ name: '=HYPERLINK("http://evil","x")' })) });
  assert.ok((await state()).accesslog.at(-1)['entry.13'].startsWith("'="));
});
await t('home page loads the gate (blocking boot script + module) and the CSP allows only Google Sign-In', async () => {
  const html = await (await fetch(BASE + '/index.html')).text();
  assert.ok(/<script src="\/js\/gate-boot\.js"><\/script>/.test(html) && /src="\/js\/gate\.js"/.test(html) && /<html lang="ms" data-gate="(on|off)">/.test(html));
  const h = await fetch(BASE + '/index.html');
  const csp = h.headers.get('content-security-policy');
  assert.ok(/script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/.test(csp) && /frame-src https:\/\/accounts\.google\.com\/gsi\//.test(csp) && !/unsafe-inline/.test(csp));
  assert.equal(h.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
  const cfg = await (await fetch(BASE + '/js/config.js')).text();
  assert.ok(/googleClientId: '[\w.-]+\.apps\.googleusercontent\.com'/.test(cfg));
});

await t('internal files are not served (schema, scripts, api/_lib, .env.example, zip, README)', async () => {
  for (const p of ['/supabase/schema.sql', '/scripts/dev-server.js', '/api/_lib/supabase.js', '/.env.example', '/akubolehumrahfphu.zip', '/README.md', '/package.json']) {
    const r = await fetch(BASE + p, { redirect: 'manual' });
    assert.ok(r.status === 307 || r.status === 404, `${p} → ${r.status}`);
  }
});
await t('browser and server colour helpers are identical (except line 1)', async () => {
  const fs = await import('node:fs');
  const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').slice(1).join('\n');
  assert.equal(rd('js/color.js'), rd('api/_lib/color.js'));
});
await t('storefront and portal pages carry a strict CSP, and only the portal may load esm.sh', async () => {
  const idx = (await fetch(BASE + '/index.html')).headers.get('content-security-policy');
  const a = (await fetch(BASE + '/a/whatever')).headers.get('content-security-policy');
  assert.ok(idx && a && !/esm\.sh|unsafe-inline/.test(a));
  assert.ok((await fetch(BASE + '/a/whatever')).ok, 'rewrite serves index.html');
  const ej = (await fetch(BASE + '/ejen.html')).headers.get('content-security-policy');
  assert.ok(/frame-ancestors 'none'/.test(ej) && /frame-src 'self'/.test(ej));
});
await t('no secrets in any public JS/HTML', async () => {
  for (const p of ['/js/config.js', '/js/home.js', '/js/checkout.js', '/js/ejen.js', '/js/storefront.js', '/js/gate.js', '/js/gate-boot.js', '/index.html', '/ejen.html']) {
    const txt = await (await fetch(BASE + p)).text();
    assert.ok(!/SUPABASE_SERVICE_ROLE_KEY|ONPAY_WEBHOOK_TOKEN|dev-service-key|dev-webhook-token/.test(txt), p);
  }
});

console.log(`\n${pass} passed, ${fail} failed\n`);
stop();
process.exit(fail ? 1 : 0);
