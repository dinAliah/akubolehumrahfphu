// Agent portal. Talks only to /api/agent (server validates everything again) and previews through postMessage.
import * as store from './store.js';
import { contrast, lum, HEX } from './color.js';

const $ = (s, r = document) => r.querySelector(s);
const DEF = { accent: '#d6b25e', dark: '#0a0805', light: '#f5eddc' };
const PRESETS = [
  { n: 'Emas klasik', accent: '#d6b25e', dark: '#0a0805', light: '#f5eddc' },
  { n: 'Zamrud', accent: '#5fcf9a', dark: '#06120d', light: '#eaf5ef' },
  { n: 'Biru malam', accent: '#78b6ff', dark: '#060b14', light: '#ecf2fb' },
  { n: 'Ros', accent: '#ec9fb6', dark: '#14080c', light: '#fbeef2' },
  { n: 'Jingga', accent: '#f2a65a', dark: '#120a04', light: '#fbf0e4' },
];
const SLOTS = [
  { key: 'hero', label: 'Gambar utama (atas)', max: 1400 },
  { key: 'g0', label: 'Galeri 1', max: 1000 },
  { key: 'g1', label: 'Galeri 2', max: 1000 },
  { key: 'g2', label: 'Galeri 3', max: 1000 },
];

let me = null;
let token = null;
let dirty = false;
let imgs = { hero: null, g0: null, g1: null, g2: null };
const sen = (rm) => Math.round((Number(rm) * 100) / 10) * 10;
const rm2 = (s) => (s / 100).toFixed(2);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}

