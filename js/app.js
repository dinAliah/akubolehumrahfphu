import { CONFIG } from './config.js';
import { icon, logoSvg, esc, toast, fmtTime } from './ui.js';
import * as store from './store.js';
import { chapters, tracks, videos, EBOOK_PDF } from './content.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');
let user = null;
let access = false;
let cleanup = () => {};

const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', ic: 'home' },
  { id: 'ebook', label: 'eBook', ic: 'book' },
  { id: 'audio', label: 'Audio', ic: 'audio' },
  { id: 'video', label: 'Video', ic: 'video' },
  { id: 'profile', label: 'Profil', ic: 'user' },
];

// ── boot ─────────────────────────────────────────────────
(async () => {
  user = await store.getUser();
  if (!user) { location.replace('/login.html'); return; }
  access = await store.hasAccess(user);
  $('#app').hidden = false;
  window.addEventListener('hashchange', render);
  if (!location.hash) location.hash = '#/dashboard';
  render();
})();

const parse = () => {
  const [path, q] = location.hash.slice(2).split('?');
  return { id: path || 'dashboard', q: new URLSearchParams(q || '') };
};

function sidebar(active) {
  $('#side').innerHTML = `
    <a href="/" class="logo">${logoSvg}<span>${CONFIG.brand}</span></a>
    ${ROUTES.map((r) => `<a class="link" href="#/${r.id}" ${r.id === active ? 'aria-current="page"' : ''}>${icon(r.ic)}<span>${r.label}</span></a>`).join('')}
    <span class="spacer"></span>
    <div class="me"><b>${esc(user.name)}</b>${esc(user.email)}<br><a href="#" id="logout" style="color:var(--gold-soft)">Log keluar</a></div>`;
  $('#logout').onclick = async (e) => { e.preventDefault(); await store.signOut(); location.href = '/'; };
}

async function render() {
  cleanup(); cleanup = () => {};
  const { id, q } = parse();
  const route = ROUTES.find((r) => r.id === id) ? id : 'dashboard';
  sidebar(route);

  // arriving back from payment: webhook may take a few seconds
  if (q.get('paid') && !access) { await waitForPayment(); }

  if (!access && route !== 'profile') return renderLocked();
  window.scrollTo(0, 0);
  await { dashboard, ebook, audio, video, profile }[route](q);
  view.focus({ preventScroll: true });
}

async function waitForPayment() {
  view.innerHTML = `<div class="panel lock"><h2>Mengesahkan pembayaran…</h2><p>Sebentar sahaja. Akses anda sedang diaktifkan.</p></div>`;
  for (let i = 0; i < 12 && !access; i++) {
    access = await store.hasAccess(user);
    if (!access) await new Promise((r) => setTimeout(r, 1500));
  }
}

function renderLocked() {
  const { currency, amount } = CONFIG.price;
  view.innerHTML = `<div class="panel lock">
    <div style="color:var(--gold-deep);display:grid;place-items:center;margin-bottom:.8rem">${icon('lock', 44)}</div>
    <h2>Kandungan ini untuk ahli sahaja</h2>
    <p>Dapatkan akses penuh kepada eBook, audio dan video dengan satu bayaran ${currency}${amount}.</p>
    <button class="btn btn-gold" id="buy" type="button">Beli Akses Sekarang</button>
  </div>`;
  $('#buy').onclick = async (e) => {
    e.target.disabled = true;
    try {
      if (await store.startCheckout(user)) { access = true; location.hash = '#/dashboard'; render(); toast('Terima kasih! Akses anda telah dibuka.'); }
    } catch (err) { toast(err.message); e.target.disabled = false; }
  };
}

// ── progress helpers ─────────────────────────────────────
const totals = () => chapters.length + tracks.length + videos.length;
function pct(p) {
  const done = Object.keys(p.ebook).length + Object.keys(p.audio).length + Object.keys(p.video).length;
  return Math.round((done / totals()) * 100);
}

