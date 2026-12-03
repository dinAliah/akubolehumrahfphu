// Applies an agent's storefront content to the landing page. Used by home.js (live /a/<slug>)
// and by the dashboard preview (postMessage from the editor). Every text goes through textContent
// or esc(); colours are set through the CSS object model (allowed by our strict CSP) after a
// hex check, and image URLs must point at our own Supabase storage bucket.
import { CONFIG } from './config.js';
import { esc } from './ui.js';
import { HEX, inkOn, darkenFor } from './color.js';

const $ = (s) => document.querySelector(s);
const SAFE_IMG = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/agent-assets\/[0-9a-f-]{36}\/[a-f0-9]{16,64}\.(webp|jpg|png)$/;
const SAFE_IMG_DEV = /^http:\/\/localhost:\d+\/storage\/v1\/object\/public\/agent-assets\/[0-9a-f-]{36}\/[a-f0-9]{16,64}\.(webp|jpg|png)$/;
const okImg = (u) => typeof u === 'string' && (SAFE_IMG.test(u) || (location.hostname === 'localhost' && SAFE_IMG_DEV.test(u)));

export const fmtRM = (sen) => {
  const rm = sen / 100;
  return `RM${Number.isInteger(rm) ? rm : rm.toFixed(2)}`;
};

export function applyTheme(theme = {}) {
  const root = document.documentElement.style;
  const { accent, dark, light } = theme;
  if (![accent, dark, light].every((c) => HEX.test(c || ''))) return;
  root.setProperty('--gold', accent);
  root.setProperty('--black', dark);
  root.setProperty('--cream', light);
  root.setProperty('--btn-ink', inkOn(accent));
  root.setProperty('--gold-ink', darkenFor(accent, light, 4.5)); // accent text that stays readable on the light sections
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark);
}

/** Returns { priceText } for the checkout summary. */
export function applyStore(page, { slug = '' } = {}) {
  const base = CONFIG.price;
  const priceText = page.price_sen ? fmtRM(page.price_sen) : `${base.currency}${base.amount}`;
  const showOld = base.original && (!page.price_sen || page.price_sen < base.original * 100);

  applyTheme(page.theme);

  $('#price-now').textContent = priceText;
  $('#price-old').textContent = showOld ? `${base.currency}${base.original}` : '';
  $('#hero-price').textContent = `· ${priceText}`;
  $('#hp-now').textContent = priceText;
  $('#hp-old').textContent = showOld ? `${base.currency}${base.original}` : '';
  $('.hp-was').hidden = !showOld;
  $('#bar-price').textContent = priceText;

  // brand + title
  const brand = page.brand || CONFIG.brand;
  const title = page.title || CONFIG.brand;
  $('#h1').textContent = title;
  $('.hero-copy .chip').textContent = `Starter Kit Umrah · ${brand}`;
  $('.brand-text').textContent = brand;
  document.title = `${title} | ${brand}`;
  $('#final-h').textContent = 'Mulakan persediaan anda hari ini';
  $('#foot-org').textContent = `${brand} · ejen sah ${CONFIG.brand}`;
  if (page.lead) $('.hero-copy .lead').textContent = page.lead;
  const note = $('#agent-note');
  note.textContent = page.note || '';
  note.hidden = !page.note;

  // contact
  const num = page.whatsapp || CONFIG.whatsapp.number;
  const display = page.whatsapp ? `+${page.whatsapp}` : CONFIG.whatsapp.display;
  const wa = `https://wa.me/${num}?text=${encodeURIComponent(`Salam, saya nak tanya tentang Starter Kit ${CONFIG.brand}.`)}`;
  $('#wa-top').href = wa;
  $('#wa-foot').href = wa;
  $('#wa-foot').textContent = display;

  // lists
  const perks = page.perks?.length ? page.perks : CONFIG.perks;
  $('#perks').innerHTML = perks.map((p) => `<li>${esc(p)}</li>`).join('');
  const faq = page.faq?.length ? page.faq : CONFIG.faq;
  $('#faqs').innerHTML = faq.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');

  // images (validated; anything else keeps the default picture)
  if (okImg(page.hero_img)) {
    const img = $('.hero-art img');
    img.src = page.hero_img;
    img.alt = `${title} oleh ${brand}`;
  }
  const shots = document.querySelectorAll('.shot-img img');
  (page.gallery || []).forEach((u, i) => { if (okImg(u) && shots[i]) shots[i].src = u; });

  document.querySelectorAll('[data-fphu-only]').forEach((el) => { el.hidden = true; }); // early-bird quota / TikTok price are FPHU's own
  if (slug) document.body.dataset.agent = slug;
  return { priceText };
}