async function api(action, { method = 'GET', json, raw, type } = {}) {
  token = (await store.getAccessToken()) || token;
  if (!token) { location.href = '/login.html?next=ejen'; throw new Error('no session'); }
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (raw) { headers['Content-Type'] = type; body = raw; }
  const r = await fetch(`/api/agent?action=${action}`, { method, headers, body, cache: 'no-store', credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/login.html?next=ejen'; throw new Error('401'); }
  if (!r.ok) throw Object.assign(new Error(data.error || 'Ralat. Sila cuba lagi.'), { status: r.status, fields: data.fields });
  return data;
}

function show(id) {
  for (const s of ['loading', 'gate', 'apply', 'pending', 'suspended', 'dash']) $(`#${s}`).hidden = s !== id;
}

// ── boot ───────────────────────────────────────────────
(async function boot() {
  try {
    const user = await store.getUser();
    if (!user) return show('gate');
    $('#who').textContent = user.email; $('#who').hidden = false;
    $('#logout').hidden = false;
    $('#logout').onclick = async () => { await store.signOut(); location.href = '/'; };
    me = await api('me');
    route();
  } catch (e) {
    if (e.message === '401' || e.message === 'no session') return;
    show('gate');
    $('#gate').insertAdjacentHTML('afterbegin', '<p class="form-err" role="alert">Tidak dapat memuatkan portal. Sila muat semula halaman.</p>');
  }
})();

function route(intro = false) {
  if (!me.agent) return showApply();
  if (me.agent.status === 'suspended') return show('suspended');
  if (me.agent.status === 'pending' && intro) { show('pending'); $('#pending-go').onclick = () => { show('dash'); initDash(); }; return; }
  show('dash');
  initDash();
}

// ── apply ──────────────────────────────────────────────
function showApply() {
  show('apply');
  const f = $('#apply-form');
  const slugEl = $('#ap-slug');
  $('#ap-brand').addEventListener('input', () => {
    if (!slugEl.dataset.touched) slugEl.value = $('#ap-brand').value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  });
  slugEl.addEventListener('input', () => { slugEl.dataset.touched = '1'; slugEl.value = slugEl.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    for (const n of ['brand', 'slug', 'wa']) $(`#ap-${n}-err`).textContent = '';
    $('#ap-error').hidden = true;
    const d = Object.fromEntries(new FormData(f));
    const btn = $('#ap-submit'); btn.disabled = true;
    try {
      await api('apply', { method: 'POST', json: d });
      me = await api('me');
      route(true);
    } catch (err) {
      btn.disabled = false;
      const m = { brand: 'brand', slug: 'slug', whatsapp: 'wa' };
      let any = false;
      for (const [k, v] of Object.entries(err.fields || {})) { if (m[k]) { $(`#ap-${m[k]}-err`).textContent = v; any = true; } }
      if (!any) { $('#ap-error').textContent = err.message; $('#ap-error').hidden = false; }
    }
  });
}

// ── dashboard ──────────────────────────────────────────
let inited = false;
function initDash() {
  const { agent, limits } = me;
  $('#dash-sub').textContent = `${agent.brand} · /a/${agent.slug}`;
  if (inited) return refreshStatus();
  inited = true;
  const d = me.draft || {};

  $('#f-brand').value = d.brand || agent.brand;
  $('#f-wa').value = d.whatsapp ? `+${d.whatsapp}` : '';
  $('#f-title').value = d.title || '';
  $('#f-lead').value = d.lead || '';
  $('#f-note').value = d.note || '';
  $('#f-perks').value = (d.perks || []).join('\n');
  setTheme({ ...DEF, ...(d.theme || {}) });
  imgs = { hero: d.hero_img || null, g0: d.gallery?.[0] || null, g1: d.gallery?.[1] || null, g2: d.gallery?.[2] || null };

  // price: any value in range, or a fixed list when Onpay needs one form per price
  const cur = d.price_sen || limits.min;
  if (limits.prices) {
    $('#price-free').hidden = true; $('#price-tier').hidden = false;
    $('#f-price-sel').innerHTML = limits.prices.map((p) => `<option value="${p}">RM${rm2(p)}</option>`).join('');
    $('#f-price-sel').value = String(cur);
  } else {
    $('#f-price').value = rm2(cur);
    $('#f-price').min = rm2(limits.min); $('#f-price').max = rm2(limits.max);
    $('#price-hint').textContent = `Antara RM${rm2(limits.min)} dan RM${rm2(limits.max)}. RM${rm2(limits.min)} ialah harga asas FPHU.`;
  }

  // presets
  $('#presets').innerHTML = '';
  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'preset';
    const i = document.createElement('i'); i.className = 'a'; i.style.setProperty('--c', p.accent);
    b.append(i, document.createTextNode(p.n));
    b.onclick = () => { setTheme(p); changed(); };
    $('#presets').append(b);
  }
  for (const id of ['accent', 'dark', 'light']) $(`#c-${id}`).addEventListener('input', changed);

  // faq
  (d.faq || []).forEach((f) => addFaq(f.q, f.a));
  $('#faq-add').onclick = () => { if (document.querySelectorAll('.faqrow').length < 6) { addFaq('', ''); changed(); } else toast('Maksimum 6 soalan.'); };

  renderImgs();
  $('#editor').addEventListener('input', changed);
  $('#editor').addEventListener('submit', (e) => e.preventDefault());
  $('#save').onclick = () => save();
  $('#publish').onclick = publish;
  $('#unpublish').onclick = unpublish;
  $('#copy-link').onclick = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/a/${me.agent.slug}`); toast('Pautan disalin.'); } catch { toast('Tidak dapat menyalin. Salin dari bar alamat selepas membuka halaman.'); }
  };

  // tabs
  const tabs = { edit: $('#t-edit'), prev: $('#t-prev'), stats: $('#t-stats'), admin: $('#t-admin') };
  $('#t-admin').hidden = !me.isAdmin;
  for (const [k, el] of Object.entries(tabs)) el.addEventListener('click', () => selectTab(k));
  $('#dev-m').onclick = () => setDevice('mobile');
  $('#dev-d').onclick = () => setDevice('desktop');

  // preview wiring
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== $('#prev').contentWindow) return;
    if (e.data?.type === 'abu-preview-ready') pushPreview();
  });
  addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  refreshStatus();
  updateDerived();
}

function selectTab(k) {
  for (const [id, el] of [['edit', '#t-edit'], ['prev', '#t-prev'], ['stats', '#t-stats'], ['admin', '#t-admin']]) {
    $(el).setAttribute('aria-selected', String(id === k));
  }
  const showSplit = k === 'edit' || k === 'prev';
  $('#p-edit-wrap').hidden = !showSplit;
  $('#p-edit-wrap').dataset.view = k === 'prev' ? 'prev' : 'edit';
  $('#p-stats').hidden = k !== 'stats';
  $('#p-admin').hidden = k !== 'admin';
  if (k === 'stats') loadStats();
  if (k === 'admin') loadAdmin();
  if (showSplit) pushPreview();
}
function setDevice(m) {
  $('#frame').className = `frame is-${m}`;
  $('#dev-m').setAttribute('aria-pressed', String(m === 'mobile'));
  $('#dev-d').setAttribute('aria-pressed', String(m === 'desktop'));
}

function refreshStatus() {
  const { agent, published_at } = me;
  const pill = $('#status-pill');
  const live = agent.status === 'active' && me.published;
  pill.textContent = agent.status === 'pending' ? 'Menunggu kelulusan' : live ? 'Diterbitkan' : 'Belum diterbitkan';
  pill.className = `pill ${agent.status === 'pending' ? 'warn' : live ? 'live' : ''}`;
  $('#view-live').hidden = !live; $('#copy-link').hidden = !live;
  if (live) $('#view-live').href = `/a/${agent.slug}`;
  $('#unpublish').hidden = !live;
  $('#publish').disabled = agent.status !== 'active';
  $('#publish').title = agent.status !== 'active' ? 'Akaun belum diluluskan' : '';
  $('#saved').textContent = published_at ? `Terakhir diterbitkan ${new Date(published_at).toLocaleString('ms-MY')}` : '';
}

// ── form <-> state ─────────────────────────────────────
function setTheme(t) { $('#c-accent').value = t.accent; $('#c-dark').value = t.dark; $('#c-light').value = t.light; }
function theme() { return { accent: $('#c-accent').value, dark: $('#c-dark').value, light: $('#c-light').value }; }
function price() { return $('#f-price-sel').closest('#price-tier').hidden ? sen($('#f-price').value) : Number($('#f-price-sel').value); }
function waDigits(v) {
  const raw = String(v || '').trim(); if (!raw) return '';
  const d = raw.replace(/\D/g, '');
  return raw.startsWith('+') ? d : d.startsWith('0') ? `6${d}` : d;
}
function addFaq(q, a) {
  const row = document.createElement('div'); row.className = 'faqrow';
  row.innerHTML = '<input class="fq" maxlength="120" placeholder="Soalan" aria-label="Soalan"><textarea class="fa" rows="2" maxlength="500" placeholder="Jawapan" aria-label="Jawapan"></textarea><button type="button" class="btn btn-ghost btn-sm x">Buang</button>';
  $('.fq', row).value = q; $('.fa', row).value = a;
  $('.x', row).onclick = () => { row.remove(); changed(); };
  $('#faqs').append(row);
}
function collect() {
  return {
    brand: $('#f-brand').value, whatsapp: waDigits($('#f-wa').value), price_sen: price(), theme: theme(),
    title: $('#f-title').value, lead: $('#f-lead').value, note: $('#f-note').value,
    perks: $('#f-perks').value.split('\n').map((s) => s.trim()).filter(Boolean),
    faq: [...document.querySelectorAll('.faqrow')].map((r) => ({ q: $('.fq', r).value, a: $('.fa', r).value })).filter((f) => f.q.trim() && f.a.trim()),
    hero_img: imgs.hero, gallery: [imgs.g0, imgs.g1, imgs.g2].filter(Boolean),
  };
}
function changed() { dirty = true; $('#saved').textContent = 'Ada perubahan belum disimpan'; updateDerived(); pushPreview(); }

function updateDerived() {
  const t = theme();
  const hint = $('#contrast-hint');
  const issues = [];
  if (!HEX.test(t.accent) || !HEX.test(t.dark) || !HEX.test(t.light)) issues.push('Format warna tidak sah.');
  else {
    if (lum(t.dark) > 0.1) issues.push('Latar gelap terlalu cerah. Pilih warna lebih gelap.');
    if (lum(t.light) < 0.6) issues.push('Latar cerah terlalu gelap. Pilih warna lebih cerah.');
    const c = contrast(t.accent, t.dark);
    if (c < 4.5) issues.push(`Aksen kurang jelas di atas latar gelap (nisbah ${c.toFixed(1)}, perlu 4.5). Pilih warna lebih cerah.`);
    if (!issues.length) hint.textContent = `Kontras aksen ${c.toFixed(1)}:1. Teks mudah dibaca.`;
  }
  if (issues.length) hint.textContent = issues.join(' ');
  hint.dataset.ok = issues.length ? '0' : '1';
  const p = price();
  $('#margin-line').textContent = Number.isFinite(p) && p >= me.limits.min ? `Margin anda setiap jualan: RM${rm2(p - me.limits.min)}` : '';
}

// ── preview ────────────────────────────────────────────
let pending = false;
function pushPreview() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const w = $('#prev')?.contentWindow;
    if (!w) return;
    const c = collect();
    const t = c.theme;
    const ok = HEX.test(t.accent) && HEX.test(t.dark) && HEX.test(t.light);
    w.postMessage({ type: 'abu-preview', page: { ...c, theme: ok ? t : DEF, price_sen: Number.isFinite(c.price_sen) ? c.price_sen : me.limits.min } }, location.origin);
  });
}

// ── save / publish ─────────────────────────────────────
function clearErrors() {
  for (const k of ['brand', 'whatsapp', 'price', 'theme', 'images']) { const e = $(`#e-${k}`); if (e) e.textContent = ''; }
  $('#save-error').hidden = true;
}
function showErrors(err) {
  let any = false;
  for (const [k, v] of Object.entries(err.fields || {})) { const e = $(`#e-${k}`); if (e) { e.textContent = v; any = true; } }
  if (!any) { $('#save-error').textContent = err.message; $('#save-error').hidden = false; }
  else { const first = document.querySelector('.err:not(:empty)'); first?.scrollIntoView({ block: 'center' }); }
}
const busy = (on) => { for (const id of ['save', 'publish', 'unpublish']) $(`#${id}`).disabled = on || (id === 'publish' && me.agent.status !== 'active'); };

async function save(quiet = false) {
  clearErrors(); busy(true);
  try {
    await api('save', { method: 'POST', json: { draft: collect() } });
    dirty = false; $('#saved').textContent = 'Draf disimpan.';
    if (!quiet) toast('Draf disimpan.');
    return true;
  } catch (e) { showErrors(e); return false; } finally { busy(false); }
}
async function publish() {
  if (!(await save(true))) return;
  busy(true);
  try {
    await api('publish', { method: 'POST', json: {} });
    me = await api('me');
    refreshStatus(); toast('Halaman anda telah diterbitkan.');
  } catch (e) { showErrors(e); } finally { busy(false); }
}
async function unpublish() {
  if (!confirm('Nyahterbit halaman? Pautan anda akan menunjukkan “Halaman tidak dijumpai” sehingga diterbitkan semula.')) return;
  busy(true);
  try {
    await api('unpublish', { method: 'POST', json: {} });
    me = await api('me'); refreshStatus(); toast('Halaman dinyahterbit.');
  } catch (e) { showErrors(e); } finally { busy(false); }
}

// ── images ─────────────────────────────────────────────
function renderImgs() {
  const root = $('#imgs'); root.innerHTML = '';
  for (const s of SLOTS) {
    const box = document.createElement('div'); box.className = 'img';
    const b = document.createElement('b'); b.textContent = s.label;
    box.append(b);
    if (imgs[s.key]) { const i = document.createElement('img'); i.src = imgs[s.key]; i.alt = ''; box.append(i); }
    else { const p = document.createElement('div'); p.className = 'ph'; p.textContent = 'Gambar asal'; box.append(p); }
    const row = document.createElement('div'); row.className = 'row';
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp'; inp.id = `file-${s.key}`;
    const pick = document.createElement('label'); pick.className = 'btn btn-ghost btn-sm'; pick.htmlFor = inp.id; pick.textContent = imgs[s.key] ? 'Tukar' : 'Muat naik';
    pick.tabIndex = 0; pick.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
    row.append(inp, pick);
    if (imgs[s.key]) {
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn btn-ghost btn-sm'; rm.textContent = 'Guna gambar asal';
      rm.onclick = () => { imgs[s.key] = null; renderImgs(); changed(); };
      row.append(rm);
    }
    inp.addEventListener('change', () => inp.files[0] && upload(s, inp.files[0], pick));
    box.append(row); root.append(box);
  }
}

async function shrink(file, max) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Fail ini bukan gambar yang sah.');
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); // re-encoding also strips EXIF/location data
  bmp.close?.();
  const enc = (type, q) => new Promise((ok) => c.toBlob(ok, type, q));
  for (const type of ['image/webp', 'image/jpeg']) {
    for (const q of [0.85, 0.7, 0.55]) {
      const b = await enc(type, q);
      if (b && b.type === type && b.size <= 1.9 * 1024 * 1024) return b;
    }
  }
  throw new Error('Gambar terlalu besar. Cuba gambar yang lebih kecil.');
}
async function upload(slot, file, label) {
  $('#e-images').textContent = '';
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { $('#e-images').textContent = 'Hanya JPG, PNG atau WebP.'; return; }
  if (file.size > 25 * 1024 * 1024) { $('#e-images').textContent = 'Fail terlalu besar (maks 25 MB).'; return; }
  label.textContent = 'Memuat naik…';
  try {
    const blob = await shrink(file, slot.max);
    const r = await api('upload', { method: 'POST', raw: blob, type: blob.type });
    imgs[slot.key] = r.url;
    renderImgs(); changed();
  } catch (e) { $('#e-images').textContent = e.message; renderImgs(); }
}