// ── DASHBOARD ────────────────────────────────────────────
async function dashboard(q) {
  const p = store.getProgress(user);
  const prof = await store.getProfile(user);
  const percent = pct(p);
  const days = prof.umrahDate ? Math.ceil((new Date(prof.umrahDate) - new Date().setHours(0, 0, 0, 0)) / 864e5) : null;
  const next = nextUp(p);
  view.innerHTML = `
    <h1 class="page-title">Assalamualaikum, ${esc(user.name.split(' ')[0])} 👋</h1>
    <p class="page-sub">${q.get('paid') ? 'Terima kasih atas pembelian anda! Semoga ilmu ini bermanfaat.' : 'Teruskan persediaan Umrah anda hari ini.'}</p>
    <div class="stats">
      <div class="panel stat"><b>${percent}%</b><span>Kemajuan keseluruhan</span><div class="bar" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${percent}%"></i></div></div>
      <div class="panel stat"><b>${days === null ? '—' : days > 0 ? days : days === 0 ? 'Hari ini' : '✓'}</b><span>${days === null ? 'Tetapkan tarikh Umrah di Profil' : days > 0 ? 'hari lagi ke Umrah anda' : 'Semoga Umrah anda diterima'}</span></div>
      <div class="panel stat"><b>${Object.keys(p.ebook).length}/${chapters.length} · ${Object.keys(p.audio).length}/${tracks.length} · ${Object.keys(p.video).length}/${videos.length}</b><span>Bab · Audio · Video selesai</span></div>
    </div>
    ${next ? `<a class="panel tile" style="display:flex;gap:1rem;align-items:center" href="#/${next.kind}?id=${next.id}">
      <span class="ic" style="margin:0">${icon(next.ic)}</span><span><span style="color:var(--gold-deep);font-weight:700;font-size:.8rem;letter-spacing:.08em;text-transform:uppercase">Seterusnya</span><b style="display:block">${esc(next.title)}</b><span>${next.label}</span></span></a>`
      : `<div class="panel"><b>MasyaAllah, semua modul telah selesai!</b> Anda boleh mengulang kaji bila-bila masa.</div>`}
    <div class="tiles">
      <a class="tile" href="#/ebook"><div class="ic">${icon('book')}</div><b>eBook</b><span>${chapters.length} bab · baca atau muat turun</span></a>
      <a class="tile" href="#/audio"><div class="ic">${icon('audio')}</div><b>Audio</b><span>${tracks.length} bacaan & doa</span></a>
      <a class="tile" href="#/video"><div class="ic">${icon('video')}</div><b>Video</b><span>${videos.length} tutorial</span></a>
    </div>`;
}

function nextUp(p) {
  const c = chapters.find((x) => !p.ebook[x.id]);
  if (c) return { kind: 'ebook', id: c.id, ic: 'book', title: c.title, label: 'Sambung membaca eBook' };
  const v = videos.find((x) => !p.video[x.id]);
  if (v) return { kind: 'video', id: v.id, ic: 'video', title: v.title, label: 'Tonton video seterusnya' };
  const a = tracks.find((x) => !p.audio[x.id]);
  if (a) return { kind: 'audio', id: a.id, ic: 'audio', title: a.title, label: 'Dengar audio seterusnya' };
  return null;
}

