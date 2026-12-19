import api from "../services/api";

/**
 * Inventory helpers shared by Produk & Stok and Stok Masuk.
 *
 * The backend stores one row per size (one SKU each), named
 * "<category> - <VARIANT> (Uk. <size>)". The pages group those rows back into
 * products by the name without the size.
 */

const PAGE = 500; // the API's maximum page size

/** Every product row, following `offset` until a short page comes back. */
export async function fetchAllProducts() {
  const all = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data } = await api.get("/products", { params: { limit: PAGE, offset } });
    const rows = data.data ?? [];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

/** "Rok Panjang SD - MERAH (Uk. L)" → "Rok Panjang SD - MERAH" */
export function productBase(fullName = "") {
  return fullName.replace(/\s*\(Uk\.[^)]*\)\s*$/, "").trim();
}

// Abbreviations kept in capitals: school levels and stock codes seen in the data.
const keepUpper = /^(TK|SD|SMP|SMA|SMK|PDL|BB)$/;

/** "Rok Panjang SD - MERAH" → "Rok Panjang SD - Merah" (variant out of all caps). */
export function displayName(base) {
  const i = base.lastIndexOf(" - ");
  if (i === -1) return base;
  const variant = base
    .slice(i + 3)
    .split(/\s+/)
    .map((w) => (keepUpper.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
    .join(" ");
  return `${base.slice(0, i)} - ${variant}`;
}

/** Backend alert_status → the tone names the UI already uses. */
export const alertTone = { KRITIS: "danger", MENIPIS: "warning", AMAN: "ok" };
export const alertLabel = { danger: "Kritis", warning: "Menipis", ok: "Aman" };
const severity = { danger: 2, warning: 1, ok: 0 };

/** Group SKU rows into products, keeping the API's SKU order (sizes ascend within a product). */
export function groupProducts(rows) {
  const map = new Map();
  for (const r of rows) {
    const key = productBase(r.full_name) || `${r.category} - ${r.variant_name}`;
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        name: displayName(key),
        category: r.category,
        variant: r.variant_name,
        level: r.school_level,
        unit: r.unit,
        skus: [],
      };
      map.set(key, g);
    }
    g.skus.push({
      id: r.id,
      sku: r.sku_code,
      size: r.size,
      stock: r.current_stock,
      min: r.min_stock, // dihitung model forecasting
      orderUpTo: r.order_up_to,
      retail: r.retail_price,
      price: r.wholesale_price,
      wholesaleQty: r.min_wholesale_qty,
      status: alertTone[r.alert_status] ?? "ok",
      restock: r.recommended_restock_qty ?? 0,
    });
  }
  return [...map.values()].map((g) => {
    const prices = g.skus.map((s) => s.price).filter((p) => p != null);
    const retails = g.skus.map((s) => s.retail).filter((p) => p != null);
    return {
      ...g,
      total: g.skus.reduce((n, s) => n + s.stock, 0),
      status: g.skus.reduce((worst, s) => (severity[s.status] > severity[worst] ? s.status : worst), "ok"),
      priceMin: prices.length ? Math.min(...prices) : null,
      priceMax: prices.length ? Math.max(...prices) : null,
      retailMin: retails.length ? Math.min(...retails) : null,
      retailMax: retails.length ? Math.max(...retails) : null,
      wholesaleQty: g.skus[0]?.wholesaleQty ?? null,
    };
  });
}

/** Level filter chips. A row like "Pramuka / SMP" matches both Pramuka and SMP. */
export const levelFilters = ["Semua", "SD", "SMP", "SMA", "Pramuka", "Umum", "Adat"];
export function matchesLevel(level, filter) {
  if (filter === "Semua") return true;
  return level.split("/").some((part) => part.trim() === filter);
}

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
export const formatRupiah = (n) => rupiah.format(n);
const plain = new Intl.NumberFormat("id-ID");
export const formatNumber = (n) => plain.format(n);

// Products are sold per piece (pcs) or per pack (bks). A total across products mixes both,
// so it is labelled "unit"; a single product keeps its own unit. Packs are never converted
// to pieces: there is no data on how many pieces a pack holds.
const unitNames = { pcs: "potong", bks: "bungkus" };

/** "130 unit" for a total that may mix pieces and packs. */
export const formatUnits = (n) => `${formatNumber(Number(n) || 0)} unit`;

/** Sum quantities per product unit: { pcs: 99, bks: 31 }. */
export function sumByUnit(rows, qtyOf, unitOf = (r) => r.unit) {
  const out = {};
  for (const r of rows ?? []) {
    const unit = unitOf(r) || "pcs";
    out[unit] = (out[unit] || 0) + (Number(qtyOf(r)) || 0);
  }
  return out;
}

/** "99 potong · 31 bungkus", pieces first; empty when there is nothing to split. */
export function unitBreakdown(byUnit) {
  return Object.entries(byUnit ?? {})
    .filter(([, n]) => Number(n) > 0)
    .sort(([a], [b]) => (a === "pcs" ? -1 : b === "pcs" ? 1 : a.localeCompare(b)))
    .map(([unit, n]) => `${formatNumber(n)} ${unitNames[unit] ?? unit}`)
    .join(" · ");
}

/** "Rp 57.000" or "Rp 57.000–71.000" for a price range. */
export function priceRange(min, max) {
  if (min == null) return "—";
  if (min === max) return formatRupiah(min);
  return `${formatRupiah(min)}–${plain.format(max)}`;
}

/** Tanggal lokal "YYYY-MM-DD", digeser `offsetDays` hari dari hari ini. */
export function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Rp 1,2 jt" / "Rp 850 rb" untuk angka besar di kartu ringkasan. */
export function compactRupiah(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return `Rp ${(v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
  if (v >= 1e6) return `Rp ${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  if (v >= 1e3) return `Rp ${Math.round(v / 1e3).toLocaleString("id-ID")} rb`;
  return formatRupiah(v);
}

/** "2026-11" → "Nov" (atau "Nov 26" dengan withYear). */
export function monthLabel(ym, withYear = false) {
  const [y, m] = String(ym).split("-").map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString("id-ID", { month: "short" });
  return withYear ? `${label} ${String(y).slice(2)}` : label;
}

/** "Rp 80.000 · grosir Rp 57.000 (≥11)" for exports and tooltips. */
export function priceText(p) {
  const retail = priceRange(p.retailMin, p.retailMax);
  const wholesale = priceRange(p.priceMin, p.priceMax);
  return `${retail} · grosir ${wholesale}${p.wholesaleQty ? ` (≥${p.wholesaleQty})` : ""}`;
}

/** Let the header refresh its low-stock count after stock changes anywhere. */
export const STOCK_CHANGED = "stok:berubah";
export const announceStockChange = () => window.dispatchEvent(new Event(STOCK_CHANGED));
