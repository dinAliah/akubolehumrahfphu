// Checkout modal: step 1 (customer details) → POST /api/checkout → step 2 → redirect to Onpay.
// The browser never decides the price and never talks to Onpay directly; the server returns the URL.
import { validateCustomer } from './validate.js';

const $ = (s, r = document) => r.querySelector(s);
const FIELDS = ['email', 'name', 'phone'];

export function initCheckout({ priceText, slug = '', disabled = false, directUrl = '' }) {
  const dlg = $('#checkout');
  const form = $('#co-form');
  if (!dlg || !form) return { setPrice() {} };

  const s1 = $('#co-s1'), s2 = $('#co-s2'), bar = $('#co-bar');
  const submit = $('#co-submit'), errBox = $('#co-error'), fallback = $('#co-fallback');
  $('#co-price').textContent = priceText;
  const setPrice = (t) => { $('#co-price').textContent = t; };

  function setStep(n) {
    s1.hidden = n !== 1;
    s2.hidden = n !== 2;
    bar.className = n === 1 ? 'p1' : 'p2';
    dlg.querySelectorAll('.step').forEach((li) => {
      const on = Number(li.dataset.step) === n;
      li.classList.toggle('is-active', on);
      li.classList.toggle('is-done', Number(li.dataset.step) < n);
      if (on) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }

  function clearErrors() {
    FIELDS.forEach((f) => {
      $(`#co-${f}-err`).textContent = '';
      $(`#co-${f}`).removeAttribute('aria-invalid');
    });
    errBox.hidden = true;
    errBox.textContent = '';
  }

  function showFieldErrors(errors) {
    let first = null;
    FIELDS.forEach((f) => {
      if (!errors[f]) return;
      $(`#co-${f}-err`).textContent = errors[f];
      $(`#co-${f}`).setAttribute('aria-invalid', 'true');
      first ??= $(`#co-${f}`);
    });
    first?.focus();
  }

  function showError(msg) {
    errBox.textContent = msg;
    errBox.hidden = false;
  }

  function setBusy(on) {
    submit.disabled = on;
    submit.firstChild.textContent = on ? 'Sila tunggu… ' : 'Teruskan ke Pembayaran ';
  }

  function open() {
    if (disabled) return; // dashboard preview: nothing can be bought
    if (directUrl) { location.assign(directUrl); return; } // main page: straight to the Onpay order form
    clearErrors();
    setStep(1);
    setBusy(false);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    $('#co-email').focus();
  }

  document.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', open));
  dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // backdrop click
  // Coming back with the browser Back button from Onpay must not leave the modal on "redirecting".
  window.addEventListener('pageshow', (e) => { if (e.persisted) { if (dlg.open) dlg.close(); setStep(1); setBusy(false); } });

  // Clear a field's error as soon as the user edits it.
  FIELDS.forEach((f) => $(`#co-${f}`).addEventListener('input', () => {
    $(`#co-${f}-err`).textContent = '';
    $(`#co-${f}`).removeAttribute('aria-invalid');
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();
    const data = Object.fromEntries(new FormData(form));
    const { value, errors } = validateCustomer(data);
    if (errors) return showFieldErrors(errors);

    setBusy(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...value, website: data.website || '', ...(slug ? { agent: slug } : {}) }),
        credentials: 'same-origin',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 422 && json.fields) { setBusy(false); return showFieldErrors(json.fields); }
      if (!res.ok || !json.redirectUrl) throw new Error(json.error || 'Gagal memulakan pembayaran. Sila cuba lagi.');

      const target = new URL(json.redirectUrl);
      const localDev = location.hostname === 'localhost' && target.hostname === 'localhost';
      if (target.protocol !== 'https:' && !localDev) throw new Error('Pautan pembayaran tidak selamat. Sila hubungi kami.');

      try { localStorage.setItem('abu_order', JSON.stringify({ ref: json.ref, t: Date.now() })); } catch { /* private mode */ }

      setStep(2);
      fallback.href = target.href;
      setTimeout(() => { fallback.hidden = false; }, 4000);
      location.assign(target.href);
    } catch (err) {
      setBusy(false);
      showError(err.name === 'AbortError' ? 'Sambungan terlalu perlahan. Sila cuba lagi.' : err.message);
    } finally {
      clearTimeout(timer);
    }
  });
  return { setPrice };
}
