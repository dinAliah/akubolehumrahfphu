import { CONFIG } from './config.js';
import { logoSvg } from './ui.js';
import * as store from './store.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
let mode = params.get('mode') === 'signup' ? 'up' : 'in';

$('#logo').innerHTML = `${logoSvg}<span>${CONFIG.brand}</span>`;
$('#demo-flag').hidden = !store.isDemo;

function show(text, kind = 'err') {
  const m = $('#msg');
  m.hidden = !text;
  m.className = 'msg ' + kind;
  m.textContent = text || '';
}

function setMode(m) {
  mode = m;
  const up = m === 'up';
  $('#tab-in').setAttribute('aria-selected', String(!up));
  $('#tab-up').setAttribute('aria-selected', String(up));
  $('#f-name').hidden = !up;
  $('#title').textContent = up ? 'Cipta akaun anda' : 'Selamat kembali';
  $('#sub').textContent = up ? 'Daftar untuk mula belajar dan membeli akses.' : 'Log masuk untuk teruskan pembelajaran anda.';
  $('#submit').textContent = up ? 'Daftar' : 'Log Masuk';
  $('#password').autocomplete = up ? 'new-password' : 'current-password';
  show('');
}
$('#tab-in').onclick = () => setMode('in');
$('#tab-up').onclick = () => setMode('up');
setMode(mode);

async function afterAuth(user) {
  // came from "Beli": go straight to payment; otherwise member area
  if (params.get('next') === 'buy' && !(await store.hasAccess(user))) {
    if (await store.startCheckout(user)) location.href = '/app.html#/dashboard?paid=1';
    return;
  }
  location.href = '/app.html';
}

(async () => { const u = await store.getUser(); if (u) afterAuth(u); })();

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  if (mode === 'up' && !f.name?.trim()) return show('Sila masukkan nama anda.');
  if (!/^\S+@\S+\.\S+$/.test(f.email || '')) return show('Sila masukkan emel yang sah.');
  if ((f.password || '').length < 6) return show('Kata laluan sekurang-kurangnya 6 aksara.');

  const btn = $('#submit');
  btn.disabled = true;
  try {
    if (mode === 'up') {
      const r = await store.signUp(f);
      if (r.needsConfirm) { show('Akaun dicipta. Semak emel anda untuk mengesahkan, kemudian log masuk.', 'ok'); btn.disabled = false; return; }
      return afterAuth(r.user);
    }
    afterAuth(await store.signIn(f));
  } catch (err) {
    show(err.message);
    btn.disabled = false;
  }
});