// ── EBOOK ────────────────────────────────────────────────
async function ebook(q) {
  let idx = Math.max(0, chapters.findIndex((c) => c.id === q.get('id')));
  let fs = Number(localStorage.getItem('abu_fs')) || 1.1;

  const draw = () => {
    const p = store.getProgress(user);
    const c = chapters[idx];
    view.innerHTML = `
      <h1 class="page-title">eBook</h1>
      <p class="page-sub">Baca terus di sini atau muat turun PDF untuk dibawa bersama.</p>
      <div class="reader">
        <nav class="toc" aria-label="Bab">${chapters.map((x, i) =>
          `<button type="button" data-i="${i}" ${i === idx ? 'aria-current="true"' : ''}><span class="dot ${p.ebook[x.id] ? 'done' : ''}"></span>${esc(x.title)}</button>`).join('')}</nav>
        <article class="panel">
          <div class="reader-tools">
            <span><button class="btn btn-ghost btn-sm" data-fs="-0.1" aria-label="Kecilkan teks" type="button">A−</button>
            <button class="btn btn-ghost btn-sm" data-fs="0.1" aria-label="Besarkan teks" type="button">A+</button></span>
            <button class="btn btn-green btn-sm" id="pdf" type="button">${icon('dl', 18)} Muat turun PDF</button>
          </div>
          <div class="reader-body" style="--fs:${fs}rem">${c.html}</div>
          <div class="reader-nav">
            <button class="btn btn-ghost btn-sm" id="prev" type="button" ${idx === 0 ? 'disabled' : ''}>← Sebelum</button>
            <button class="btn btn-gold btn-sm" id="next" type="button">${p.ebook[c.id] ? (idx < chapters.length - 1 ? 'Seterusnya →' : 'Selesai ✓') : (idx < chapters.length - 1 ? 'Tandakan selesai & seterusnya →' : 'Tandakan selesai ✓')}</button>
          </div>
        </article>
      </div>`;
    store.setLast(user, 'ebook', c.id);
    view.querySelectorAll('.toc button').forEach((b) => (b.onclick = () => { idx = +b.dataset.i; draw(); }));
    view.querySelectorAll('[data-fs]').forEach((b) => (b.onclick = () => {
      fs = Math.min(1.6, Math.max(0.9, fs + +b.dataset.fs)); localStorage.setItem('abu_fs', fs);
      view.querySelector('.reader-body').style.setProperty('--fs', fs + 'rem');
    }));
    $('#prev').onclick = () => { idx--; draw(); };
    $('#next').onclick = () => { store.markDone(user, 'ebook', c.id); if (idx < chapters.length - 1) idx++; else toast('Bab terakhir selesai. MasyaAllah!'); draw(); window.scrollTo(0, 0); };
    $('#pdf').onclick = async () => {
      try {
        const url = await store.mediaUrl(EBOOK_PDF);
        if (!url) return toast('Fail PDF belum dimuat naik. Lihat README.');
        window.open(url, '_blank', 'noopener');
      } catch (e) { toast(e.message); }
    };
  };
  draw();
}

// ── AUDIO ────────────────────────────────────────────────
async function audio(q) {
  let idx = Math.max(0, tracks.findIndex((t) => t.id === q.get('id')));
  const a = new Audio();
  a.preload = 'metadata';
  cleanup = () => { a.pause(); a.src = ''; };

  view.innerHTML = `<h1 class="page-title">Audio</h1><p class="page-sub">Dengar dan ulang bacaan sehingga lancar.</p>
    <div class="player">
      <div class="now">
        <small>Sedang dimainkan</small><h2 id="a-title"></h2><small id="a-note"></small>
        <input class="seek" id="seek" type="range" min="0" max="100" value="0" step="0.1" aria-label="Kedudukan audio">
        <div class="times"><span id="cur">0:00</span><span id="dur">0:00</span></div>
        <div class="ctrl">
          <button type="button" id="prev" aria-label="Sebelumnya">${icon('prev', 20)}</button>
          <button type="button" id="play" class="play" aria-label="Main">${icon('play', 26)}</button>
          <button type="button" id="next" aria-label="Seterusnya">${icon('next', 20)}</button>
          <select id="rate" aria-label="Kelajuan"><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select>
        </div>
      </div>
      <div class="list" id="list"></div>
    </div>`;

  const list = () => {
    const p = store.getProgress(user);
    $('#list').innerHTML = tracks.map((t, i) =>
      `<button class="item" type="button" data-i="${i}" ${i === idx ? 'aria-current="true"' : ''}><span class="n ${p.audio[t.id] ? 'done' : ''}">${p.audio[t.id] ? '✓' : i + 1}</span><span><b>${esc(t.title)}</b><span>${esc(t.note)}</span></span></button>`).join('');
    $('#list').querySelectorAll('.item').forEach((b) => (b.onclick = () => load(+b.dataset.i, true)));
  };

  async function load(i, autoplay) {
    idx = (i + tracks.length) % tracks.length;
    const t = tracks[idx];
    $('#a-title').textContent = t.title; $('#a-note').textContent = t.note;
    try { a.src = await store.mediaUrl(t); } catch (e) { return toast(e.message); }
    a.playbackRate = +$('#rate').value;
    store.setLast(user, 'audio', t.id);
    list();
    if (autoplay) a.play().catch(() => {});
  }

  a.ontimeupdate = () => {
    if (a.duration) {
      $('#seek').value = (a.currentTime / a.duration) * 100;
      $('#cur').textContent = fmtTime(a.currentTime); $('#dur').textContent = fmtTime(a.duration);
    }
  };
  a.onplay = () => ($('#play').innerHTML = icon('pause', 26));
  a.onpause = () => ($('#play').innerHTML = icon('play', 26));
  a.onended = () => { store.markDone(user, 'audio', tracks[idx].id); list(); if (idx < tracks.length - 1) load(idx + 1, true); };
  $('#seek').oninput = (e) => { if (a.duration) a.currentTime = (e.target.value / 100) * a.duration; };
  $('#play').onclick = () => (a.paused ? a.play().catch(() => toast('Tidak dapat memainkan audio.')) : a.pause());
  $('#prev').onclick = () => load(idx - 1, true);
  $('#next').onclick = () => load(idx + 1, true);
  $('#rate').onchange = (e) => (a.playbackRate = +e.target.value);
  load(idx, false);
}

