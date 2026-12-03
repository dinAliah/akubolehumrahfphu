# Aku Boleh Umrah (akubolehumrahfphu.com)

Laman jualan + checkout Onpay + Kawasan Ahli (eBook, audio, video).
HTML/CSS/JavaScript biasa (tiada build step) + fungsi serverless Vercel untuk pembayaran.

```
index.html            Laman jualan (hero → bab → belajar → galeri → harga → FAQ) + modal checkout
terima-kasih.html     Halaman selepas Onpay (menyemak status bayaran)
set-password.html     Pembeli tetapkan kata laluan daripada emel jemputan
login.html / app.html Log masuk & Kawasan Ahli
privasi.html          Dasar Privasi (templat, semak dengan penasihat undang-undang)
css/landing.css       Gaya laman jualan   |  css/styles.css  Gaya Kawasan Ahli
js/config.js          ✏️ Harga, perkara dalam kit, 16 bab, FAQ, testimoni, WhatsApp
js/checkout.js        Modal 2 langkah → POST /api/checkout → alih ke Onpay
ejen.html             Portal ejen: harga, warna, gambar, teks, pratonton, statistik (js/ejen.js, css/ejen.css)
js/storefront.js      Terapkan kandungan ejen pada index.html (halaman /a/<slug>)
api/agent.js          API portal ejen (me, apply, save, publish, unpublish, upload, stats, admin)
api/shop.js           Kandungan TERBIT sesuatu ejen (awam, cache 30s)
api/checkout.js       Sahkan input, cipta order PENDING (harga dari server), pulang URL Onpay
api/onpay-webhook.js  Onpay → tandakan PAID, beri akses, hantar emel tetapkan kata laluan
api/order-status.js   Status order untuk halaman terima kasih
api/_lib/             http, validate, supabase, onpay (adapter)
supabase/schema.sql   Jadual orders & purchases, RLS, storage policy (boleh dijalankan semula)
scripts/              dev-server, mock Supabase/Onpay, ujian automatik
```

## Aliran pembelian

```
Beli Sekarang → modal (emel, nama, telefon) → POST /api/checkout
   → server sahkan input, simpan order "pending" (harga = PRICE_SEN), pulang URL Onpay yang telah diisi
   → pelayar terus ke Onpay (halaman bayar)
   → bayar → Onpay panggil /api/onpay-webhook?token=… → order "paid" + rekod purchase + emel jemputan
   → Onpay redirect ke /terima-kasih.html (poll status) → pembeli klik emel → set-password.html → Kawasan Ahli
```

## 1. Cuba di komputer (tanpa akaun)

```bash
npm run dev:mock      # buka http://localhost:3000
npm test              # 47 ujian: validasi, rate limit, webhook, portal ejen, pengasingan antara ejen, header keselamatan
```
`dev:mock` menjalankan Supabase palsu dan halaman "Simulasi Onpay" di port 4010 supaya anda boleh klik seluruh aliran.
Ia enggan berjalan di production.

## 2. Pasang di Vercel

1. **Supabase**: SQL Editor → jalankan `supabase/schema.sql`.
   Authentication → Providers → Email: **kekalkan "Confirm email" AKTIF** (akses dikaitkan dengan emel yang disahkan).
   Authentication → URL Configuration: Site URL = `https://akubolehumrahfphu.com`, tambah `https://akubolehumrahfphu.com/set-password.html` pada Redirect URLs.
   Authentication → Email Templates: ubah teks "Invite user" kepada Bahasa Melayu jika mahu.
   Storage → bucket `content`: muat naik fail mengikut laluan dalam `js/content.js`.
2. `js/config.js`: isi `supabaseUrl` dan `supabaseAnonKey` (kunci awam). **Jangan** letak service-role key di sini.
3. **Vercel → Settings → Environment Variables**: semua dalam `.env.example`, kemudian Redeploy.
4. **Onpay** (lihat bahagian seterusnya).
5. Ujian sebenar dengan satu pesanan kecil sebelum lancar.

## 3. Sahkan dengan Onpay (penting)

Onpay.my tidak menerbitkan dokumentasi API/webhook secara terbuka, jadi tiga perkara ini **mesti disahkan dengan satu pembayaran ujian**. Semuanya dikawal melalui env var, tidak perlu ubah kod:

| Perkara | Tetapan | Cara semak |
|---|---|---|
| URL borang produk dan nama parameter prefill (nama, emel, telefon) | `ONPAY_FORM_URL` | Buka URL itu dalam pelayar dengan nilai contoh; medan Onpay (image 4) patut terisi dan anda terus ke langkah bayar (image 5). Jika nama parameter berbeza, ubah templat. |
| Nama medan dalam payload webhook (status, emel, jumlah, no. invois) | `ONPAY_FIELDS` | Bayar satu pesanan ujian. Jika `/api/onpay-webhook` jawab 422, log Vercel akan menyenaraikan **nama** medan yang diterima (tanpa data peribadi). Letak nama itu dalam `ONPAY_FIELDS`. |
| Nilai status "berjaya" | `ONPAY_PAID_STATUSES` | Lihat nilai status dalam payload, tambah jika bukan `confirmed/paid/disahkan`. |

Di Onpay: Borang → borang anda → **Webhook** = `https://akubolehumrahfphu.com/api/onpay-webhook?token=<ONPAY_WEBHOOK_TOKEN>`,
dan **Redirect Daripada Halaman Terima Kasih** = `https://akubolehumrahfphu.com/terima-kasih.html`.
Jika anda guna kupon diskaun pada borang Onpay, turunkan `ONPAY_MIN_SEN`.

## 4. Portal ejen (reseller)

