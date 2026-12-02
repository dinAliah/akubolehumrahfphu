// Shows the payment result after Onpay redirects back. The buyer's browser remembers only the random
// order ref (no personal data); the page polls /api/order-status until the webhook has confirmed payment.
import { CONFIG } from './config.js';

const $ = (s) => document.querySelector(s);
const panel = $('#panel');
$('#wa').href = `https://wa.me/${CONFIG.whatsapp.number}`;

function show({ ico, title, msg, ok = false, actions = false, retry = false, done = true }) {
  $('#ico').textContent = ico;
  $('#ico').classList.toggle('ok', ok);
  $('#title').textContent = title;
  $('#msg').textContent = msg;
  $('#actions').hidden = !actions;
  $('#retry').hidden = !retry;
  panel.setAttribute('aria-busy', String(!done));
}

const paid = () => show({
  ico: '✓', ok: true, actions: true,
  title: 'Pembayaran disahkan',
  msg: 'Terima kasih! Kami telah menghantar emel ke alamat yang anda berikan. Klik pautan di dalamnya untuk menetapkan kata laluan, kemudian log masuk. Semak folder spam jika tidak nampak.',
});

const unsure = () => show({
  ico: 'i', actions: true, retry: true,
  title: 'Kami belum menerima pengesahan',
  msg: 'Jika anda telah membayar, pengesahan boleh mengambil masa beberapa minit dan emel akan dihantar kepada anda. Jika anda membatalkan pembayaran, anda boleh cuba semula bila-bila masa.',
});

let ref = null;
try {
  const o = JSON.parse(localStorage.getItem('abu_order') || 'null');
  if (o?.ref && Date.now() - o.t < 7 * 86400_000) ref = o.ref;
} catch { /* ignore */ }

if (!ref) {
  show({
    ico: '✓', ok: true, actions: true,
    title: 'Terima kasih',
    msg: 'Jika pembayaran anda berjaya, satu emel untuk menetapkan kata laluan akan dihantar ke alamat yang anda berikan. Semak folder spam jika tidak nampak.',
  });
} else {
  let tries = 0;
  const poll = async () => {
    tries += 1;
    try {
      const r = await fetch(`/api/order-status?ref=${encodeURIComponent(ref)}`, { cache: 'no-store' });
      if (r.ok && (await r.json()).status === 'paid') {
        try { localStorage.removeItem('abu_order'); } catch { /* ignore */ }
        return paid();
      }
    } catch { /* network blip: keep trying */ }
    if (tries >= 24) return unsure(); // ~2 minutes
    setTimeout(poll, 5000);
  };
  poll();
}
