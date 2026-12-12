// Content for the public landing page. The shop owner can edit text, prices and sizes here.
//
// Photos: temporary free photos from Unsplash (unsplash.com/license, no attribution required).
// TODO owner: replace each with a real photo of the store and its uniforms, same aspect ratio.

export const unsplash = (id, w, h) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${h}&q=75`;

export const heroPhoto = {
  id: "1678517098327-ae5a2b07c410",
  alt: "Deretan kemeja putih seragam tergantung di rak toko",
};

export const wholesalePhoto = {
  id: "1580981440054-9dbd7d830a6b",
  alt: "Tumpukan kemeja putih terlipat rapi, siap dikemas untuk pesanan sekolah",
};

// One entry per catalog tab. `color` is the level accent used on cards, tabs and tables.
export const levels = [
  {
    id: "sd",
    tab: "SD",
    title: "Seragam SD",
    color: "var(--level-sd)",
    tint: "rgb(178 58 46 / 0.08)",
    photo: { id: "1665664660924-255a6167f498", alt: "Barisan murid SD memakai kemeja putih, celana dan rok merah, serta topi merah" },
    package: [
      ["Kemeja", "Putih, lengan pendek/panjang"],
      ["Bawahan", "Celana / rok merah"],
      ["Pelengkap", "Topi, dasi, sabuk"],
    ],
    price: "Rp 75.000 / potong",
  },
  {
    id: "smp",
    tab: "SMP",
    title: "Seragam SMP",
    color: "var(--level-smp)",
    tint: "rgb(36 54 95 / 0.07)",
    // TODO owner: stand-in photo; the real SMP uniform is a white shirt with a navy bottom.
    photo: { id: "1746106360686-aa1535588c01", alt: "Empat siswi memakai atasan biru dan rok putih berdiri di jalan" },
    package: [
      ["Kemeja", "Putih, lengan pendek/panjang"],
      ["Bawahan", "Celana / rok biru"],
      ["Pelengkap", "Dasi, topi"],
    ],
    price: "Rp 95.000 / potong",
  },
  {
    id: "sma",
    tab: "SMA/SMK",
    title: "Seragam SMA/SMK",
    color: "var(--level-sma)",
    tint: "rgb(107 111 115 / 0.09)",
    photo: { id: "1791704118407-27676ad4682d", alt: "Siswi memakai kemeja putih dan dasi abu-abu di halaman sekolah" },
    package: [
      ["Kemeja", "Putih, lengan pendek/panjang"],
      ["Bawahan", "Celana / rok abu-abu"],
      ["Pelengkap", "Dasi, atribut"],
    ],
    price: "Rp 105.000 / potong",
  },
  {
    id: "pramuka",
    tab: "Pramuka",
    title: "Pramuka",
    color: "var(--level-pramuka)",
    tint: "rgb(91 70 48 / 0.08)",
    photo: { id: "1619973516465-da5fecfad5f3", alt: "Barisan siswa memakai seragam pramuka cokelat dengan hasduk" },
    package: [
      ["Set", "Siaga dan penggalang"],
      ["Pelengkap", "Hasduk, ring, topi"],
    ],
    price: "Rp 165.000 / set",
  },
  {
    id: "atribut",
    tab: "Atribut",
    title: "Atribut & aksesoris",
    color: "var(--lp-ink-soft)",
    tint: "rgb(47 58 51 / 0.06)",
    photo: { id: "1589756823695-278bc923f962", alt: "Dasi bermotif tergulung di atas meja kayu" },
    // Sold per piece, so the catalog uses its own group label and wholesale line.
    packageLabel: "Pilihan",
    package: [
      ["Atribut", "Dasi, topi, sabuk, badge"],
      ["Kaus kaki", "Semua jenjang"],
    ],
    price: "Rp 12.000 / potong",
    wholesale: "Harga khusus pesanan sekolah",
  },
];

export const wholesaleNote = "Harga khusus ≥ 20 stel";

// Size guide. The sizes listed are the ones the shop stocks (data-science/handoff/products.csv).
// Measurements are estimates from common Indonesian uniform size charts, not the shop's own
// pattern; confirm with the owner and replace when real measurements exist.
const topColumns = ["Ukuran", "Tinggi badan", "Lingkar dada", "Panjang baju"];

export const sizeGuides = [
  {
    id: "sd",
    tab: "SD",
    title: "Seragam SD",
    color: "var(--level-sd)",
    caption: "Perkiraan ukuran atasan seragam SD",
    columns: topColumns,
    rows: [
      ["8", "115–121 cm", "76 cm", "52 cm"],
      ["9", "121–127 cm", "80 cm", "54 cm"],
      ["10", "127–133 cm", "82 cm", "56 cm"],
      ["11", "133–139 cm", "86 cm", "58 cm"],
      ["12", "139–145 cm", "88 cm", "60 cm"],
      ["13", "145–151 cm", "94 cm", "62 cm"],
      ["14", "150–156 cm", "96 cm", "64 cm"],
    ],
  },
  {
    id: "smp",
    tab: "SMP",
    title: "Seragam SMP",
    color: "var(--level-smp)",
    caption: "Perkiraan ukuran atasan seragam SMP",
    columns: topColumns,
    rows: [
      ["S", "148–155 cm", "96 cm", "62 cm"],
      ["M", "153–160 cm", "100 cm", "64 cm"],
      ["L", "158–165 cm", "104 cm", "66 cm"],
      ["XL", "163–170 cm", "108 cm", "68 cm"],
    ],
  },
  {
    id: "sma",
    tab: "SMA/SMK",
    title: "Seragam SMA/SMK",
    color: "var(--level-sma)",
    caption: "Perkiraan ukuran atasan seragam SMA dan SMK",
    columns: topColumns,
    rows: [
      ["S", "155–161 cm", "96 cm", "65 cm"],
      ["M", "160–166 cm", "100 cm", "67 cm"],
      ["L", "165–171 cm", "104 cm", "69 cm"],
      ["XL", "170–176 cm", "108 cm", "71 cm"],
      ["L3", "di atas 175 cm", "112 cm", "73 cm"],
    ],
  },
  {
    id: "celana",
    tab: "Celana",
    title: "Celana panjang",
    color: "var(--lp-ink-soft)",
    caption: "Ukuran celana panjang SMP dan SMA dalam lingkar pinggang",
    // The number on these trousers is the waist in inches.
    columns: ["Ukuran", "Lingkar pinggang", "Dalam inci"],
    rows: [24, 26, 27, 28, 29, 30, 31, 32, 34].map((n) => [String(n), `${Math.round(n * 2.54)} cm`, `${n}"`]),
  },
];

