// WCAG colour helpers. Dependency-free. Keep identical to the copy in api/_lib/color.js (and js/color.js), except line 1.
export const HEX = /^#[0-9a-f]{6}$/i;

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function toHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function lum(hex) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = rgb(hex).map(f);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Text colour (near-black or white) that reads best on bg. */
export function inkOn(bg) {
  return contrast(bg, '#1a1206') >= contrast(bg, '#ffffff') ? '#1a1206' : '#ffffff';
}
/** Darkens `hex` step by step until it reaches at least `min` contrast on `bg`. Used for headings on the light sections. */
export function darkenFor(hex, bg, min = 4.5) {
  let c = rgb(hex);
  for (let i = 0; i < 40 && contrast(toHex(c), bg) < min; i++) c = c.map((v) => v * 0.93);
  return toHex(c);
}
