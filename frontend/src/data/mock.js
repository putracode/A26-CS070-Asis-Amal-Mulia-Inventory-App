// Sample data copied from the "asis amal" design (mockup.pen).
// Replace each export with the matching API call when wiring the backend.

export const currentUser = { name: "Ibu Asis", initials: "IA", role: "Pemilik toko" };

// Store status card in the mobile drawer (design variant E).
export const storeStatus = { label: "Toko buka · shift pagi", today: "23 nota · Rp 2,14 jt" };

/* ---------- 01 · Dasbor ---------- */
export const dashboardStats = [
  { label: "Penjualan", value: "Rp 48,6 jt", delta: "+12%", trend: "up", tone: "good", sub: "81% dari target Rp 60 jt", progress: 81, bar: "brand" },
  { label: "Seragam terjual", value: "1.284 stel", delta: "+8%", trend: "up", tone: "good", sub: "vs 1.189 stel bulan lalu", progress: 68, bar: "brand" },
  { label: "Nilai stok gudang", value: "Rp 312 jt", delta: "−3%", trend: "down", tone: "bad", sub: "6.920 pcs di 186 varian", progress: 55, bar: "brand-mid" },
  { label: "Stok menipis", value: "7 varian", delta: "+2", trend: "up", tone: "bad", sub: "3 varian di bawah 10 pcs", progress: 30, bar: "warning" },
];

// Weekly sales per channel in stel: [toko fisik, whatsapp, shopee]
export const weeklyChannelSales = [
  [30, 17, 8], [33, 18, 9], [28, 15, 8], [32, 17, 9], [35, 19, 10], [41, 23, 11], [49, 27, 13], [46, 25, 13],
  [39, 21, 11], [37, 20, 10], [44, 24, 12], [50, 27, 14], [56, 30, 15], [65, 36, 18], [77, 42, 21], [94, 51, 26],
];

export const levelShare = [
  { level: "SD", pct: 54, color: "var(--brand)" },
  { level: "SMP", pct: 22, color: "var(--brand-mid)" },
  { level: "SMA/SMK", pct: 15, color: "var(--brand-accent)" },
  { level: "Pramuka", pct: 9, color: "var(--brand-tint)" },
];

export const recentTransactions = [
  { id: "#INV-2481", product: "Kemeja putih SD lengan pendek", size: "10", qty: 3, channel: "WhatsApp", total: "Rp 255.000", time: "10:42" },
  { id: "#INV-2480", product: "Rok biru SMP", size: "L", qty: 2, channel: "Toko", total: "Rp 190.000", time: "10:15" },
  { id: "#INV-2479", product: "Set pramuka penggalang", size: "12", qty: 1, channel: "Shopee", total: "Rp 165.000", time: "09:58" },
  { id: "#INV-2478", product: "Celana abu SMA", size: "M", qty: 4, channel: "Toko", total: "Rp 420.000", time: "09:31" },
  { id: "#INV-2477", product: "Dasi merah SD", size: "—", qty: 12, channel: "WhatsApp", total: "Rp 96.000", time: "09:02" },
];

export const lowStock = [
  { name: "Kemeja putih SD", size: "Ukuran 10", qty: 6 },
  { name: "Celana pramuka", size: "Ukuran XL", qty: 4 },
  { name: "Rok biru SMP", size: "Ukuran L", qty: 8 },
  { name: "Dasi abu SMA", size: "All size", qty: 11 },
  { name: "Topi merah SD", size: "All size", qty: 12 },
];

