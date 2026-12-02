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
npm test              # 26 ujian: validasi, rate limit, webhook, header keselamatan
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

## Keselamatan (ringkas)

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

- Testimoni: letak yang sebenar dan berizin dalam `config.js`. Selagi kosong, seksyen disembunyikan.
- `api/webhook.js` (Stripe lama) kini hanya mengembalikan 410. Boleh dipadam.
- Kawasan Ahli (`login.html`, `app.html`) masih bertema hijau lama.
- Cuba sertakan `akubolehumrahfphu.zip` dalam `.gitignore` (sudah ditambah) dan buang daripada repo jika pernah di-commit.
- Kemajuan belajar disimpan per peranti (lihat `store.js`).
