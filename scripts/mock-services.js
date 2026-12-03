// DEV/TEST ONLY. A tiny fake of the parts of Supabase and Onpay that this project talks to.
// Never deployed: Vercel redirects /scripts/* and nothing in /api imports this file.
import http from 'node:http';
import crypto from 'node:crypto';

export function startMock({ port = 4010, siteUrl = 'http://localhost:3000' } = {}) {
  const db = { orders: [], purchases: [], invites: [], agents: [], agent_pages: [], accesslog: [] };
  const files = new Map();
  const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

  const json = (res, status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const body = (req) => new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString())); });

  function filter(rows, params) {
    let out = rows;
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
      const [op, ...rest] = v.split('.');
      const val = rest.join('.');
      out = out.filter((r) => (op === 'eq' ? String(r[k]) === val : op === 'gte' ? String(r[k]) >= val : true));
    }
    if (params.get('order') === 'created_at.desc') out = [...out].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    if (params.get('limit')) out = out.slice(0, Number(params.get('limit')));
    return out;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const p = url.pathname;

    // ── fake Onpay ──────────────────────────────────────────
    if (p.startsWith('/onpay/order/form/')) {
      const q = url.searchParams;
      const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Simulasi Onpay</title>
<body style="font-family:system-ui;background:#f4f4f6;margin:0;padding:2rem"><div style="max-width:520px;margin:auto">
<p style="background:#fff3cd;border:1px solid #ffe08a;padding:.6rem 1rem;border-radius:8px"><b>SIMULASI</b>: ini bukan Onpay sebenar. Ia hanya untuk menguji aliran di komputer anda.</p>
<div style="background:#000050;color:#fff;border-radius:14px;padding:1.2rem 1.4rem;margin:1rem 0"><h2 style="margin:0 0 .6rem">Ringkasan Pesanan</h2>
<p style="margin:.2rem 0">${esc(q.get('name'))}</p><p style="margin:.2rem 0">${esc(q.get('email'))}</p><p style="margin:.2rem 0">${esc(q.get('phone'))}</p>
<hr style="border-color:#334"><p style="font-size:1.4rem;margin:.3rem 0"><b>JUMLAH (RM) ${esc(q.get('amount') || '49.00')}</b></p></div>
<form method="post" action="/onpay/pay"><input type="hidden" name="email" value="${esc(q.get('email'))}"><input type="hidden" name="ref" value="${esc(q.get('ref'))}"><input type="hidden" name="amount" value="${esc(q.get('amount') || '49.00')}">
<button style="width:100%;background:#e0009a;color:#fff;border:0;border-radius:8px;padding:1rem;font-size:1.1rem;font-weight:700;cursor:pointer">BAYAR</button></form></div></body>`);
    }
    if (p === '/onpay/pay' && req.method === 'POST') {
      const f = new URLSearchParams(await body(req));
      // what Onpay's webhook would send (shape is a guess, see api/_lib/onpay.js)
      await fetch(`${siteUrl}/api/onpay-webhook?token=${encodeURIComponent(process.env.ONPAY_WEBHOOK_TOKEN)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'confirmed', email: f.get('email'), total: f.get('amount') || '49.00', invoice_no: String(8000 + db.orders.length), ref: f.get('ref') }),
      }).catch((e) => console.error('[mock] webhook failed', e.message));
      res.statusCode = 303; res.setHeader('Location', `${siteUrl}/terima-kasih.html`); return res.end();
    }

    // ── test helpers ────────────────────────────────────────
    if (p === '/_state') return json(res, 200, db);
    if (p === '/_reset') { for (const k of Object.keys(db)) db[k].length = 0; files.clear(); return json(res, 200, { ok: true }); }

    // ── fake Google: tokeninfo (demo.<base64url claims>.local) and a Google Form that collects the access log ──
    if (p === '/tokeninfo') {
      const m = /^demo\.([\w-]+)\.local$/.exec(url.searchParams.get('id_token') || '');
      if (!m) return json(res, 400, { error: 'invalid_token' });
      try { return json(res, 200, JSON.parse(Buffer.from(m[1], 'base64url').toString())); } catch { return json(res, 400, { error: 'invalid_token' }); }
    }
    if (p === '/forms/d/e/DEMO/formResponse' && req.method === 'POST') {
      db.accesslog.push(Object.fromEntries(new URLSearchParams(await body(req))));
      res.statusCode = 200; return res.end('ok');
    }

    // ── fake Supabase storage (public read) ─────────────────
    if (req.method === 'GET' && p.startsWith('/storage/v1/object/public/')) {
      const f = files.get(p);
      if (!f) return json(res, 404, { message: 'nope' });
      res.setHeader('Content-Type', f.type); res.setHeader('Access-Control-Allow-Origin', '*'); return res.end(f.buf);
    }
    // ── fake GoTrue: Authorization is the USER token, apikey is the service key ──
    if (p === '/auth/v1/user') {
      if (req.headers.apikey !== KEY()) return json(res, 401, { message: 'bad key' });
      const t = /^Bearer demo\.([\w-]+)\.local$/.exec(req.headers.authorization || '');
      if (!t) return json(res, 401, { message: 'bad jwt' });
      const email = Buffer.from(t[1], 'base64url').toString();
      const id = crypto.createHash('sha1').update(email).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
      return json(res, 200, { id, email, email_confirmed_at: email.startsWith('unconfirmed') ? null : '2026-01-01T00:00:00Z' });
    }

    // ── fake Supabase (requires the service-role key, like the real one) ──
    if (req.headers.authorization !== `Bearer ${KEY()}` || req.headers.apikey !== KEY()) return json(res, 401, { message: 'bad key' });

    if (p === '/auth/v1/invite' && req.method === 'POST') {
      const b = JSON.parse((await body(req)) || '{}');
      const exists = db.invites.some((i) => i.email === b.email);
      db.invites.push({ email: b.email, name: b.data?.full_name, redirect_to: url.searchParams.get('redirect_to') });
      return exists ? json(res, 422, { error_code: 'email_exists' }) : json(res, 200, { id: crypto.randomUUID(), email: b.email });
    }

    const so = p.match(/^\/storage\/v1\/object\/(agent-assets\/.+)$/);
    if (so && req.method === 'POST') {
      const chunks = []; for await (const c of req) chunks.push(c);
      files.set(`/storage/v1/object/public/${so[1]}`, { buf: Buffer.concat(chunks), type: req.headers['content-type'] });
      return json(res, 200, { Key: so[1] });
    }

    const m = p.match(/^\/rest\/v1\/(orders|purchases|agents|agent_pages)$/);
    if (m) {
      const table = db[m[1]];
      const prefer = req.headers.prefer || '';
      if (req.method === 'GET') return json(res, 200, filter(table, url.searchParams));
      if (req.method === 'POST') {
        const incoming = JSON.parse(await body(req));
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...(m[1] === 'agent_pages' ? { draft: null, published: null } : {}), ...incoming };
        if (m[1] === 'agent_pages') delete row.id;
        if (m[1] === 'orders' && table.some((o) => o.ref === row.ref)) return json(res, 409, { message: 'duplicate ref' });
        if (m[1] === 'agents' && table.some((a) => a.slug === row.slug || a.user_id === row.user_id)) return json(res, 409, { message: 'duplicate agent' });
        if (m[1] === 'agent_pages') {
          const ex = table.find((x) => x.agent_id === row.agent_id);
          if (ex) { if (!prefer.includes('merge-duplicates')) return json(res, 409, { message: 'dup' }); Object.assign(ex, incoming); return json(res, 201); }
        }
        if (m[1] === 'purchases' && table.some((x) => x.order_id === row.order_id)) {
          return prefer.includes('ignore-duplicates') ? json(res, 201) : json(res, 409, { message: 'duplicate order_id' });
        }
        table.push(row);
        return prefer.includes('return=representation') ? json(res, 201, [row]) : json(res, 201);
      }
      if (req.method === 'PATCH') {
        const rows = filter(table, url.searchParams);
        const patch = JSON.parse(await body(req));
        rows.forEach((r) => Object.assign(r, patch));
        return json(res, 204);
      }
    }
    json(res, 404, { message: 'not found' });
  });

  server.listen(port, () => console.log(`  [mock] fake Supabase + Onpay on http://localhost:${port}`));
  return { server, db };
}