/* ---------- 02 · Produk & Stok ---------- */
export const products = [
  { name: "Kemeja putih SD lengan pendek", sku: "SRG-SD-001", level: "SD", sizes: [["6", 14], ["8", 22], ["10", 6], ["12", 9]], price: "Rp 85.000" },
  { name: "Celana merah SD", sku: "SRG-SD-004", level: "SD", sizes: [["6", 20], ["8", 31], ["10", 18], ["12", 12]], price: "Rp 75.000" },
  { name: "Kemeja putih SMP", sku: "SRG-SMP-001", level: "SMP", sizes: [["S", 34], ["M", 22], ["L", 18], ["XL", 15]], price: "Rp 95.000" },
  { name: "Rok biru SMP", sku: "SRG-SMP-006", level: "SMP", sizes: [["S", 19], ["M", 16], ["L", 8], ["XL", 21]], price: "Rp 95.000" },
  { name: "Celana abu SMA", sku: "SRG-SMA-003", level: "SMA/SMK", sizes: [["S", 28], ["M", 40], ["L", 27], ["XL", 12]], price: "Rp 105.000" },
  { name: "Set pramuka penggalang", sku: "SRG-PRM-002", level: "Pramuka", sizes: [["10", 12], ["12", 14], ["S", 9], ["M", 4]], price: "Rp 165.000" },
  { name: "Dasi abu SMA", sku: "ATR-SMA-001", level: "Atribut", sizes: [["All", 11]], price: "Rp 12.000" },
  { name: "Topi merah SD", sku: "ATR-SD-002", level: "Atribut", sizes: [["All", 42]], price: "Rp 15.000" },
];

export const productLevels = ["Semua", "SD", "SMP", "SMA/SMK", "Pramuka", "Atribut"];

/* ---------- 03 · Stok Masuk ---------- */
export const stockInSizes = [
  { size: "6", current: 14, qty: "20" },
  { size: "8", current: 22, qty: "20" },
  { size: "10", current: 6, qty: "30" },
  { size: "12", current: 9, qty: "-5" },
  { size: "13", current: 0, qty: "" },
];

export const stockInSplit = [
  { level: "SD", share: 1, color: "bg-brand-strong" },
  { level: "SMP", share: 1, color: "bg-brand-mid" },
  { level: "SMA", share: 1, color: "bg-brand-accent" },
  { level: "Pramuka", share: 1, color: "bg-brand-tint" },
];

export const stockInHistory = [
  {
    group: "Hari ini",
    entries: [
      { name: "Celana abu SMA", meta: "M 20 · L 20 · Ibu Asis · 09:58", qty: 40 },
      { name: "Dasi merah SD", meta: "All size · Dedi · 08:40", qty: 60 },
    ],
  },
  {
    group: "Kemarin",
    entries: [
      { name: "Kemeja putih SMP", meta: "S 15 · M 15 · L 10 · Ibu Asis · 16:12", qty: 40 },
      { name: "Rok biru SMP", meta: "S 10 · M 10 · Rina · 11:05", qty: 20 },
      { name: "Topi merah SD", meta: "All size · Dedi · 10:20", qty: 36 },
    ],
  },
];

/* ---------- 04 · Penjualan ---------- */
export const saleItems = [
  { id: 1, name: "Kemeja putih SD lengan pendek", size: "10", price: 85000, stock: 6, qty: 3 },
  { id: 2, name: "Celana merah SD", size: "10", price: 75000, stock: 18, qty: 3 },
  { id: 3, name: "Rok biru SMP", size: "L", price: 95000, stock: 8, qty: 10 },
];

export const minimumStock = 5;

export const todayKpis = [
  { label: "Omzet hari ini", value: "Rp 2.140.000" },
  { label: "Nota", value: "23" },
  { label: "Stel terjual", value: "61" },
  { label: "Kanal terbanyak", value: "Toko · 57%" },
];

export const salesHistory = [
  { id: "#INV-2481", time: "10:42", items: "Kemeja putih SD (10) ×3", channel: "WhatsApp", cashier: "Rina", total: "Rp 255.000" },
  { id: "#INV-2480", time: "10:15", items: "Rok biru SMP (L) ×2", channel: "Toko", cashier: "Dedi", total: "Rp 190.000" },
  { id: "#INV-2479", time: "09:58", items: "Set pramuka penggalang (12) ×1", channel: "Shopee", cashier: "Rina", total: "Rp 165.000" },
  { id: "#INV-2478", time: "09:31", items: "Celana abu SMA (M) ×4", channel: "Toko", cashier: "Dedi", total: "Rp 420.000" },
  { id: "#INV-2477", time: "09:02", items: "Dasi merah SD ×12 · Topi ×12", channel: "WhatsApp", cashier: "Rina", total: "Rp 276.000" },
  { id: "#INV-2476", time: "08:47", items: "Kemeja putih SMP (M) ×2", channel: "Toko", cashier: "Dedi", total: "Rp 190.000" },
  { id: "#INV-2475", time: "08:20", items: "Celana merah SD (8) ×5", channel: "WhatsApp", cashier: "Rina", total: "Rp 375.000" },
  { id: "#INV-2474", time: "08:05", items: "Kemeja putih SD (12) ×3", channel: "Toko", cashier: "Dedi", total: "Rp 255.000" },
];

