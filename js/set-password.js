// Landing page for the Supabase invite / password-reset e-mail link.
// supabase-js reads the one-time token from the URL and creates a session; we then ask for a new password.
import { CONFIG } from './config.js';
import { logoSvg } from './ui.js';
import * as store from './store.js';

const $ = (s) => document.querySelector(s);
$('#logo').innerHTML = `${logoSvg}<span>${CONFIG.brand}</span>`;

function show(text, kind = 'err') {
  const m = $('#msg');
  m.hidden = !text;
  m.className = 'msg ' + kind;
  m.textContent = text || '';
}

(async () => {
  if (store.isDemo) { show('Mod demo: tetapan kata laluan tidak tersedia.'); $('#form').hidden = true; return; }
  // Give supabase-js a moment to turn the URL token into a session.
  let user = null;
  for (let i = 0; i < 10 && !user; i++) {
    user = await store.getUser();
    if (!user) await new Promise((r) => setTimeout(r, 300));
  }
  if (!user) {
    show('Pautan ini tidak sah atau telah tamat tempoh. Sila minta pautan baharu melalui “Lupa kata laluan” di halaman log masuk.');
    $('#form').hidden = true;
  }
})();

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('#pw').value;
  if (pw.length < 8) return show('Kata laluan sekurang-kurangnya 8 aksara.');
  if (pw !== $('#pw2').value) return show('Kata laluan tidak sepadan.');
  $('#submit').disabled = true;
  try {
    await store.setPassword(pw);
    // The buyer portal is a separate domain (its own session), so send them there to sign in with the new password.
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    show(local ? 'Kata laluan disimpan. Membawa anda ke Kawasan Ahli…' : 'Kata laluan disimpan. Membawa anda ke portal ahli untuk log masuk…', 'ok');
    setTimeout(() => { location.href = local ? '/app.html' : CONFIG.portalUrl; }, 1200);
  } catch (err) {
    show(err.message);
    $('#submit').disabled = false;
  }
});
