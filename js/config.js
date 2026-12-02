// ─────────────────────────────────────────────────────────────
//  Edit this file to change the site's content. No build step.
//  Nothing secret belongs here: this file is public.
// ─────────────────────────────────────────────────────────────
export const CONFIG = {
  brand: 'Aku Boleh Umrah',
  org: 'Fakulti Pengurusan Haji & Umrah',
  whatsapp: { display: '014-547 7981', number: '60145477981' },

  // Leave both blank to run the member area in DEMO mode (browser-only storage).
  // The anon key is public by design; the service-role key must NEVER be placed here.
  supabaseUrl: '',
  supabaseAnonKey: '',
  googleLogin: false, // set true after enabling the Google provider in Supabase

  // Display price only. The real charged amount is PRICE_SEN on the server, and the amount on your Onpay form.
  price: { currency: 'RM', amount: 49, original: 99 },

  stats: [
    { n: '16', l: 'bab panduan' },
    { n: '60', l: 'halaman bergambar' },
    { n: '37', l: 'trek suara' },
    { n: '37', l: 'klip tunjuk cara' },
  ],

  perks: [
    'Buku kad Aku Boleh Umrah (muat dalam beg)',
    'Akses penuh 16 bab: baca, dengar dan tonton',
    '37 trek suara dengan transkrip',
    '37 klip tunjuk cara langkah demi langkah',
    'Khidmat pertanyaan melalui WhatsApp',
  ],

  chapters: [
    ['Sebelum Umrah', 'Rukun, wajib, sunat dan larangan ihram'],
    ['Rancang & Bajet', 'Pilih tarikh, jadual dan sediakan bajet'],
    ['Tiket, Visa & Nusuk', 'e-Visa, permit umrah dan vaksin'],
    ['Hotel & Pengangkutan', 'Hotel dekat masjid dan kereta api Haramain'],
    ['Persiapan & Packing', 'Beg tangan, beg pakaian dan senarai semak'],
    ['Di KLIA', 'Daftar masuk hingga pintu berlepas'],
    ['Pesawat & Miqat', 'Niat, talbiah dan cara pakai ihram'],
    ['Tiba di Arab Saudi', 'Imigresen, teksi dan ayat Arab ringkas'],
    ['Madinah', 'Masjid Nabawi, Raudhah dan ziarah'],
    ['Madinah ke Makkah', 'Berniat ihram di miqat Bir Ali'],
    ['Umrah Sebenar', '6 langkah: tawaf, sa’i hingga bergunting'],
    ['Hidup di Makkah', 'Rutin harian dan umrah kedua'],
    ['Situasi Kecemasan', 'Tersesat, hilang pasport, sakit'],
    ['Tips Jemaah', 'Tips praktikal dan peraturan Arab Saudi'],
    ['Pulang ke Malaysia', 'Tawaf wada’ dan bawa pulang air zamzam'],
    ['Selepas Umrah', 'Langkah seterusnya'],
  ],

  // Real, consented testimonials only. While this list is empty the section is hidden automatically.
  // Example: { name: 'Nama', place: 'Negeri', quote: 'Testimoni sebenar…' }
  testimonials: [],

  faq: [
    { q: 'Siapa yang sesuai dengan starter kit ini?', a: 'Bakal jemaah kali pertama, mereka yang mahu menunaikan umrah sendiri dengan yakin, dan sesiapa yang mahu menghadiahkannya kepada ibu bapa atau keluarga.' },
    { q: 'Adakah ini pakej perjalanan Umrah?', a: 'Tidak. Ini ialah panduan persediaan ilmu dan langkah (kad, eBook, audio dan video). Ia tidak termasuk tiket, hotel atau visa.' },
    { q: 'Bagaimana saya mendapat akses selepas membayar?', a: 'Selepas pembayaran disahkan, satu emel akan dihantar ke alamat yang anda berikan. Klik pautan di dalamnya untuk menetapkan kata laluan, kemudian log masuk ke Kawasan Ahli.' },
    { q: 'Emel tidak sampai. Apa perlu saya buat?', a: 'Semak folder spam atau promosi. Jika masih tiada, guna “Lupa kata laluan” di halaman log masuk dengan emel yang sama, atau WhatsApp kami.' },
    { q: 'Boleh baca, dengar dan tonton di telefon?', a: 'Boleh. Laman ini direka untuk telefon, tablet dan komputer. Tiada aplikasi perlu dipasang.' },
    { q: 'Apakah kaedah pembayaran yang diterima?', a: 'Pembayaran dibuat di halaman selamat Onpay (perbankan dalam talian dan kaedah lain yang disediakan di sana). Kami tidak menyimpan maklumat kad atau akaun bank anda.' },
  ],
};
