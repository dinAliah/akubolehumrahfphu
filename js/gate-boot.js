// Runs before first paint (blocking, tiny). If this browser has no valid Gmail session yet,
// the page is hidden until js/gate.js has shown the Google sign-in card. Reseller pages (/a/...) stay open.
(function () {
  // Master switch: <html data-gate="on"> in index.html. Keep it "off" until https://www.akubolehumrahfphu.com is an Authorized JavaScript origin of the Google client.
  if (document.documentElement.getAttribute('data-gate') !== 'on') return;
  try {
    if (/^\/a\//.test(location.pathname)) return;
    var s = JSON.parse(localStorage.getItem('abu_site') || 'null');
    if (s && s.t && s.exp > Date.now()) return;
  } catch (e) { /* storage blocked → fall through to the gate */ }
  document.documentElement.classList.add('gate-lock');
})();
