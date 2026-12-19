const numberFormat = new Intl.NumberFormat("id-ID");
const formatNumber = (value) => numberFormat.format(Number(value) || 0);

const STATUS_RANK = { KRITIS: 0, MENIPIS: 1, AMAN: 2 };
const STATUS_EMOJI = { KRITIS: "🔴", MENIPIS: "🟠" };
const MAX_ITEMS_PER_MESSAGE = 8;

const sortUrgent = (items) =>
  [...items].sort(
    (a, b) =>
      (STATUS_RANK[a.alert_status] ?? 3) - (STATUS_RANK[b.alert_status] ?? 3) ||
      (Number(a.current_stock) || 0) - (Number(b.current_stock) || 0) ||
      String(a.sku_code ?? "").localeCompare(String(b.sku_code ?? "")),
  );

function formatItem(item, index) {
  const unit = item.unit || "pcs";
  const name = String(item.full_name || item.sku_code || "Produk").slice(0, 120);
  const sku = item.sku_code || "-";
  const emoji = STATUS_EMOJI[item.alert_status] ?? "⚠️";
  const lines = [
    `${index}. ${emoji} ${name}`,
    `   SKU: ${sku}`,
    `   Status: ${item.alert_status}`,
    `   Stok saat ini: ${formatNumber(item.current_stock)} ${unit}`,
    `   Stok minimum: ${formatNumber(item.min_stock)} ${unit}`,
  ];
  if (Number(item.recommended_restock_qty) > 0) {
    lines.push(`   Saran pesan: ${formatNumber(item.recommended_restock_qty)} ${unit}`);
  }
  return lines.join("\n");
}

function itemLines(items) {
  const sorted = sortUrgent(items);
  const shown = sorted.slice(0, MAX_ITEMS_PER_MESSAGE);
  const remaining = sorted.length - shown.length;
  const blocks = shown.map((item, index) => formatItem(item, index + 1));
  if (remaining > 0) blocks.push(`…dan ${formatNumber(remaining)} ukuran lainnya.`);
  return blocks.join("\n\n");
}

function appendLink(text, appUrl) {
  const url = String(appUrl || "").replace(/\/+$/, "");
  return url ? `${text}\n\n🔗 Lihat daftar lengkap:\n${url}/produk?stok=menipis` : text;
}

function summarize(items) {
  const critical = items.filter((item) => item.alert_status === "KRITIS").length;
  const warning = items.filter((item) => item.alert_status === "MENIPIS").length;
  return { critical, warning };
}

function countLines(urgentLength, critical, warning) {
  return [
    `${formatNumber(urgentLength)} ukuran perlu dipesan:`,
    `• ${formatNumber(critical)} kritis`,
    `• ${formatNumber(warning)} menipis`,
  ].join("\n");
}

function sourceLabel(source, reference) {
  if (source === "SALE") return reference ? `Penjualan ${reference}` : "Penjualan";
  if (source === "STOCK_MOVEMENT") {
    const movement = { OUT: "Pengurangan stok", IN: "Stok masuk", ADJUSTMENT: "Penyesuaian stok" }[
      String(reference ?? "").toUpperCase()
    ];
    return movement || "Pergerakan stok";
  }
  if (source === "FORECAST") return "Prediksi stok terbaru";
  return reference ? `Pemantauan stok (${reference})` : "Pemantauan stok";
}

export function buildStockAlertMessage({ source, reference, items, appUrl }) {
  const urgent = (items ?? []).filter((item) => item && item.alert_status && item.alert_status !== "AMAN");
  if (!urgent.length) return "";

  const { critical, warning } = summarize(urgent);
  const body = [
    "⚠️ PERINGATAN STOK",
    `Sumber: ${sourceLabel(source, reference)}`,
    "",
    countLines(urgent.length, critical, warning),
    "",
    "Ukuran yang perlu ditindaklanjuti:",
    itemLines(urgent),
    "",
    "Tindak lanjut: segera cek stok dan lakukan restock.",
  ].join("\n");

  return appendLink(body, appUrl);
}

export function buildLowStockSummaryMessage({ items, appUrl }) {
  const urgent = (items ?? []).filter((item) => item && item.alert_status && item.alert_status !== "AMAN");
  if (!urgent.length) {
    const safe = [
      "✅ SEMUA STOK AMAN",
      "Tidak ada ukuran yang menipis atau kritis saat ini.",
      "",
      "Tindak lanjut: tidak perlu restock saat ini.",
    ].join("\n");
    return appendLink(safe, appUrl);
  }
  const { critical, warning } = summarize(urgent);
  const body = [
    "📋 RINGKASAN STOK SAAT INI",
    "",
    countLines(urgent.length, critical, warning),
    "",
    "Daftar paling mendesak:",
    itemLines(urgent),
    "",
    "Tindak lanjut: buka daftar produk untuk melihat semua ukuran yang perlu dipesan.",
  ].join("\n");
  return appendLink(body, appUrl);
}

export function buildTestMessage() {
  return [
    "✅ KONEKSI TELEGRAM BERHASIL",
    "Bot informasi stok Toko Seragam Asis Amal Mulia sudah terhubung.",
    "Peringatan otomatis akan dikirim saat stok berubah menjadi MENIPIS atau KRITIS.",
  ].join("\n");
}
