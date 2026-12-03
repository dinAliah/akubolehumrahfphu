// Gmail gate for the home page. Visitors sign in with Google; the server verifies the Google token
// (api/log-akses.js), records who visited in a Google Sheet, and returns a signed 30-day session token.
// Nothing secret lives here: the client ID is public by design.
import { CONFIG } from './config.js';

const KEY = 'abu_site';
const API = '/api/log-akses';
const REVISIT_MS = 30 * 60 * 1000;   // a returning visitor is logged again after 30 minutes
const root = document.documentElement;
const clientId = CONFIG.googleClientId;
const skip = /^\/a\//.test(location.pathname) || root.getAttribute('data-gate') !== 'on'; // reseller storefronts and "off" are not gated

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode: they will be asked again next visit */ } };
const clear = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
const valid = (s) => !!(s && s.t && s.exp > Date.now());

const ctx = () => ({
  page: (location.pathname + location.search).slice(0, 200),
  ref: (document.referrer || '').slice(0, 200),
});

async function post(body) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...ctx(), ...body }),
    keepalive: true,
  });
  let data = null;
  try { data = await r.json(); } catch { /* empty body */ }
  return { status: r.status, data };
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}

function unlock() {
  document.getElementById('gate')?.remove();
  root.classList.remove('gate-lock');
}

function toast(text) {
  const t = el('div', { class: 'gate-toast', role: 'status', text });
  document.body.append(t);
  setTimeout(() => t.remove(), 4500);
}

function addLogout(s) {
  const foot = document.querySelector('.foot-in');
  if (!foot || document.getElementById('gate-out')) return;
  const a = el('a', { id: 'gate-out', href: '#', class: 'gate-out', text: `Log keluar${s?.e ? ' (' + s.e + ')' : ''}` });
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    clear();
    try { sessionStorage.setItem('abu_noauto', '1'); } catch { /* ignore */ }
    location.reload();
  });
  foot.append(a);
}

function showGate() {
  root.classList.add('gate-lock');
  const btn = el('div', { id: 'gate-btn', class: 'gate-btn' });
  const msg = el('p', { id: 'gate-msg', class: 'gate-msg', role: 'status', 'aria-live': 'polite' });
  const card = el('div', { class: 'gate-card' },
    el('img', { class: 'gate-logo', src: '/assets/img/logo-fphu-v2.webp', width: '640', height: '192', alt: 'Fakulti Pengurusan Haji & Umrah' }),
    el('p', { class: 'gate-kick', text: 'Selamat datang' }),
    el('h1', { id: 'gate-h', class: 'gate-h' }, 'Aku Boleh ', el('b', { text: 'Umrah' })),
    el('p', { class: 'gate-lead' }, 'Log masuk dengan ', el('b', { text: 'Gmail' }), ' untuk membuka laman dan tawaran Starter Kit.'),
    btn, msg,
    el('p', { class: 'gate-note' },
      'Apabila log masuk, kami merekod nama, emel Gmail, masa, lokasi umum dan jenis peranti anda untuk mengetahui siapa yang melawat laman ini. Lihat ',
      el('a', { href: '/privasi.html', text: 'Dasar Privasi' }), '.'));
  document.body.append(el('div', { id: 'gate', class: 'gate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gate-h' }, card));

  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('is-bad', !!bad); };

  const fallback = () => {
    say('Log masuk Google tidak dapat dimuatkan (mungkin disekat oleh pelayar atau sambungan anda).', true);
    const go = el('button', { type: 'button', class: 'btn btn-ghost', text: 'Teruskan tanpa log masuk' });
    go.addEventListener('click', unlock);
    card.append(go);
  };

  async function onCredential(resp) {
    say('Mengesahkan akaun Google anda…');
    try {
      const { status, data } = await post({ credential: resp.credential, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (status === 200 && data?.ok) {
        if (data.token) write({ t: data.token, e: data.email, n: data.name, exp: data.exp, last: Date.now() });
        unlock();
        addLogout({ e: data.email });
        toast(`Selamat datang${data.name ? ', ' + String(data.name).split(' ')[0] : ''}.`);
      } else if (status === 429) {
        say('Terlalu banyak percubaan. Sila cuba lagi sebentar lagi.', true);
      } else {
        say('Log masuk tidak berjaya. Sila cuba lagi.', true);
      }
    } catch {
      say('Tiada sambungan ke pelayan. Sila cuba lagi.', true);
    }
  }

  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.async = true;
  s.defer = true;
  const timer = setTimeout(() => { if (!window.google?.accounts?.id) fallback(); }, 8000);
  s.onerror = () => { clearTimeout(timer); fallback(); };
  s.onload = () => {
    clearTimeout(timer);
    let noauto = false;
    try { noauto = sessionStorage.getItem('abu_noauto') === '1'; } catch { /* ignore */ }
    const gid = window.google.accounts.id;
    gid.initialize({ client_id: clientId, callback: onCredential, auto_select: !noauto, cancel_on_tap_outside: false, use_fedcm_for_prompt: true });
    gid.renderButton(btn, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'left', locale: 'ms', width: 300 });
    if (!noauto) gid.prompt();
  };
  document.head.append(s);
}

async function boot() {
  if (skip) return;
  if (!clientId) { unlock(); return; } // not configured → never lock visitors out
  const s = read();
  if (valid(s)) {
    addLogout(s);
    if (Date.now() - (s.last || 0) > REVISIT_MS) {
      try {
        const { status } = await post({ token: s.t });
        if (status === 401) { clear(); showGate(); return; }
        if (status === 200) write({ ...s, last: Date.now() });
      } catch { /* offline: let them in */ }
    }
    return;
  }
  clear();
  showGate();
}

boot();