// ── VIDEO ────────────────────────────────────────────────
async function video(q) {
  let idx = Math.max(0, videos.findIndex((v) => v.id === q.get('id')));
  view.innerHTML = `<h1 class="page-title">Video</h1><p class="page-sub">Tonton mengikut turutan untuk hasil terbaik.</p>
    <div class="player">
      <div class="now">
        <video id="vid" controls playsinline preload="metadata" controlsList="nodownload"></video>
        <h2 id="v-title" style="margin-top:1rem"></h2><small id="v-note"></small>
        <div style="margin-top:1rem"><button class="btn btn-gold btn-sm" id="done" type="button"></button></div>
      </div>
      <div class="list" id="list"></div>
    </div>`;
  const vid = $('#vid');
  cleanup = () => { vid.pause(); vid.removeAttribute('src'); vid.load(); };

  const list = () => {
    const p = store.getProgress(user);
    $('#list').innerHTML = videos.map((v, i) =>
      `<button class="item" type="button" data-i="${i}" ${i === idx ? 'aria-current="true"' : ''}><span class="n ${p.video[v.id] ? 'done' : ''}">${p.video[v.id] ? '✓' : i + 1}</span><span><b>${esc(v.title)}</b><span>${esc(v.note)}</span></span></button>`).join('');
    $('#list').querySelectorAll('.item').forEach((b) => (b.onclick = () => load(+b.dataset.i, true)));
    $('#done').textContent = p.video[videos[idx].id] ? 'Batal tanda selesai' : 'Tandakan selesai';
  };

  async function load(i, autoplay) {
    idx = i;
    const v = videos[idx];
    $('#v-title').textContent = v.title; $('#v-note').textContent = v.note;
    try { vid.src = await store.mediaUrl(v); } catch (e) { return toast(e.message); }
    store.setLast(user, 'video', v.id);
    list();
    if (autoplay) vid.play().catch(() => {});
  }
  vid.onended = () => { store.markDone(user, 'video', videos[idx].id); list(); if (idx < videos.length - 1) load(idx + 1, true); };
  $('#done').onclick = () => { const v = videos[idx]; store.markDone(user, 'video', v.id, !store.getProgress(user).video[v.id]); list(); };
  load(idx, false);
}

// ── PROFILE ──────────────────────────────────────────────
async function profile() {
  const p = await store.getProfile(user);
  view.innerHTML = `<h1 class="page-title">Profil</h1><p class="page-sub">Kemas kini maklumat anda dan tetapkan tarikh Umrah.</p>
    <form class="panel" id="pf" novalidate>
      <div class="form2">
        <div class="field"><label for="n">Nama penuh</label><input id="n" name="name" value="${esc(p.name)}" autocomplete="name" required></div>
        <div class="field"><label for="e">Emel</label><input id="e" value="${esc(user.email)}" disabled></div>
        <div class="field"><label for="ph">No. telefon</label><input id="ph" name="phone" value="${esc(p.phone)}" inputmode="tel" autocomplete="tel"></div>
        <div class="field"><label for="d">Tarikh Umrah (jika ada)</label><input id="d" name="umrahDate" type="date" value="${esc(p.umrahDate)}"></div>
      </div>
      <div style="display:flex;gap:.8rem;flex-wrap:wrap"><button class="btn btn-green" type="submit">Simpan</button>
      <span style="align-self:center;color:var(--muted);font-size:.9rem">Status: ${access ? '✅ Ahli aktif' : 'Belum membeli'}</span></div>
    </form>`;
  $('#pf').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!f.name.trim()) return toast('Nama diperlukan.');
    try { await store.saveProfile(user, f); user.name = f.name.trim(); sidebar('profile'); toast('Profil disimpan.'); }
    catch (err) { toast(err.message); }
  };
}
