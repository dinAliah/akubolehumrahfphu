import { CONFIG } from './config.js';
import { icon, logoSvg, esc } from './ui.js';
import * as store from './store.js';

const $ = (s) => document.querySelector(s);

// logo
$('#logo').innerHTML = `${logoSvg}<span>${CONFIG.brand}</span>`;
$('#yr').textContent = new Date().getFullYear();

// learning formats
const bundle = [
  { ic: 'book', t: 'eBook', d: 'Panduan bertulis & PDF' },
  { ic: 'audio', t: 'Audio', d: 'Doa & bacaan, boleh didengar semula' },
  { ic: 'video', t: 'Video', d: 'Tutorial setiap rukun Umrah' },
];
$('#learning').innerHTML = bundle
  .map((b, i) => `<article class="learning-card"><span class="learning-number">0${i + 1}</span><div class="learning-icon">${icon(b.ic, 28)}</div><h3>${b.t}</h3><p>${b.d}</p></article>`)
  .join('');

// what's inside
const inside = [
  { ic: 'book', t: 'eBook Panduan', p: 'Panduan langkah demi langkah yang mudah difahami.',
    li: ['Niat, ihram dan miqat', 'Tawaf, saie dan tahalul', 'Senarai semak barang & persediaan', 'Boleh dibaca dalam laman atau muat turun PDF'] },
  { ic: 'audio', t: 'Audio Doa & Bacaan', p: 'Dengar dan ulang sehingga lancar, walaupun semasa memandu.',
    li: ['Talbiah dan doa-doa utama', 'Kelajuan boleh dilaraskan', 'Dengar di telefon, bila-bila masa', 'Simpan kemajuan anda'] },
  { ic: 'video', t: 'Video Tutorial', p: 'Lihat sendiri bagaimana setiap langkah dilakukan.',
    li: ['Senarai main mengikut turutan rukun', 'Penjelasan ringkas & jelas', 'Tonton semula sebanyak mana perlu', 'Tanda video yang telah selesai'] },
];
$('#inside').innerHTML = inside
  .map((c) => `<article class="card"><div class="ic">${icon(c.ic, 28)}</div><h3>${c.t}</h3><p>${c.p}</p><ul>${c.li.map((x) => `<li>${x}</li>`).join('')}</ul></article>`)
  .join('');

// pricing
const { currency, amount, original } = CONFIG.price;
$('#price-now').textContent = `${currency}${amount}`;
$('#price-old').textContent = original ? `${currency}${original}` : '';
$('#perks').innerHTML = CONFIG.perks.map((p) => `<li>${esc(p)}</li>`).join('');

// testimonials
$('#quotes').innerHTML = CONFIG.testimonials
  .map((t) => `<figure class="card quote"><blockquote>${esc(t.quote)}</blockquote>
    <figcaption class="who"><span class="avatar" aria-hidden="true">${esc(t.name[0] || '?')}</span><span><b>${esc(t.name)}</b><small>${esc(t.place)}</small></span></figcaption></figure>`)
  .join('');

// faq
$('#faqs').innerHTML = CONFIG.faq
  .map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`)
  .join('');

// ── buy flow ───────────────────────────────────────────────
let user = null;
(async () => {
  user = await store.getUser();
  if (user) {
    const a = $('#nav-account');
    a.textContent = 'Kawasan Ahli';
    a.href = '/app.html';
    if (await store.hasAccess(user)) {
      document.querySelectorAll('[data-buy]').forEach((b) => {
        b.textContent = 'Buka Kawasan Ahli';
        if (b.tagName === 'A') b.href = '/app.html';
      });
    }
  }
})();

async function buy(btn) {
  if (!user) { location.href = '/login.html?next=buy&mode=signup'; return; }
  if (await store.hasAccess(user)) { location.href = '/app.html'; return; }
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'Sila tunggu…';
  try {
    if (await store.startCheckout(user)) location.href = '/app.html#/dashboard?paid=1';
  } catch (e) {
    alert(e.message);
    btn.disabled = false;
    btn.textContent = old;
  }
}
document.querySelectorAll('[data-buy]').forEach((b) =>
  b.addEventListener('click', (e) => {
    if (b.getAttribute('href') === '#harga') return; // hero button just scrolls
    e.preventDefault();
    buy(b);
  }));
