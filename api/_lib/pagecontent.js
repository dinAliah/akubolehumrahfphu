// Validation and normalisation of everything an agent can edit. The browser is never trusted:
// /api/agent runs every draft through sanitizeDraft() before saving AND again before publishing.
import { HEX, lum, contrast } from './color.js';
import { allowedPrices } from './onpay.js';

export const DEFAULT_THEME = { accent: '#d6b25e', dark: '#0a0805', light: '#f5eddc' };
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
const RESERVED = new Set(['admin', 'api', 'a', 'app', 'login', 'ejen', 'agent', 'www', 'privasi', 'terima-kasih', 'set-password',
  'assets', 'css', 'js', 'scripts', 'supabase', 'index', 'fphu', 'fakulti', 'tabung-haji', 'abu', 'official', 'rasmi']);

const CTL = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
export const text = (v, max) => String(v ?? '').normalize('NFKC').replace(CTL, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function cleanSlug(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!SLUG_RE.test(s) || s.includes('--') || RESERVED.has(s)) return null;
  return s;
}
export function cleanBrand(v) {
  const s = text(v, 40);
  return s.length >= 2 ? s : null;
}
/** Digits only, country code included (60123456789), as wa.me expects. */
export function cleanWhatsapp(v) {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  if (!/^[+\d\s\-()]{7,20}$/.test(raw)) return null;
  const d = raw.replace(/\D/g, '');
  if (/^601\d{8,9}$/.test(d)) return d;
  if (/^01\d{8,9}$/.test(d)) return '6' + d;
  if (raw.startsWith('+') && d.length >= 8 && d.length <= 15 && d[0] !== '0') return d;
  return null;
}

export const priceLimits = () => {
  const min = parseInt(process.env.PRICE_SEN || '0', 10);
  const max = parseInt(process.env.AGENT_MAX_SEN || String(min * 3), 10);
  return { min, max, prices: allowedPrices() };
};

function imageUrl(v, agentId) {
  if (v === null || v === undefined || v === '') return null;
  const prefix = `${(process.env.SUPABASE_URL || '').replace(/\/$/, '')}/storage/v1/object/public/agent-assets/${agentId}/`;
  const s = String(v);
  if (!s.startsWith(prefix) || !/^[a-f0-9]{16,64}\.(webp|jpg|png)$/.test(s.slice(prefix.length))) return undefined; // undefined = invalid
  return s;
}

export function sanitizeDraft(input, { agentId }) {
  const errors = {};
  const i = input && typeof input === 'object' ? input : {};
  const { min, max, prices } = priceLimits();

  const brand = cleanBrand(i.brand);
  if (!brand) errors.brand = 'Nama jenama 2 hingga 40 aksara.';
  const whatsapp = cleanWhatsapp(i.whatsapp);
  if (whatsapp === null) errors.whatsapp = 'Nombor WhatsApp tidak sah (cth: 0123456789).';

  const price = Number(i.price_sen);
  if (!Number.isInteger(price) || price < min || price > max || price % 10 !== 0) {
    errors.price = `Harga mesti antara RM${(min / 100).toFixed(2)} dan RM${(max / 100).toFixed(2)}.`;
  } else if (prices && !prices.includes(price)) {
    errors.price = `Harga mesti salah satu daripada: ${prices.map((p) => 'RM' + (p / 100).toFixed(2)).join(', ')}.`;
  }

  const th = i.theme && typeof i.theme === 'object' ? i.theme : {};
  const theme = {
    accent: String(th.accent ?? DEFAULT_THEME.accent).toLowerCase(),
    dark: String(th.dark ?? DEFAULT_THEME.dark).toLowerCase(),
    light: String(th.light ?? DEFAULT_THEME.light).toLowerCase(),
  };
  if (![theme.accent, theme.dark, theme.light].every((c) => HEX.test(c))) errors.theme = 'Warna mesti dalam format #rrggbb.';
  else if (lum(theme.dark) > 0.1) errors.theme = 'Warna latar gelap terlalu cerah.';
  else if (lum(theme.light) < 0.6) errors.theme = 'Warna latar cerah terlalu gelap.';
  else if (contrast(theme.accent, theme.dark) < 4.5) errors.theme = 'Warna aksen tidak cukup jelas di atas latar gelap. Pilih warna lebih cerah.';

  const perks = (Array.isArray(i.perks) ? i.perks : []).slice(0, 8).map((p) => text(p, 90)).filter(Boolean);
  const faq = (Array.isArray(i.faq) ? i.faq : []).slice(0, 6)
    .map((f) => ({ q: text(f?.q, 120), a: text(f?.a, 500) })).filter((f) => f.q && f.a);

  const hero = imageUrl(i.hero_img, agentId);
  const gallery = [];
  for (const g of (Array.isArray(i.gallery) ? i.gallery : []).slice(0, 3)) {
    const u = imageUrl(g, agentId);
    if (u === undefined) { errors.images = 'Gambar tidak sah. Muat naik semula.'; break; }
    if (u) gallery.push(u);
  }
  if (hero === undefined) errors.images = 'Gambar tidak sah. Muat naik semula.';

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      v: 1, brand, whatsapp, price_sen: price, theme,
      title: text(i.title, 40), lead: text(i.lead, 280), note: text(i.note, 140),
      perks, faq, hero_img: hero, gallery,
    },
  };
}
