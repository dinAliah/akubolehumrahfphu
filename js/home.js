import { CONFIG } from './config.js';
import { esc } from './ui.js';
import { initCheckout } from './checkout.js';

const $ = (s) => document.querySelector(s);
const { currency, amount, original } = CONFIG.price;
const priceText = `${currency}${amount}`;

// price + contact
$('#price-now').textContent = priceText;
$('#price-old').textContent = original ? `${currency}${original}` : '';
$('#hero-price').textContent = `· ${priceText}`;
$('#bar-price').textContent = priceText;
$('#yr').textContent = new Date().getFullYear();

const wa = `https://wa.me/${CONFIG.whatsapp.number}?text=${encodeURIComponent('Salam, saya nak tanya tentang Starter Kit Aku Boleh Umrah.')}`;
$('#wa-top').href = wa;
$('#wa-foot').href = wa;
$('#wa-foot').textContent = CONFIG.whatsapp.display;

// content (all values escaped)
$('#stats').innerHTML = CONFIG.stats.map((s) => `<li><b>${esc(s.n)}</b><span>${esc(s.l)}</span></li>`).join('');
$('#perks').innerHTML = CONFIG.perks.map((p) => `<li>${esc(p)}</li>`).join('');
$('#chapters').innerHTML = CONFIG.chapters
  .map(([t, d], i) => `<li><span class="bab">Bab ${i + 1}</span><div><b>${esc(t)}</b><small>${esc(d)}</small></div></li>`)
  .join('');
$('#faqs').innerHTML = CONFIG.faq
  .map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`)
  .join('');

if (CONFIG.testimonials.length) {
  $('#testimoni').hidden = false;
  $('#quotes').innerHTML = CONFIG.testimonials
    .map((t) => `<figure class="card card-dark quote"><blockquote>${esc(t.quote)}</blockquote><figcaption><b>${esc(t.name)}</b> <small>${esc(t.place)}</small></figcaption></figure>`)
    .join('');
}

// gallery
const gallery = $('#gallery');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.querySelectorAll('[data-gal]').forEach((b) =>
  b.addEventListener('click', () => {
    gallery.scrollBy({ left: Number(b.dataset.gal) * gallery.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
  }));
gallery.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    gallery.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * gallery.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
    e.preventDefault();
  }
});

// sticky buy bar: only while neither the hero buttons nor the price card are on screen
const bar = $('#buybar');
const seen = new Set();
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target)));
  bar.hidden = seen.size > 0;
}, { threshold: 0.2 });
io.observe($('.hero .cta-row'));
io.observe($('#harga .price-card'));

initCheckout({ priceText });
