// Auth + purchase + profile + progress layer.
//  • DEMO mode  (no Supabase keys): everything lives in this browser's localStorage.
//  • LIVE mode  (Supabase keys set): real auth, purchases table, signed media URLs.
import { CONFIG } from './config.js';

export const isDemo = !CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey;
const K = { users: 'abu_users', session: 'abu_session', paid: 'abu_paid', progress: 'abu_progress' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let sb = null;
export async function init() {
  if (isDemo || sb) return;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey);
}

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const pub = (u) => ({ id: u.id, email: u.email, name: u.name });

// ── session ──────────────────────────────────────────────
export async function getUser() {
  await init();
  if (isDemo) {
    const id = read(K.session, null);
    const u = id && read(K.users, {})[id];
    return u ? pub(u) : null;
  }
  const { data } = await sb.auth.getSession();
  const u = data.session?.user;
  return u ? { id: u.id, email: u.email, name: u.user_metadata?.full_name || u.email.split('@')[0] } : null;
}

export async function signUp({ name, email, password }) {
  await init();
  email = email.trim().toLowerCase();
  if (isDemo) {
    const users = read(K.users, {});
    if (Object.values(users).some((u) => u.email === email)) throw new Error('Emel ini sudah didaftarkan. Sila log masuk.');
    const id = 'u_' + Math.random().toString(36).slice(2, 10);
    users[id] = { id, email, name: name.trim(), pw: await sha(password), phone: '', umrahDate: '' };
    write(K.users, users);
    write(K.session, id);
    return { user: pub(users[id]), needsConfirm: false };
  }
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: name.trim() } } });
  if (error) throw new Error(error.message);
  return { user: data.session ? await getUser() : null, needsConfirm: !data.session };
}

export async function signIn({ email, password }) {
  await init();
  email = email.trim().toLowerCase();
  if (isDemo) {
    const u = Object.values(read(K.users, {})).find((x) => x.email === email);
    if (!u || u.pw !== (await sha(password))) throw new Error('Emel atau kata laluan tidak betul.');
    write(K.session, u.id);
    return pub(u);
  }
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error('Emel atau kata laluan tidak betul.');
  return getUser();
}

/**
 * Token for /api/agent. LIVE mode: the real Supabase JWT (the server verifies it with Supabase).
 * DEMO mode: a shaped placeholder that only the local mock server accepts; the real API answers 401.
 */
export async function getAccessToken() {
  await init();
  if (isDemo) {
    const u = await getUser();
    if (!u) return null;
    const b64 = btoa(u.email).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `demo.${b64}.local`;
  }
  const { data } = await sb.auth.getSession();
  return data.session?.access_token || null;
}

export async function signOut() {
  await init();
  if (isDemo) localStorage.removeItem(K.session);
  else await sb.auth.signOut();
}

// ── purchase ─────────────────────────────────────────────
export async function hasAccess(user) {
  if (!user) return false;
  if (isDemo) return !!read(K.paid, {})[user.id];
  // Row-level security already limits this to the signed-in buyer's own purchases (by user id or verified e-mail).
  const { data } = await sb.from('purchases').select('id').eq('status', 'paid').limit(1);
  return !!data?.length;
}

// Demo: grants access locally and returns true.
// Live: payment happens on the public page (modal → Onpay), so send the visitor there.
export async function startCheckout(user) {
  if (isDemo) {
    const paid = read(K.paid, {});
    paid[user.id] = new Date().toISOString();
    write(K.paid, paid);
    return true;
  }
  location.href = '/#harga';
  return false;
}

// ── password / social sign-in (live mode only) ───────────
export async function sendPasswordReset(email) {
  await init();
  if (isDemo) throw new Error('Tidak tersedia dalam mod demo.');
  const { error } = await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${location.origin}/set-password.html` });
  if (error) throw new Error('Tidak dapat menghantar emel. Sila cuba sebentar lagi.');
}

export async function signInWithGoogle() {
  await init();
  if (isDemo) throw new Error('Tidak tersedia dalam mod demo.');
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/app.html` } });
  if (error) throw new Error(error.message);
}

// Used by set-password.html after the invite / reset link has created a session.
export async function setPassword(password) {
  await init();
  if (isDemo) throw new Error('Tidak tersedia dalam mod demo.');
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

// ── profile ──────────────────────────────────────────────
export async function getProfile(user) {
  if (isDemo) {
    const u = read(K.users, {})[user.id] || {};
    return { name: u.name || '', phone: u.phone || '', umrahDate: u.umrahDate || '' };
  }
  const { data } = await sb.from('profiles').select('full_name,phone,umrah_date').eq('id', user.id).maybeSingle();
  return { name: data?.full_name || user.name, phone: data?.phone || '', umrahDate: data?.umrah_date || '' };
}

export async function saveProfile(user, p) {
  if (isDemo) {
    const users = read(K.users, {});
    Object.assign(users[user.id], { name: p.name, phone: p.phone, umrahDate: p.umrahDate });
    return write(K.users, users);
  }
  const { error } = await sb.from('profiles').upsert({
    id: user.id, full_name: p.name, phone: p.phone, umrah_date: p.umrahDate || null,
  });
  if (error) throw new Error(error.message);
}

// ── progress (per device; swap for a table if you want cross-device sync) ──
export const getProgress = (user) => (read(K.progress, {})[user.id] || { ebook: {}, audio: {}, video: {}, last: null });
export function markDone(user, kind, id, done = true) {
  const all = read(K.progress, {});
  const p = all[user.id] || { ebook: {}, audio: {}, video: {}, last: null };
  if (done) p[kind][id] = true; else delete p[kind][id];
  p.last = { kind, id };
  all[user.id] = p;
  write(K.progress, all);
  return p;
}
export function setLast(user, kind, id) {
  const all = read(K.progress, {});
  const p = all[user.id] || { ebook: {}, audio: {}, video: {}, last: null };
  p.last = { kind, id };
  all[user.id] = p;
  write(K.progress, all);
}

// ── media URLs ───────────────────────────────────────────
// Demo: use the public `src`. Live: private Supabase Storage path → short-lived signed URL.
export async function mediaUrl(item) {
  if (isDemo || !item.path) return item.src;
  const { data, error } = await sb.storage.from('content').createSignedUrl(item.path, 3600);
  if (error) throw new Error('Tidak dapat memuatkan fail. Pastikan pembelian anda telah disahkan.');
  return data.signedUrl;
}