Setiap ejen mendapat halaman sendiri di `https://akubolehumrahfphu.com/a/<pautan-ejen>` dan mengurus sendiri di `/ejen.html`:
**harga, 3 warna tema, gambar utama + 3 gambar galeri, jenama, nombor WhatsApp, tajuk, penerangan, mesej peribadi, senarai "apa yang diterima", FAQ**,
pratonton langsung (telefon/komputer) sebelum **Terbitkan**, dan tab **Statistik** (pesanan, jualan, margin).

Aliran: ejen daftar akaun (`login.html?mode=signup&next=ejen`) → isi borang ejen → status `pending` → **anda luluskan** (tab Pentadbir, atau `AUTO_APPROVE_AGENTS=1`) → ejen terbitkan.

**Persediaan:** jalankan semula `supabase/schema.sql` (jadual `agents`, `agent_pages`, lajur `orders.agent_id/base_sen`, bucket `agent-assets`), kemudian letak `ADMIN_EMAILS` dalam Vercel (lihat `.env.example`) dan Redeploy.

**Wang:** semua bayaran masuk ke Onpay FPHU. Setiap pesanan merekod `amount_sen` (harga ejen), `base_sen` (harga asas) dan `agent_id`; margin ejen = beza keduanya.
**Pembayaran margin kepada ejen tidak diautomasikan**: anda keluarkan laporan daripada jadual `orders` dan bayar secara manual. Semak dasar Onpay/undang-undang anda sebelum menjual melalui pihak ketiga dan pastikan ejen faham syarat.

**Harga berbeza dalam Onpay:** borang Onpay mesti boleh mengambil jumlah. Dua cara (lihat `.env.example`):
1. Borang menerima jumlah melalui URL → letak `{amount}` dalam `ONPAY_FORM_URL`. Sahkan dengan satu ujian.
2. Jika tidak → `ONPAY_FORMS`: satu borang Onpay bagi setiap harga; ejen hanya boleh pilih harga dalam senarai itu.
Webhook menolak bayaran yang kurang daripada harga pesanan itu.

**Moderasi:** admin boleh **Gantung** ejen pada bila-bila masa; halamannya terus 404 dan checkout/edit/muat naik disekat. Kandungan ejen dipaparkan sebagai teks (tiada HTML), warna disahkan kontras (WCAG), gambar mesti muat naik sendiri (JPG/PNG/WebP, semak magic-byte, maks 2 MB, EXIF dibuang apabila dikecilkan).

## Keselamatan (ringkas)

- **Portal ejen:** setiap panggilan `/api/agent` mengesahkan token Supabase di server, mewajibkan emel disahkan, semakan Origin, had kadar; ejen hanya boleh membaca/menulis barisnya sendiri (ID diambil daripada token, bukan permintaan); **Terbitkan** memaparkan draf yang tersimpan, bukan data dalam permintaan; harga dibaca dari halaman TERBIT di server semasa checkout.

- **Harga hanya di server** (`PRICE_SEN`); pelayar tidak boleh menetapkan jumlah.
- **Rahsia hanya di env Vercel**; tiada rahsia dalam fail awam (diuji dalam `npm test`).
- Checkout: semakan **Origin**, JSON sahaja, had saiz 4 KB, validasi input di server, honeypot, had kadar per-IP dan per-emel (dalam pangkalan data).
- Webhook: token rahsia (perbandingan masa-tetap), **idempoten**, jumlah minimum disemak, akses diberi kepada emel yang Onpay laporkan.
- **Redirect Onpay hanya ke hos yang dibenarkan** (`ONPAY_ALLOWED_HOSTS`, https sahaja) supaya tidak boleh jadi open redirect.
- Pangkalan data: `orders` ada RLS tanpa polisi (service role sahaja); `purchases` dibaca pembeli sendiri sahaja; storage dikunci kepada pembeli berbayar.
- Header: CSP ketat (tiada inline script/style di laman jualan), HSTS, X-Frame-Options/`frame-ancestors`, Permissions-Policy, COOP.
- Alamat IP disimpan sebagai hash bergaram, bukan IP sebenar.
- `vercel.json` menutup akses awam kepada `supabase/`, `scripts/`, `api/_lib/`, `*.sql`, `*.md`, `*.zip`, `package.json`.

## Nota

- **Portal pembeli** (eBook, audio, video) kini di `https://portal.akubolehumrahfphu.com` (Netlify). Pautan "Log masuk ahli", halaman terima kasih dan selepas set-password menghala ke sana (`portalUrl` dalam `js/config.js`). Sesi Supabase berasingan bagi setiap domain, jadi pembeli log masuk sekali lagi di portal. Di Supabase → Auth → URL Configuration, tambah `https://portal.akubolehumrahfphu.com` pada Redirect URLs; di Google Cloud, tambah origin itu pada Authorized JavaScript origins. `login.html` di laman ini kini untuk ejen (`?next=ejen`).
- Testimoni: letak yang sebenar dan berizin dalam `config.js`. Selagi kosong, seksyen disembunyikan.
- `api/webhook.js` (Stripe lama) kini hanya mengembalikan 410. Boleh dipadam.
- Kawasan Ahli (`login.html`, `app.html`) masih bertema hijau lama.
- Mod demo (tanpa kunci Supabase dalam `config.js`) hanya untuk komputer anda: portal ejen berfungsi dengan `dev:mock` sahaja; di production, token demo ditolak (401).
- `js/color.js` dan `api/_lib/color.js` mesti sama (kecuali baris 1); ujian menyemaknya.
- Cuba sertakan `akubolehumrahfphu.zip` dalam `.gitignore` (sudah ditambah) dan buang daripada repo jika pernah di-commit.
- Kemajuan belajar disimpan per peranti (lihat `store.js`).