export const wholesalePoints = ["Mulai 20 stel, semua jenjang", "Bisa bordir logo sekolah", "Siap sebelum tahun ajaran baru"];

export const steps = [
  ["Kirim jenjang dan ukuran", "Sebutkan jenjang, jenis seragam, ukuran, dan jumlah. Bisa lewat WhatsApp atau langsung di toko."],
  ["Kami cek stok dan harga", "Kami kabari ukuran yang ada dan totalnya. Kalau kosong, kami beri tahu kapan barang datang."],
  ["Ambil atau kirim", "Ambil di toko, atau kami kirim lewat kurir."],
];

export const faqs = [
  ["Bagaimana tahu ukuran yang pas?", "Coba langsung di toko, atau kirim tinggi badan dan ukuran seragam lama anak lewat WhatsApp. Kami bantu pilihkan."],
  ["Bisa pesan grosir untuk satu sekolah?", "Bisa. Kirim daftar jumlah per ukuran lewat WhatsApp. Pesanan mulai 20 stel dapat harga grosir."],
  ["Berapa lama pesanan grosir siap?", "Tergantung jumlah dan ukuran. Kirim daftar pesanan, kami kabari perkiraan tanggal siapnya."],
  ["Bisa tukar ukuran kalau tidak pas?", "Tanyakan syarat penukaran lewat WhatsApp sebelum membeli, dan simpan notanya."],
  ["Bisa bordir nama atau logo sekolah?", "Bisa. Kirim contoh logo atau nama lewat WhatsApp, kami kabari harga dan waktunya."],
];
