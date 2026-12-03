import { CONFIG } from './config.js';
import { esc } from './ui.js';
import { initCheckout } from './checkout.js';
import { applyStore } from './storefront.js';

const $ = (s) => document.querySelector(s);
document.documentElement.classList.add('js');
const { currency, amount } = CONFIG.price;
const defaultPrice = `${currency}${amount}`;
$('#yr').textContent = new Date().getFullYear();

// /a/<slug> = a reseller storefront; anything else = the main FPHU page
const m = location.pathname.match(/^\/a\/([a-z0-9-]{3,30})\/?$/);
const slug = m ? m[1] : '';
const inPreview = new URLSearchParams(location.search).has('preview') && window.parent !== window;

const wa = `https://wa.me/${CONFIG.whatsapp.number}?text=${encodeURIComponent('Salam, saya nak tanya tentang Starter Kit Aku Boleh Umrah.')}`;
$('#price-now').textContent = defaultPrice;
$('#price-old').textContent = CONFIG.price.original ? `${currency}${CONFIG.price.original}` : '';
$('#hero-price').textContent = `· ${defaultPrice}`;
$('#hp-now').textContent = defaultPrice;
document.querySelectorAll('.js-postage').forEach((el) => { el.textContent = `${currency}${CONFIG.price.postage}`; });
$('#hp-old').textContent = CONFIG.price.original ? `${currency}${CONFIG.price.original}` : '';
$('#bar-price').textContent = defaultPrice;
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

// FPHU price comparison (hidden on agent pages by applyStore)
const rm = (n) => `${currency}${n}`;
$('#pc-orig').textContent = rm(CONFIG.price.original);
$('#pc-tt').textContent = rm(CONFIG.price.tiktok);
$('#pc-save').textContent = rm(CONFIG.price.original - amount);

// scrolling ribbon of chapter titles (duplicated once for a seamless loop)
const ribbon = CONFIG.chapters.map(([t]) => `<span>${esc(t)}</span>`).join('');
$('#track').innerHTML = ribbon + ribbon;

// count-up for the hero stats
document.querySelectorAll('#stats b').forEach((el) => {
  const n = Number(el.textContent);
  if (reduce || !Number.isFinite(n)) return;
  let t0 = null;
  const f = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / 1300); el.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); };
  el.textContent = '0';
  requestAnimationFrame(f);
});

// sparks drifting up behind the hero picture (positions set through the CSSOM, allowed by our CSP)
if (!reduce) {
  const stage = $('.hero .stage');
  for (let i = 0; i < 12; i++) {
    const sp = document.createElement('i');
    sp.className = 'spark';
    sp.style.setProperty('left', `${15 + Math.random() * 70}%`);
    sp.style.setProperty('top', `${55 + Math.random() * 40}%`);
    sp.style.setProperty('animation-delay', `${-Math.random() * 6}s`);
    stage.append(sp);
  }
}

// reveal on scroll
const revealEls = document.querySelectorAll('.sec-head,.card,.pc,.price-card,.show,.split,.chapters,.gallery,.faq,.pills');
if (!reduce && 'IntersectionObserver' in window) {
  revealEls.forEach((e) => e.classList.add('rv'));
  const ro = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('rv-on'); ro.unobserve(e.target); } }), { threshold: 0.08 });
  revealEls.forEach((e) => ro.observe(e));
}

// Baca / Dengar / Tonton tabs: auto-advance until the visitor takes over
const tabs = [...document.querySelectorAll('.tab')];
const panes = [...document.querySelectorAll('.pane')];
const dps = [...document.querySelectorAll('.dpane')];
let cur = 0, auto = !reduce, t0 = performance.now(), raf = 0;
const DUR = 7000;
function go(i, byUser) {
  cur = i;
  tabs.forEach((t, k) => { t.classList.toggle('is-on', k === i); t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
  panes.forEach((p, k) => p.classList.toggle('is-on', k === i));
  dps.forEach((p, k) => { p.hidden = k !== i; });
  if (byUser) { auto = false; tabs.forEach((t) => t.querySelector('.bar').style.setProperty('width', '0')); }
  t0 = performance.now();
}
function tick(t) {
  if (auto) {
    const k = Math.min(1, (t - t0) / DUR);
    tabs.forEach((b, j) => b.querySelector('.bar').style.setProperty('width', `${j === cur ? k * 100 : 0}%`));
    if (k >= 1) go((cur + 1) % tabs.length);
    raf = requestAnimationFrame(tick);
  } else raf = 0;
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => go(i, true));
  t.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    go(n, true); tabs[n].focus(); e.preventDefault();
  });
});
if (auto && 'IntersectionObserver' in window) {
  new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting && auto && !raf) { t0 = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!e.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; }
  }), { threshold: 0.3 }).observe($('.show'));
}

// sticky buy bar: only while neither the hero buttons nor the price card are on screen
const bar = $('#buybar');
const seen = new Set();
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target)));
  bar.hidden = seen.size > 0;
}, { threshold: 0.2 });
io.observe($('.hero .cta-row'));
io.observe($('#harga .price-card'));

const checkout = initCheckout({ priceText: defaultPrice, slug, disabled: inPreview, directUrl: !slug && !inPreview ? CONFIG.orderUrl || '' : '' });

async function boot() {
  if (inPreview) {
    // Dashboard preview: show exactly what the editor sends. Same-origin parent only; buying is switched off.
    document.body.classList.add('is-preview');
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== parent || e.data?.type !== 'abu-preview') return;
      const { priceText } = applyStore(e.data.page || {}, { slug: 'preview' });
      checkout.setPrice(priceText);
    });
    parent.postMessage({ type: 'abu-preview-ready' }, location.origin);
    return;
  }
  if (!slug) return;
  document.body.classList.add('store-loading');
  try {
    const r = await fetch(`/api/shop?slug=${encodeURIComponent(slug)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(String(r.status));
    const { page } = await r.json();
    const { priceText } = applyStore(page, { slug });
    checkout.setPrice(priceText);
  } catch {
    $('#utama').innerHTML = '<div class="notfound"><div><h1>Halaman tidak dijumpai</h1><p>Pautan ejen ini tidak aktif atau telah ditukar.</p><a class="btn btn-gold" href="/">Ke laman utama</a></div></div>';
    document.title = 'Halaman tidak dijumpai';
    const meta = document.createElement('meta'); meta.name = 'robots'; meta.content = 'noindex'; document.head.append(meta);
  } finally {
    document.body.classList.remove('store-loading');
  }
}
boot();

// Video "cara dapatkan akses": dipaparkan hanya jika CONFIG.aksesVideo diisi (cth. '/assets/media/akses.mp4')
{
  const box = document.getElementById('akses-video');
  const vid = document.getElementById('akses-vid');
  if (box && vid && CONFIG.aksesVideo) {
    vid.src = CONFIG.aksesVideo;
    if (CONFIG.aksesPoster) vid.poster = CONFIG.aksesPoster;
    box.hidden = false;
  }
}