/* ---------- 05 · Insight Bisnis ---------- */
export const insightKpis = [
  { label: "Omzet 12 bulan", value: "Rp 612 jt", sub: "+9% vs tahun lalu", good: true },
  { label: "Stel terjual", value: "8.940", sub: "54% dari jenjang SD" },
  { label: "Rata-rata per nota", value: "Rp 186 rb", sub: "2,7 stel per nota" },
  { label: "Perputaran stok", value: "4,2×", sub: "stok habis ± tiap 87 hari" },
];

export const monthlyTrend = [
  ["Des", 310], ["Jan", 380], ["Feb", 290], ["Mar", 330], ["Apr", 420], ["Mei", 960],
  ["Jun", 2040], ["Jul", 2200], ["Agu", 640], ["Sep", 380], ["Okt", 350], ["Nov", 420],
];

export const keyInsights = [
  { icon: "calendar-range", title: "Juni–Juli = 46% omzet setahun", desc: "Dua bulan musim ajaran baru menyumbang hampir separuh penjualan. Stok harus siap sebelum pertengahan Mei." },
  { icon: "ruler", title: "Ukuran 8–12 paling cepat habis", desc: "Di jenjang SD, ukuran 8–12 terjual 3× lebih cepat dibanding ukuran 6 dan 13." },
  { icon: "message-circle", title: "WhatsApp tumbuh tercepat", desc: "Pesanan WhatsApp naik dari 18% ke 31% kanal penjualan, banyak berupa grosir sekolah." },
];

export const topProducts = [
  ["Kemeja putih SD lengan pendek", 2140], ["Celana merah SD", 1720], ["Kemeja putih SMP", 980],
  ["Rok biru SMP", 760], ["Celana abu SMA", 690], ["Set pramuka penggalang", 540], ["Dasi merah SD", 510],
];

// Stock movement in pcs: [month, masuk, keluar]
export const stockMovement = [
  ["Jun", 260, 1780], ["Jul", 100, 1920], ["Agu", 230, 550], ["Sep", 360, 330], ["Okt", 330, 300], ["Nov", 780, 360],
];

/* ---------- 06 · Prediksi & Restock ---------- */
// [month, value, isForecast, rangeSpread]
export const forecastSeries = [
  ["Mei", 420, false], ["Jun", 980, false], ["Jul", 1040, false], ["Agu", 260, false], ["Sep", 140, false],
  ["Okt", 120, false], ["Nov", 150, false], ["Des", 130, true, 60], ["Jan", 160, true, 80], ["Feb", 190, true, 100],
  ["Mar", 230, true, 120], ["Apr", 300, true, 160], ["Mei", 460, true, 220], ["Jun", 1050, true, 360], ["Jul", 1120, true, 400],
];

export const restockLines = [
  ["Prediksi terjual Mei–Jul", "2.630 stel"],
  ["Rentang keyakinan", "2.140 – 3.120"],
  ["Stok saat ini", "76 pcs"],
  ["Stok pengaman (15%)", "+390 stel"],
];

export const sizePlan = [
  { size: "Ukuran 6", stock: 14, pred: 210, safety: 30, order: 226 },
  { size: "Ukuran 8", stock: 22, pred: 520, safety: 80, order: 578 },
  { size: "Ukuran 9", stock: 25, pred: 480, safety: 70, order: 525 },
  { size: "Ukuran 10", stock: 6, pred: 640, safety: 100, order: 734 },
  { size: "Ukuran 12", stock: 9, pred: 560, safety: 80, order: 631 },
  { size: "Ukuran 13", stock: 0, pred: 220, safety: 30, order: 250 },
];

export const modelComparison = [
  { name: "XGBoost", mae: "12,4", mape: "11,8%", best: true },
  { name: "Prophet", mae: "15,1", mape: "14,6%" },
  { name: "Baseline (rata-rata musiman)", mae: "21,7", mape: "22,3%" },
];
