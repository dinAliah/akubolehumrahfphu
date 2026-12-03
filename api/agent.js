// /api/agent?action=…   Everything an agent (reseller) does, authenticated with their Supabase session token.
//   GET  me | stats | admin_list
//   POST apply | save | publish | unpublish | admin_set       (JSON)
//   POST upload                                                (raw image body)
// Security: Bearer JWT verified by Supabase on every call, same-origin check on POSTs, per-user rate limits,
// server-side validation of ALL content, agents can only ever touch their own rows (looked up by verified user id).
import crypto from 'node:crypto';
import { sendJson, readJson, readRaw, isSameOrigin, rateLimit } from './_lib/http.js';
import { requireUser, isAdmin } from './_lib/auth.js';
import { rest, q } from './_lib/supabase.js';
import { cleanSlug, cleanBrand, cleanWhatsapp, sanitizeDraft, priceLimits } from './_lib/pagecontent.js';

const fail = (status, message, extra) => Object.assign(new Error(message), { status, ...extra });
const IMG = { 'image/jpeg': ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  'image/png': ['png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  'image/webp': ['webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'] };

async function myAgent(user) {
  const [a] = await rest(`agents?select=*&user_id=eq.${q(user.id)}&limit=1`);
  return a || null;
}
const mask = (e = '') => { const [u, d] = e.split('@'); return `${(u || '').slice(0, 1)}***@${d || ''}`; };

export default async function handler(req, res) {
  const action = new URL(req.url, 'http://x').searchParams.get('action') || '';
  try {
    if (req.method === 'POST' && !isSameOrigin(req)) throw fail(403, 'forbidden');
    if (!['GET', 'POST'].includes(req.method)) return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, POST' });
    const user = await requireUser(req);
    if (!rateLimit(`agent:${user.id}`, 120, 10 * 60_000)) throw fail(429, 'rate');

    // ── reads ───────────────────────────────────────────
    if (req.method === 'GET' && action === 'me') {
      const agent = await myAgent(user);
      const out = { email: user.email, isAdmin: isAdmin(user), limits: priceLimits(), agent: null };
      if (agent) {
        const [page] = await rest(`agent_pages?select=draft,published,published_at&agent_id=eq.${q(agent.id)}&limit=1`);
        out.agent = { slug: agent.slug, brand: agent.brand, status: agent.status };
        out.draft = page?.draft ?? {};
        out.published = page?.published ?? null;
        out.published_at = page?.published_at ?? null;
      }
      return sendJson(res, 200, out);
    }

    if (req.method === 'GET' && action === 'stats') {
      const agent = await myAgent(user);
      if (!agent) throw fail(404, 'no agent');
      const rows = await rest(`orders?select=status,amount_sen,base_sen,created_at,email&agent_id=eq.${q(agent.id)}&order=created_at.desc&limit=1000`);
      const since = Date.now() - 30 * 86400_000;
      const paid = rows.filter((r) => r.status === 'paid');
      const sum = (a, f) => a.reduce((n, r) => n + f(r), 0);
      const margin = (r) => Math.max(0, (r.amount_sen || 0) - (r.base_sen || 0));
      const p30 = paid.filter((r) => Date.parse(r.created_at) >= since);
      return sendJson(res, 200, {
        total: rows.length, paid: paid.length, pending: rows.filter((r) => r.status === 'pending').length,
        revenue_sen: sum(paid, (r) => r.amount_sen || 0), margin_sen: sum(paid, margin),
        paid_30d: p30.length, revenue_30d_sen: sum(p30, (r) => r.amount_sen || 0), margin_30d_sen: sum(p30, margin),
        capped: rows.length === 1000,
        recent: rows.slice(0, 15).map((r) => ({ status: r.status, amount_sen: r.amount_sen, at: r.created_at, who: mask(r.email) })),
      });
    }

    if (req.method === 'GET' && action === 'admin_list') {
      if (!isAdmin(user)) throw fail(403, 'forbidden');
      const rows = await rest('agents?select=slug,brand,whatsapp,status,created_at&order=created_at.desc&limit=200');
      return sendJson(res, 200, { agents: rows });
    }

    if (req.method !== 'POST') throw fail(405, 'bad action');

    // ── upload (raw body) ───────────────────────────────
    if (action === 'upload') {
      const agent = await myAgent(user);
      if (!agent || agent.status === 'suspended') throw fail(403, 'forbidden');
      if (!rateLimit(`upload:${user.id}`, 30, 60 * 60_000)) throw fail(429, 'rate');
      const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const spec = IMG[type];
      if (!spec) throw fail(415, 'type');
      const buf = await readRaw(req, 2 * 1024 * 1024);
      if (buf.length < 200 || !spec[1](buf)) throw fail(422, 'content does not match its type');
      const name = `${agent.id}/${crypto.randomBytes(12).toString('hex')}.${spec[0]}`;
      const base = process.env.SUPABASE_URL.replace(/\/$/, '');
      const r = await fetch(`${base}/storage/v1/object/agent-assets/${name}`, {
        method: 'POST',
        headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': type, 'Cache-Control': 'max-age=31536000', 'x-upsert': 'false' },
        body: buf, signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw fail(502, `storage ${r.status}`);
      return sendJson(res, 200, { url: `${base}/storage/v1/object/public/agent-assets/${name}` });
    }

    // ── JSON actions ────────────────────────────────────
    const body = await readJson(req, 64 * 1024);

    if (action === 'apply') {
      if (!rateLimit(`apply:${user.id}`, 5, 60 * 60_000)) throw fail(429, 'rate');
      if (await myAgent(user)) throw fail(409, 'exists', { msg: 'Anda sudah mempunyai akaun ejen.' });
      const slug = cleanSlug(body.slug), brand = cleanBrand(body.brand), whatsapp = cleanWhatsapp(body.whatsapp);
      const fields = {};
      if (!slug) fields.slug = 'Pautan 3 hingga 30 aksara: huruf kecil, nombor dan sempang (-). Tidak boleh guna perkataan terpelihara.';
      if (!brand) fields.brand = 'Nama jenama 2 hingga 40 aksara.';
      if (whatsapp === null || whatsapp === '') fields.whatsapp = 'Masukkan nombor WhatsApp yang sah (cth: 0123456789).';
      if (Object.keys(fields).length) return sendJson(res, 422, { error: 'Sila semak maklumat anda.', fields });
      const taken = await rest(`agents?select=id&slug=eq.${q(slug)}&limit=1`);
      if (taken.length) return sendJson(res, 409, { error: 'Pautan ini sudah digunakan.', fields: { slug: 'Pautan ini sudah digunakan. Cuba yang lain.' } });
      const status = process.env.AUTO_APPROVE_AGENTS === '1' ? 'active' : 'pending';
      const [agent] = await rest('agents', { method: 'POST', prefer: 'return=representation',
        body: { user_id: user.id, slug, brand, whatsapp, status } });
      const base = parseInt(process.env.PRICE_SEN || '0', 10);
      await rest('agent_pages', { method: 'POST', prefer: 'return=minimal',
        body: { agent_id: agent.id, draft: { v: 1, brand, whatsapp, price_sen: base } } });
      return sendJson(res, 200, { ok: true, status });
    }

    if (action === 'save' || action === 'publish' || action === 'unpublish') {
      const agent = await myAgent(user);
      if (!agent) throw fail(404, 'no agent');
      if (agent.status === 'suspended') throw fail(403, 'suspended');

      if (action === 'unpublish') {
        await rest(`agent_pages?agent_id=eq.${q(agent.id)}`, { method: 'PATCH', prefer: 'return=minimal',
          body: { published: null, published_at: null, updated_at: new Date().toISOString() } });
        return sendJson(res, 200, { ok: true });
      }

      let source = body.draft;
      if (action === 'publish') {
        if (agent.status !== 'active') throw fail(403, 'pending', { msg: 'Akaun anda belum diluluskan.' });
        const [page] = await rest(`agent_pages?select=draft&agent_id=eq.${q(agent.id)}&limit=1`);
        source = page?.draft; // publish exactly what was saved, never what the request body says
      }
      const { value, errors } = sanitizeDraft(source, { agentId: agent.id });
      if (errors) return sendJson(res, 422, { error: 'Sila semak maklumat anda.', fields: errors });

      const now = new Date().toISOString();
      if (action === 'save') {
        await rest('agent_pages?on_conflict=agent_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
          body: { agent_id: agent.id, draft: value, updated_at: now } });
        await rest(`agents?id=eq.${q(agent.id)}`, { method: 'PATCH', prefer: 'return=minimal', body: { brand: value.brand, whatsapp: value.whatsapp } });
      } else {
        await rest(`agent_pages?agent_id=eq.${q(agent.id)}`, { method: 'PATCH', prefer: 'return=minimal',
          body: { published: value, published_at: now, updated_at: now } });
      }
      return sendJson(res, 200, { ok: true, saved_at: now });
    }

    if (action === 'admin_set') {
      if (!isAdmin(user)) throw fail(403, 'forbidden');
      const slug = cleanSlug(body.slug) ?? (/^[a-z0-9-]{3,30}$/.test(body.slug) ? body.slug : null);
      if (!slug || !['active', 'suspended', 'pending'].includes(body.status)) throw fail(400, 'bad input');
      await rest(`agents?slug=eq.${q(slug)}`, { method: 'PATCH', prefer: 'return=minimal', body: { status: body.status } });
      return sendJson(res, 200, { ok: true });
    }

    throw fail(400, 'bad action');
  } catch (e) {
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    if (status >= 500) console.error('[agent]', action, e.message, e.detail ? JSON.stringify(e.detail).slice(0, 300) : '');
    const msgs = { 401: 'Sila log masuk semula.', 403: e.msg || 'Tidak dibenarkan.', 404: 'Tidak dijumpai.', 409: e.msg || 'Konflik.', 413: 'Fail terlalu besar (maks 2 MB).',
      415: 'Jenis fail tidak disokong (JPG, PNG atau WebP sahaja).', 422: 'Fail gambar tidak sah.', 429: 'Terlalu banyak percubaan. Sila cuba sebentar lagi.' };
    return sendJson(res, status, { error: msgs[status] || (status >= 500 ? 'Ralat sistem. Sila cuba lagi.' : 'Permintaan tidak sah.') });
  }
}
