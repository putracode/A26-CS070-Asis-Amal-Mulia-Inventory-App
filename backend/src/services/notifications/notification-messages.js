const numberFormat = new Intl.NumberFormat("id-ID");
const formatNumber = (value) => numberFormat.format(Number(value) || 0);

const STATUS_RANK = { KRITIS: 0, MENIPIS: 1, AMAN: 2 };
const STATUS_LABEL = { KRITIS: "KRITIS", MENIPIS: "MENIPIS", AMAN: "AMAN" };
const MAX_ITEMS_PER_MESSAGE = 8;

const sortUrgent = (items) =>
  [...items].sort(
    (a, b) =>
      (STATUS_RANK[a.alert_status] ?? 3) - (STATUS_RANK[b.alert_status] ?? 3) ||
      (Number(a.current_stock) || 0) - (Number(b.current_stock) || 0) ||
      String(a.sku_code ?? "").localeCompare(String(b.sku_code ?? "")),
  );

function formatItem(item) {
  const unit = item.unit || "pcs";
  const parts = [
    STATUS_LABEL[item.alert_status] ?? item.alert_status,
    `sisa ${formatNumber(item.current_stock)} ${unit}`,
    `min ${formatNumber(item.min_stock)} ${unit}`,
  ];
  if (Number(item.recommended_restock_qty) > 0) {
    parts.push(`saran pesan ${formatNumber(item.recommended_restock_qty)} ${unit}`);
  }
  const name = String(item.full_name || item.sku_code || "Produk").slice(0, 120);
  const sku = item.sku_code ? ` [${item.sku_code}]` : "";
  return `• ${name}${sku}\n  ${parts.join(" · ")}`;
}

function appendLink(text, appUrl) {
  const url = String(appUrl || "").replace(/\/+$/, "");
  return url ? `${text}\n\nLihat daftar: ${url}/produk?stok=menipis` : text;
}

function summarize(items) {
  const critical = items.filter((item) => item.alert_status === "KRITIS").length;
  const warning = items.filter((item) => item.alert_status === "MENIPIS").length;
  return { critical, warning };
}

function itemLines(items) {
  const sorted = sortUrgent(items);
  const shown = sorted.slice(0, MAX_ITEMS_PER_MESSAGE);
  const remaining = sorted.length - shown.length;
  const lines = shown.map(formatItem);
  if (remaining > 0) lines.push(`…dan ${formatNumber(remaining)} ukuran lainnya.`);
  return lines.join("\n");
}

export function buildStockAlertMessage({ source, reference, items, appUrl }) {
  const urgent = (items ?? []).filter((item) => item && item.alert_status && item.alert_status !== "AMAN");
  if (!urgent.length) return "";

  const { critical, warning } = summarize(urgent);
  let heading = "Peringatan stok";
  if (source === "SALE") {
    heading = reference ? `Peringatan stok — Penjualan ${reference}` : "Peringatan stok — Penjualan";
  } else if (source === "STOCK_MOVEMENT") {
    heading = "Peringatan stok — Pergerakan stok";
  } else if (source === "FORECAST") {
    heading = "Peringatan stok — Prediksi baru";
  }

  const body = [
    `⚠️ ${heading}`,
    `${formatNumber(urgent.length)} ukuran perlu perhatian (${formatNumber(critical)} kritis, ${formatNumber(warning)} menipis).`,
    "",
    itemLines(urgent),
  ].join("\n");

  return appendLink(body, appUrl);
}

export function buildLowStockSummaryMessage({ items, appUrl }) {
  const urgent = (items ?? []).filter((item) => item && item.alert_status && item.alert_status !== "AMAN");
  if (!urgent.length) {
    return appendLink("✅ Semua stok aman\nTidak ada ukuran yang menipis atau kritis saat ini.", appUrl);
  }
  const { critical, warning } = summarize(urgent);
  const body = [
    "⚠️ Ringkasan stok menipis & kritis",
    `${formatNumber(urgent.length)} ukuran perlu dipesan (${formatNumber(critical)} kritis, ${formatNumber(warning)} menipis).`,
    "",
    itemLines(urgent),
  ].join("\n");
  return appendLink(body, appUrl);
}

export function buildTestMessage() {
  return "✅ Tes notifikasi Telegram berhasil.\nBot informasi stok Toko Seragam Asis Amal Mulia sudah terhubung.";
}