// ── stats / admin ──────────────────────────────────────
async function loadStats() {
  try {
    const s = await api('stats');
    const kp = [
      [s.total, 'Jumlah pesanan'], [s.paid, 'Dibayar'], [s.pending, 'Belum dibayar'],
      [`RM${rm2(s.revenue_sen)}`, 'Jumlah jualan'], [`RM${rm2(s.margin_sen)}`, 'Margin anda'],
      [s.paid_30d, 'Dibayar (30 hari)'], [`RM${rm2(s.margin_30d_sen)}`, 'Margin (30 hari)'],
    ];
    $('#kpis').innerHTML = '';
    for (const [v, l] of kp) { const d = document.createElement('div'); d.className = 'kpi'; const b = document.createElement('b'); b.textContent = v; const sp = document.createElement('span'); sp.textContent = l; d.append(b, sp); $('#kpis').append(d); }
    const tb = $('#orders tbody'); tb.innerHTML = '';
    $('#orders-empty').hidden = s.recent.length > 0;
    for (const o of s.recent) {
      const tr = document.createElement('tr');
      const cells = [new Date(o.at).toLocaleString('ms-MY'), o.who, `RM${rm2(o.amount_sen)}`, o.status === 'paid' ? 'Dibayar' : 'Belum dibayar'];
      cells.forEach((t, i) => { const td = document.createElement('td'); td.textContent = t; if (i === 3) td.className = `st-${o.status}`; tr.append(td); });
      tb.append(tr);
    }
  } catch (e) { toast(e.message); }
}
async function loadAdmin() {
  try {
    const { agents } = await api('admin_list');
    const tb = $('#agents tbody'); tb.innerHTML = '';
    for (const a of agents) {
      const tr = document.createElement('tr');
      for (const t of [a.brand, `/a/${a.slug}`, a.status]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); }
      const td = document.createElement('td');
      for (const [st, lbl] of [['active', 'Luluskan'], ['suspended', 'Gantung']]) {
        if (a.status === st) continue;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-ghost btn-sm'; b.textContent = lbl;
        b.onclick = async () => { b.disabled = true; try { await api('admin_set', { method: 'POST', json: { slug: a.slug, status: st } }); toast('Dikemas kini.'); loadAdmin(); } catch (e) { toast(e.message); b.disabled = false; } };
        td.append(b, ' ');
      }
      tr.append(td); tb.append(tr);
    }
  } catch (e) { toast(e.message); }
}
