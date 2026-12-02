// Member-area content catalogue.
// SAMPLE content: replace titles, text and media with your own.
//
// Demo mode plays the public `src` URLs below.
// Live mode (Supabase) uses `path` = file path inside the private "content" bucket.

export const EBOOK_PDF = { path: 'ebook/aku-boleh-umrah.pdf', src: '' }; // add your PDF, see README

export const chapters = [
  {
    id: 'c1', title: 'Bermula dengan niat',
    html: `<h2>Bermula dengan niat</h2>
      <p>Umrah ialah ibadah yang indah dan boleh dilakukan sepanjang tahun. Sebelum melangkah, luruskan niat: ia dilakukan semata-mata kerana Allah.</p>
      <h3>Apa yang perlu disiapkan</h3>
      <ul><li>Pasport dan visa yang sah</li><li>Pakaian ihram (lelaki) dan pakaian menutup aurat (wanita)</li><li>Ubat peribadi dan dokumen penting</li><li>Kasut atau selipar yang selesa</li></ul>
      <p class="note"><b>Nota:</b> Ini kandungan contoh. Gantikan dengan kandungan eBook anda yang sebenar.</p>`,
  },
  {
    id: 'c2', title: 'Ihram & miqat',
    html: `<h2>Ihram &amp; miqat</h2>
      <p>Ihram ialah niat memasuki ibadah Umrah. Ia dilakukan di miqat, iaitu sempadan yang telah ditetapkan. Jemaah biasanya memakai pakaian ihram dan berniat sebelum melepasi miqat.</p>
      <h3>Larangan ketika berihram</h3>
      <p>Antaranya memakai wangian, memotong kuku atau rambut, dan bertengkar. Rujuk guru atau mutawif anda untuk perincian mengikut mazhab.</p>
      <h3>Talbiah</h3>
      <p>Perbanyakkan bacaan talbiah sejak berniat sehingga mula bertawaf. Dengar rakaman dalam bahagian Audio.</p>`,
  },
  {
    id: 'c3', title: 'Tawaf',
    html: `<h2>Tawaf</h2>
      <p>Tawaf ialah mengelilingi Kaabah sebanyak tujuh pusingan, bermula dan berakhir di garisan sejajar Hajar Aswad, dengan Kaabah di sebelah kiri.</p>
      <ol><li>Berwuduk dan menutup aurat</li><li>Mulakan dari garisan Hajar Aswad</li><li>Lengkapkan tujuh pusingan</li><li>Solat sunat tawaf dua rakaat</li></ol>
      <p class="note">Tonton video <b>“Tawaf langkah demi langkah”</b> untuk gambaran sebenar.</p>`,
  },
  {
    id: 'c4', title: 'Saie',
    html: `<h2>Saie</h2>
      <p>Saie ialah berjalan antara bukit Safa dan Marwah sebanyak tujuh kali. Bermula di Safa dan berakhir di Marwah.</p>
      <p>Setiap perjalanan dari satu bukit ke bukit yang lain dikira satu kali. Pastikan anda mengira dengan betul dan teruskan berzikir serta berdoa.</p>`,
  },
  {
    id: 'c5', title: 'Tahalul & selepas Umrah',
    html: `<h2>Tahalul &amp; selepas Umrah</h2>
      <p>Tahalul ialah mencukur atau menggunting rambut sebagai tanda selesai ibadah Umrah. Setelah itu, larangan ihram terangkat.</p>
      <h3>Selepas selesai</h3>
      <p>Syukuri nikmat ini, jaga solat berjemaah dan manfaatkan masa di Tanah Suci dengan ibadah tambahan.</p>`,
  },
];

const A = 'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3'; // sample audio, replace
const V = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'; // sample video, replace

export const tracks = [
  { id: 'a1', title: 'Talbiah', note: 'Bacaan & maksud', path: 'audio/01-talbiah.mp3', src: A },
  { id: 'a2', title: 'Doa memasuki Masjidil Haram', note: 'Bacaan perlahan', path: 'audio/02-masuk.mp3', src: A },
  { id: 'a3', title: 'Doa semasa Tawaf', note: 'Setiap pusingan', path: 'audio/03-tawaf.mp3', src: A },
  { id: 'a4', title: 'Doa Saie', note: 'Safa & Marwah', path: 'audio/04-saie.mp3', src: A },
];

export const videos = [
  { id: 'v1', title: 'Pengenalan & persediaan', note: 'Sebelum berangkat', path: 'video/01-intro.mp4', src: V },
  { id: 'v2', title: 'Ihram & niat di miqat', note: 'Langkah demi langkah', path: 'video/02-ihram.mp4', src: V },
  { id: 'v3', title: 'Tawaf langkah demi langkah', note: 'Tujuh pusingan', path: 'video/03-tawaf.mp4', src: V },
  { id: 'v4', title: 'Saie antara Safa & Marwah', note: 'Cara mengira', path: 'video/04-saie.mp4', src: V },
  { id: 'v5', title: 'Tahalul & tips selepas Umrah', note: 'Penutup', path: 'video/05-tahalul.mp4', src: V },
];
