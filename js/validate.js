// Client-side mirror of api/_lib/validate.js. UX only: the server re-validates everything and is the authority.

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.\-\/@]{1,79}$/u;
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function cleanName(v) {
  const s = String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  return NAME_RE.test(s) ? s : null;
}

export function cleanEmail(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (s.length > 254 || !EMAIL_RE.test(s)) return null;
  return s;
}

/** Returns E.164 (+60123456789) or null. Malaysian mobiles, or any +country number of 8–15 digits. */
export function cleanPhone(v) {
  const raw = String(v ?? '').trim();
  if (!/^[+\d\s\-()]{7,20}$/.test(raw)) return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (raw.startsWith('+')) {
    return digits.length >= 8 && digits.length <= 15 && digits[0] !== '0' ? '+' + digits : null;
  }
  if (/^601\d{8,9}$/.test(digits)) return '+' + digits;
  if (/^01\d{8,9}$/.test(digits)) return '+6' + digits;
  return null;
}

export function validateCustomer(body) {
  const errors = {};
  const name = cleanName(body.name);
  const email = cleanEmail(body.email);
  const phone = cleanPhone(body.phone);
  if (!email) errors.email = 'Sila masukkan emel yang sah.';
  if (!name) errors.name = 'Sila masukkan nama penuh anda.';
  if (!phone) errors.phone = 'Sila masukkan nombor telefon yang sah (cth: 0123456789).';
  return Object.keys(errors).length ? { errors } : { value: { name, email, phone } };
}
