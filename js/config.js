// ─────────────────────────────────────────────────────────────
//  Edit this file to change the site's content. No build step.
// ─────────────────────────────────────────────────────────────
export const CONFIG = {
  brand: 'Aku Boleh Umrah',

  // Leave both blank to run in DEMO mode (accounts + purchase stored in the
  // browser only). Fill them in to use real Supabase auth + database.
  supabaseUrl: '',
  supabaseAnonKey: '',

  checkoutEndpoint: '/api/checkout',

  // Display price only. The real charged amount is set in Vercel env (PRICE_SEN).
  price: { currency: 'RM', amount: 49, original: 99 },

  perks: [
    'eBook panduan Umrah langkah demi langkah',
    'Audio doa & bacaan, boleh didengar di mana-mana',
    'Video tutorial setiap rukun Umrah',
    'Akses seumur hidup, termasuk kemas kini',
  ],

  // PLACEHOLDERS: replace with real, consented customer testimonials
  // before launch. Do not publish invented reviews.
  testimonials: [
    { name: 'Nama Pelanggan', place: 'Negeri', quote: 'Gantikan dengan testimoni sebenar daripada pelanggan anda.' },
    { name: 'Nama Pelanggan', place: 'Negeri', quote: 'Gantikan dengan testimoni sebenar daripada pelanggan anda.' },
    { name: 'Nama Pelanggan', place: 'Negeri', quote: 'Gantikan dengan testimoni sebenar daripada pelanggan anda.' },
  ],

  faq: [
    { q: 'Siapa yang sesuai dengan program ini?', a: 'Sesiapa yang bakal menunaikan Umrah buat kali pertama, atau yang mahu menyegarkan semula ilmu dan bacaan sebelum berangkat.' },
    { q: 'Adakah ini pakej perjalanan Umrah?', a: 'Tidak. Ini ialah produk digital (eBook, audio dan video) untuk persediaan ilmu. Ia tidak termasuk tiket, hotel atau visa.' },
    { q: 'Bagaimana saya mendapat akses selepas membayar?', a: 'Daftar akaun, buat pembayaran, dan akses ke Kawasan Ahli akan terbuka serta-merta pada akaun yang sama.' },
    { q: 'Boleh tengok dan dengar di telefon?', a: 'Boleh. Laman ini direka untuk telefon, tablet dan komputer. Tiada aplikasi perlu dipasang.' },
    { q: 'Apakah kaedah pembayaran yang diterima?', a: 'Kad kredit/debit dan perbankan dalam talian (FPX) melalui pemproses pembayaran yang selamat. Kami tidak menyimpan maklumat kad anda.' },
    { q: 'Bolehkah saya muat turun eBook?', a: 'Ya. eBook boleh dibaca terus dalam laman dan juga dimuat turun dalam format PDF.' },
  ],
};
