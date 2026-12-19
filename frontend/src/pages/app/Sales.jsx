import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import api from "../../services/api";
import { Badge, Card, PageHeader, Segmented } from "../../components/ui";
import SalesTable from "../../components/SalesTable";
import { cx } from "../../lib/ui-helpers";
import {
  announceStockChange,
  displayName,
  fetchAllProducts,
  formatNumber,
  formatRupiah,
  groupProducts,
  levelFilters,
  matchesLevel,
  productBase,
  formatUnits,
  sumByUnit,
  unitBreakdown,
} from "../../lib/inventory";

const MAX_NOTES_LENGTH = 500;
const FETCH_LIMIT = 500;

const dateFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const PAYMENT_METHODS = ["Tunai", "Transfer", "Debit", "QRIS"];

const PERIOD_OPTIONS = [
  { value: "today", label: "Hari ini" },
  { value: "30d", label: "30 hari" },
  { value: "all", label: "Semua" },
];

const CUSTOMER_OPTIONS = [
  { value: "umum", label: "Pembeli umum" },
  { value: "mitra", label: "Mitra / sekolah" },
];

const CUSTOMER_FILTERS = [
  { value: "Semua", label: "Semua pembeli" },
  { value: "umum", label: "Pembeli umum" },
  { value: "mitra", label: "Mitra / sekolah" },
];

// Matches backend validator: PG-01, SEK-02, etc.
const PARTNER_CODE = /^[A-Z]{2,4}-\d{2,3}$/;

function localDateIso(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDate(raw) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return dateFmt.format(d);
}

const customerLabel = (code) => (!code || code === "UMUM" ? "Pembeli umum" : `Mitra ${code}`);

// Mirrors server pricing rule: wholesale applies when qty >= min_wholesale_qty.
function linePrice(item, qty = item.qty) {
  const wholesale = item.wholesaleQty != null && qty >= item.wholesaleQty;
  return { wholesale, unitPrice: wholesale ? item.wholesalePrice : item.retailPrice };
}

function ItemCard({ item, onQty, onRemove }) {
  const { wholesale, unitPrice } = linePrice(item);
  const toWholesale = item.wholesaleQty != null ? item.wholesaleQty - item.qty : null;
  const left = item.stock - item.qty;
  const over = left < 0;
  const low = !over && left <= item.minStock;
  const msgId = `pesan-${item.id}`;

  return (
    <li
      className={cx(
        "flex flex-col gap-2 rounded-lg border p-3 transition-[border-color] duration-150 ease-out",
        over ? "border-danger bg-danger-bg-subtle" : "border-line bg-surface",
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
          <p className="break-words text-body-sm font-semibold leading-[1.35] text-fg">{item.name}</p>
          <p className="tabular text-small text-fg-secondary">
            Uk. {item.size} · {formatRupiah(unitPrice)} · stok {formatNumber(item.stock)} {item.unit}
          </p>
        </div>

        <div
          className={cx("flex shrink-0 items-center rounded-md border bg-surface", over ? "border-danger" : "border-line")}
          data-qty-of={item.id}
        >
          <button
            type="button"
            aria-label={`Kurangi ${item.name} ukuran ${item.size}`}
            disabled={item.qty <= 1}
            onClick={() => onQty(item.qty - 1)}
            className="row-hover grid size-8 place-items-center rounded-s-sm text-fg-secondary disabled:text-fg-disabled"
          >
            <Minus size={14} aria-hidden />
          </button>
          <label htmlFor={`qty-${item.id}`} className="sr-only">
            Jumlah {item.name} ukuran {item.size}
          </label>
          <input
            id={`qty-${item.id}`}
            inputMode="numeric"
            value={item.qty}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              onQty(Math.max(1, Number(digits) || 1));
            }}
            aria-invalid={over ? "true" : undefined}
            aria-describedby={over || low ? msgId : undefined}
            className={cx(
              "tabular w-10 bg-transparent text-center text-body-sm font-bold",
              over ? "text-danger" : "text-fg",
            )}
          />
          <button
            type="button"
            aria-label={`Tambah ${item.name} ukuran ${item.size}`}
            onClick={() => onQty(item.qty + 1)}
            className="row-hover grid size-8 place-items-center rounded-e-sm text-fg-secondary"
          >
            <Plus size={14} aria-hidden />
          </button>
        </div>

        <button
          type="button"
          aria-label={`Hapus ${item.name} ukuran ${item.size} dari nota`}
          onClick={onRemove}
          className="danger-hover grid size-8 shrink-0 place-items-center rounded-md text-fg-secondary"
        >
          <Trash2 size={15} aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-small">
        <Badge tone={wholesale ? "brand" : "neutral"}>{wholesale ? "Harga grosir" : "Harga eceran"}</Badge>
        <span className="text-fg-secondary">
          {wholesale
            ? `≥${formatNumber(item.wholesaleQty)} ${item.unit}`
            : toWholesale != null && item.wholesalePrice < item.retailPrice
              ? `Tambah ${formatNumber(toWholesale)} lagi untuk grosir ${formatRupiah(item.wholesalePrice)}`
              : ""}
        </span>
        <span className="tabular ms-auto font-semibold text-fg">{formatRupiah(unitPrice * item.qty)}</span>
      </div>

      {over && (
        <p id={msgId} className="flex items-center gap-1.5 text-small font-medium text-danger">
          <CircleAlert size={14} aria-hidden className="shrink-0" />
          <span>
            Melebihi stok. Maksimal {formatNumber(item.stock)} {item.unit} untuk ukuran {item.size}.
          </span>
        </p>
      )}
      {low && (
        <p id={msgId} className="flex items-center gap-1.5 text-small font-medium text-warning">
          <TriangleAlert size={14} aria-hidden className="shrink-0" />
          <span>
            Sisa {formatNumber(left)} {item.unit} setelah transaksi (min {item.minStock}).
          </span>
        </p>
      )}
    </li>
  );
}

/**
 * Grouped product picker: shows all products (filterable by level and search)
 * with 1-click size chips so every category is immediately reachable.
 */
function CatalogQuickSearch({ groups, catalogMap, takenMap, loading, onAdd }) {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("Semua");

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((g) => matchesLevel(g.level, level))
      .filter(
        (g) =>
          !q ||
          g.name.toLowerCase().includes(q) ||
          g.category.toLowerCase().includes(q) ||
          g.level.toLowerCase().includes(q) ||
          g.skus.some((s) => s.sku.toLowerCase().includes(q) || s.size.toLowerCase() === q),
      );
  }, [groups, query, level]);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-secondary"
          />
          <label htmlFor="cari-barang-nota" className="sr-only">
            Cari nama produk, jenjang, ukuran, atau SKU
          </label>
          <input
            id="cari-barang-nota"
            type="search"
            value={query}
            disabled={loading}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={loading ? "Memuat katalog produk…" : "Cari nama produk, ukuran, atau SKU…"}
            autoComplete="off"
            className="input min-h-[38px] w-full ps-9 text-body-sm text-fg"
          />
        </div>
        <Segmented label="Filter jenjang" size="sm" options={levelFilters} value={level} onChange={setLevel} />
      </div>

      <ul
        aria-label="Katalog produk untuk nota"
        className="max-h-[240px] divide-y divide-line overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface"
      >
        {loading ? (
          <li className="px-4 py-6 text-center text-small text-fg-secondary">Memuat daftar produk…</li>
        ) : filteredGroups.length === 0 ? (
          <li className="px-4 py-6 text-center text-small text-fg-secondary">
            Tidak ada produk yang cocok. Coba kata kunci atau jenjang lain.
          </li>
        ) : (
          filteredGroups.map((g) => (
            <li key={g.key} className="flex flex-col gap-2 px-3.5 py-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-body-sm font-semibold text-fg">{g.name}</span>
                <span className="text-caption text-fg-secondary">
                  {g.level} · {g.skus.length} ukuran
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.skus.map((s) => {
                  const item = catalogMap.get(s.id);
                  const inCart = takenMap.get(s.id) ?? 0;
                  const out = s.stock <= 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={out || !item}
                      onClick={() => item && onAdd(item)}
                      title={out ? "Stok habis" : `${g.name} Uk. ${s.size} · ${formatRupiah(s.retail)} · stok ${s.stock}`}
                      className={cx(
                        "tabular inline-flex min-h-[30px] items-center gap-1 rounded-md border px-2 py-0.5 text-caption font-medium transition-colors duration-150",
                        out
                          ? "cursor-not-allowed border-line bg-subtle text-fg-disabled line-through"
                          : inCart > 0
                            ? "border-brand bg-brand-soft font-semibold text-brand"
                            : "border-line bg-surface text-fg hover:border-brand hover:bg-subtle",
                      )}
                    >
                      <span>{s.size}</span>
                      <span className={cx("text-[11px]", inCart > 0 ? "text-brand" : "text-fg-secondary")}>
                        ({s.stock})
                      </span>
                      {inCart > 0 && <span className="font-bold">×{inCart}</span>}
                    </button>
                  );
                })}
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function SaleCreateDialog({ open, groups, catalogMap, loading, onClose, onSaved }) {
  const dialogRef = useRef(null);
  const listRef = useRef(null);

  const [paymentMethod, setPaymentMethod] = useState("Tunai");
  const [customerType, setCustomerType] = useState("umum");
  const [partnerCode, setPartnerCode] = useState("");
  const [partnerError, setPartnerError] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState([]);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const takenMap = useMemo(() => new Map(items.map((i) => [i.id, i.qty])), [items]);
  const qtyTotal = items.reduce((sum, i) => sum + i.qty, 0);
  const qtySplit = unitBreakdown(sumByUnit(items, (i) => i.qty));
  const subtotal = items.reduce((sum, i) => sum + i.qty * linePrice(i).unitPrice, 0);
  const wholesaleLines = items.filter((i) => linePrice(i).wholesale).length;
  const overCount = items.filter((i) => i.qty > i.stock).length;

  function addItem(c) {
    setItems((list) => {
      const existing = list.find((x) => x.id === c.id);
      if (existing) {
        return list.map((x) => (x.id === c.id ? { ...x, qty: x.qty + 1 } : x));
      }
      return [...list, { ...c, qty: 1 }];
    });
    if (formError) setFormError("");
  }

  async function save(e) {
    e.preventDefault();
    if (saving) return;

    if (items.length === 0) {
      setFormError("Tambahkan minimal satu barang ke nota sebelum menyimpan.");
      return;
    }
    if (overCount > 0) {
      setFormError(`Perbaiki ${overCount} barang yang melebihi stok sebelum menyimpan.`);
      listRef.current?.querySelector('input[aria-invalid="true"]')?.focus();
      return;
    }
    const code = partnerCode.trim().toUpperCase();
    if (customerType === "mitra" && !PARTNER_CODE.test(code)) {
      setPartnerError("Isi kode mitra, contoh PG-01 atau SEK-02.");
      document.getElementById("kode-mitra")?.focus();
      return;
    }

    setFormError("");
    setSaving(true);
    try {
      // Server determines retail/wholesale price per line.
      const { data } = await api.post("/transactions", {
        customerCode: customerType === "mitra" ? code : "UMUM",
        paymentMethod,
        notes: note.trim() || null,
        items: items.map((i) => ({ productId: i.id, quantity: i.qty })),
      });

      const saved = data.data;
      setItems([]);
      setNote("");
      setPartnerCode("");
      setCustomerType("umum");
      setPaymentMethod("Tunai");
      onSaved({
        code: saved.transaction.transaction_code,
        totalAmt: Number(saved.transaction.total_amount) || 0,
        qty: qtyTotal,
        qtySplit,
        alerts: saved.lowStockAlerts ?? [],
      });
    } catch (err) {
      const msg = err.response?.data?.message;
      setFormError(msg ? `${msg}.` : "Penjualan belum tersimpan. Periksa koneksi lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="nota-baru-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !saving) onClose();
      }}
      className="modal m-auto max-h-[calc(100dvh-2rem)] w-[min(920px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      <form noValidate onSubmit={save} className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex flex-col gap-0.5 text-start">
            <h2 id="nota-baru-title" className="text-heading font-bold text-fg">
              Catat penjualan baru
            </h2>
            <p className="text-small text-fg-secondary">
              Klik ukuran pada produk untuk langsung masuk ke nota, atur jumlah, lalu simpan.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup form penjualan"
            className="grid size-10 shrink-0 place-items-center rounded-md text-fg-secondary hover:bg-muted hover:text-fg"
          >
            <X size={18} aria-hidden />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col divide-y divide-line overflow-y-auto overscroll-contain lg:flex-row lg:divide-x lg:divide-y-0">
          <div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
            <CatalogQuickSearch
              groups={groups}
              catalogMap={catalogMap}
              takenMap={takenMap}
              loading={loading}
              onAdd={addItem}
            />

            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-body-sm font-semibold text-fg">Daftar barang di nota</h3>
                {items.length > 0 && (
                  <span className="tabular text-small text-fg-secondary">
                    {items.length} varian · {qtySplit}
                  </span>
                )}
              </div>

              <ul ref={listRef} className="flex flex-col gap-2">
                {items.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    onQty={(q) => {
                      setItems((list) => list.map((x) => (x.id === item.id ? { ...x, qty: q } : x)));
                      if (formError) setFormError("");
                    }}
                    onRemove={() => {
                      setItems((list) => list.filter((x) => x.id !== item.id));
                      if (formError) setFormError("");
                    }}
                  />
                ))}
                {items.length === 0 && (
                  <li className="rounded-lg border border-dashed border-line bg-subtle px-4 py-6 text-center text-body-sm text-fg-secondary">
                    Belum ada barang. Klik salah satu ukuran produk di atas.
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div className="flex flex-col gap-4 bg-subtle/40 p-5 lg:w-[320px] lg:shrink-0">
            <div className="flex flex-col gap-1.5">
              <span className="text-body-sm font-medium text-fg">Pembeli</span>
              <Segmented
                label="Jenis pembeli"
                options={CUSTOMER_OPTIONS}
                value={customerType}
                onChange={(v) => {
                  setCustomerType(v);
                  setPartnerError("");
                }}
                size="sm"
                full
              />
              {customerType === "mitra" && (
                <div className="flex flex-col gap-1 pt-1">
                  <label htmlFor="kode-mitra" className="text-small font-medium text-fg-secondary">
                    Kode mitra
                  </label>
                  <input
                    id="kode-mitra"
                    value={partnerCode}
                    onChange={(e) => {
                      setPartnerCode(e.target.value.toUpperCase());
                      setPartnerError("");
                    }}
                    placeholder="PG-01 atau SEK-02"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={partnerError ? "true" : undefined}
                    aria-describedby={partnerError ? "kode-mitra-error" : undefined}
                    className={cx("input tabular w-full text-body-sm text-fg", partnerError && "!border-danger")}
                  />
                  {partnerError && (
                    <p id="kode-mitra-error" className="text-small font-medium text-danger">
                      {partnerError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-body-sm font-medium text-fg">Metode pembayaran</span>
              <Segmented
                label="Metode pembayaran"
                options={PAYMENT_METHODS}
                value={paymentMethod}
                onChange={setPaymentMethod}
                size="sm"
                full
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="catatan-jual" className="text-body-sm font-medium text-fg">
                  Catatan (opsional)
                </label>
                <span className="tabular text-caption text-fg-secondary">
                  {note.length}/{MAX_NOTES_LENGTH}
                </span>
              </div>
              <textarea
                id="catatan-jual"
                name="notes"
                rows={2}
                maxLength={MAX_NOTES_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mis. Pesanan paket seragam SDN 02, diambil sore"
                className="input min-h-[64px] w-full resize-y leading-[1.5] text-fg placeholder:text-fg-placeholder"
              />
            </div>

            <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-4">
              <p className="flex text-body-sm">
                <span className="tabular flex-1 text-fg-secondary">
                  Subtotal ({formatUnits(qtyTotal)}{wholesaleLines ? `, ${wholesaleLines} grosir` : ""})
                </span>
                <span className="tabular font-medium text-fg">{formatRupiah(subtotal)}</span>
              </p>
              <p className="flex items-baseline pb-1">
                <span className="flex-1 text-title-sm font-semibold text-fg">Total</span>
                <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">
                  {formatRupiah(subtotal)}
                </span>
              </p>

              {formError && (
                <p className="flex items-center gap-1.5 text-small font-medium text-danger">
                  <CircleAlert size={14} aria-hidden className="shrink-0" />
                  <span>{formError}</span>
                </p>
              )}

              <button
                type="submit"
                aria-busy={saving}
                disabled={loading}
                className="btn-primary min-h-[42px] w-full aria-busy:opacity-85"
              >
                {saving ? (
                  <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
                ) : (
                  <Check size={16} aria-hidden />
                )}
                {saving ? "Menyimpan…" : "Simpan & kurangi stok"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </dialog>
  );
}

function TransactionDetailDialog({ transactionId, onClose }) {
  const ref = useRef(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (transactionId) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [transactionId]);

  useEffect(() => {
    if (!transactionId) return undefined;
    let alive = true;
    api
      .get(`/transactions/${encodeURIComponent(transactionId)}`)
      .then(({ data }) => {
        if (!alive) return;
        setDetail(data.data);
        setError("");
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError("Rincian nota belum bisa dimuat. Tutup lalu coba buka lagi.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [transactionId]);

  const isLoading = Boolean(transactionId) && (loading || (!detail && !error) || detail?.id !== transactionId);

  return (
    <dialog
      ref={ref}
      aria-labelledby="detail-nota-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="modal m-auto w-[min(560px,calc(100%-2rem))] max-w-none overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      <div className="flex max-h-[82dvh] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
            <h2 id="detail-nota-title" className="tabular font-mono text-title font-bold text-fg">
              {detail?.transaction_code ?? "Rincian nota"}
            </h2>
            {detail && (
              <p className="tabular text-small text-fg-secondary">
                {formatDate(detail.transaction_date)} · {detail.recorded_by}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup rincian nota"
            className="grid size-10 shrink-0 place-items-center rounded-md text-fg-secondary hover:bg-muted hover:text-fg"
          >
            <X size={18} aria-hidden />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-6 text-start">
          {isLoading ? (
            <p className="flex items-center gap-2 py-6 text-body-sm text-fg-secondary">
              <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] text-brand motion-reduce:animate-none" />
              Memuat rincian nota…
            </p>
          ) : error ? (
            <p className="flex items-center gap-2 text-body-sm font-medium text-danger">
              <TriangleAlert size={16} aria-hidden className="shrink-0" />
              {error}
            </p>
          ) : (
            detail && (
              <>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-subtle p-3.5 text-small">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-fg-secondary">Pembayaran</dt>
                    <dd className="font-semibold text-fg">{detail.payment_method}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-fg-secondary">Pembeli</dt>
                    <dd className="font-medium text-fg">{customerLabel(detail.customer_code)}</dd>
                  </div>
                  {detail.notes && (
                    <div className="col-span-2 flex flex-col gap-0.5">
                      <dt className="text-fg-secondary">Catatan</dt>
                      <dd className="text-pretty text-fg">{detail.notes}</dd>
                    </div>
                  )}
                </dl>

                <div className="flex flex-col gap-2">
                  <h3 className="eyebrow">Daftar barang</h3>
                  {detail.items?.length ? (
                    <ul className="divide-y divide-line rounded-lg border border-line">
                      {detail.items.map((it) => (
                        <li key={it.id} className="flex items-start gap-3 px-3.5 py-2.5">
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="break-words text-body-sm font-medium text-fg">{it.item_name}</span>
                            <span className="tabular text-small text-fg-secondary">
                              {it.size ? `Uk. ${it.size} · ` : ""}
                              {formatNumber(it.quantity)} {it.unit || "pcs"}
                              {it.unit_price != null ? ` × ${formatRupiah(it.unit_price)}` : ""}
                              {it.price_type === "WHOLESALE" ? " (grosir)" : ""}
                            </span>
                          </div>
                          {it.subtotal != null && (
                            <span className="tabular shrink-0 whitespace-nowrap text-body-sm font-semibold text-fg">
                              {formatRupiah(it.subtotal)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-lg border border-line bg-subtle px-3.5 py-4 text-body-sm text-fg-secondary">
                      Rincian barang untuk nota ini tidak ditemukan.
                    </p>
                  )}
                </div>
              </>
            )
          )}
        </div>

        {detail && !isLoading && !error && (
          <footer className="flex items-center justify-between border-t border-line bg-subtle px-6 py-3.5">
            <span className="text-body-sm font-semibold text-fg-secondary">Total transaksi</span>
            <span className="tabular text-title font-bold text-fg">{formatRupiah(Number(detail.total_amount) || 0)}</span>
          </footer>
        )}
      </div>
    </dialog>
  );
}

export default function Sales() {
  const [products, setProducts] = useState(null);
  const [transactions, setTransactions] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [banner, setBanner] = useState(null);
  const [bannerKey, setBannerKey] = useState(0);

  const [period, setPeriod] = useState("today");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("Semua");
  const [customerFilter, setCustomerFilter] = useState("Semua");
  const [selectedTrxId, setSelectedTrxId] = useState(null);

  const hasCustomRange = Boolean(startDate || endDate);

  const buildFilterParams = useCallback(() => {
    const params = { limit: FETCH_LIMIT, offset: 0 };
    if (paymentFilter !== "Semua") params.paymentMethod = paymentFilter;
    if (customerFilter !== "Semua") params.customerType = customerFilter;
    if (startDate || endDate) {
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
    } else if (period === "today") {
      const today = localDateIso(0);
      params.startDate = today;
      params.endDate = today;
    } else if (period === "30d") {
      params.startDate = localDateIso(-30);
    }
    return params;
  }, [paymentFilter, customerFilter, period, startDate, endDate]);

  const loadProducts = useCallback(async () => {
    const rows = await fetchAllProducts();
    setProducts(rows);
    return rows;
  }, []);

  const loadTransactions = useCallback(async () => {
    const { data } = await api.get("/transactions", { params: buildFilterParams() });
    setTransactions(data.data ?? []);
    setMeta(data.meta ?? null);
    return data;
  }, [buildFilterParams]);

  const reloadAll = useCallback(async () => {
    setLoadError(false);
    try {
      await Promise.all([loadProducts(), loadTransactions()]);
    } catch {
      setLoadError(true);
    }
  }, [loadProducts, loadTransactions]);

  useEffect(() => {
    let alive = true;
    fetchAllProducts()
      .then((rows) => {
        if (alive) setProducts(rows);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .get("/transactions", { params: buildFilterParams() })
      .then(({ data }) => {
        if (!alive) return;
        setTransactions(data.data ?? []);
        setMeta(data.meta ?? null);
        setLoadError(false);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, [buildFilterParams]);

  const groups = useMemo(() => (products ? groupProducts(products) : []), [products]);

  const catalogMap = useMemo(() => {
    const map = new Map();
    for (const p of products ?? []) {
      map.set(p.id, {
        id: p.id,
        sku: p.sku_code,
        name: displayName(productBase(p.full_name)),
        category: p.category,
        level: p.school_level,
        size: p.size,
        unit: p.unit || "pcs",
        stock: p.current_stock,
        minStock: p.min_stock,
        retailPrice: p.retail_price,
        wholesalePrice: p.wholesale_price,
        wholesaleQty: p.min_wholesale_qty,
      });
    }
    return map;
  }, [products]);

  async function handleSaved(result) {
    setCreateOpen(false);
    setBannerKey((k) => k + 1);
    setBanner(result);
    announceStockChange();
    await Promise.all([loadProducts(), loadTransactions()]);
  }

  const kpis = useMemo(() => {
    const total = meta?.total ?? 0;
    const revenue = meta?.totalRevenue ?? 0;
    const totalItems = meta?.totalItems ?? 0;
    const itemsSplit = unitBreakdown(meta?.itemsByUnit);
    const partners = meta?.partnerCount ?? 0;
    return [
      { label: "Total nota", value: formatNumber(total) },
      { label: "Total omzet", value: formatRupiah(revenue) },
      { label: "Item terjual", value: formatUnits(totalItems), detail: itemsSplit },
      { label: "Nota mitra", value: formatNumber(partners) },
    ];
  }, [meta]);

  return (
    <>
      <PageHeader
        pretitle={
          meta != null
            ? `Transaksi · Hari ini ${formatNumber(meta.todayCount)} nota`
            : "Transaksi · Pencatatan"
        }
        title="Penjualan"
        description="Catat transaksi penjualan dan pantau riwayat nota toko."
      >
        <button
          type="button"
          className="btn-primary"
          disabled={!products}
          onClick={() => setCreateOpen(true)}
        >
          <Plus size={16} aria-hidden />
          Catat Penjualan
        </button>
      </PageHeader>

      <div role="status" aria-live="polite">
        {banner && (
          <div
            key={bannerKey}
            className="appear flex flex-wrap items-start gap-3 rounded-md border border-brand-accent bg-brand-soft px-4 py-3"
          >
            <CircleCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-brand" />
            <div className="flex min-w-[12rem] flex-1 flex-col gap-1.5 text-start">
              <p className="tabular text-body-sm font-semibold text-brand">
                Nota {banner.code} tersimpan · {formatRupiah(banner.totalAmt)}
              </p>
              <p className="text-pretty text-body-sm text-fg">
                Stok untuk {formatUnits(banner.qty)} barang{banner.qtySplit ? ` (${banner.qtySplit})` : ""} otomatis dikurangi.
              </p>
              {banner.alerts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="inline-flex items-center gap-1 text-small font-semibold text-warning">
                    <TriangleAlert size={14} aria-hidden />
                    Stok menipis setelah transaksi:
                  </span>
                  {banner.alerts.map((a) => (
                    <Link
                      key={a.id}
                      to={`/stok-masuk?produk=${encodeURIComponent(a.sku_code)}`}
                      className="link-hover tabular inline-flex items-center gap-1 rounded-sm border border-warning/30 bg-warning-bg px-2 py-0.5 text-small font-semibold text-warning"
                    >
                      {displayName(productBase(a.full_name))} (sisa {a.current_stock})
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              aria-label="Tutup pemberitahuan"
              onClick={() => setBanner(null)}
              className="row-hover grid size-10 place-items-center rounded-md text-fg-secondary"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}
      </div>

      {loadError ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <TriangleAlert size={22} aria-hidden className="text-warning" />
          <p className="max-w-[46ch] text-pretty text-body leading-[1.5] text-fg">
            Data produk dan riwayat penjualan belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.
          </p>
          <button type="button" className="btn-secondary" onClick={reloadAll}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      ) : (
        <>
          <Card as="dl" className="grid grid-cols-2 lg:grid-cols-4" aria-label="Ringkasan penjualan">
            {kpis.map((k, i) => (
              <div
                key={k.label}
                className={cx(
                  "flex flex-col gap-1 border-line px-5 py-3.5 text-start",
                  i % 2 === 1 && "border-s",
                  i >= 2 && "border-t lg:border-t-0",
                  i === 2 && "lg:border-s",
                )}
              >
                <dt className="text-small text-fg-secondary">{k.label}</dt>
                <dd className="tabular text-title font-bold tracking-[-0.017em] text-fg">
                  {meta ? k.value : "—"}
                </dd>
                {meta && k.detail && <dd className="tabular text-small text-fg-secondary">{k.detail}</dd>}
              </div>
            ))}
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              label="Rentang waktu penjualan"
              options={PERIOD_OPTIONS}
              value={hasCustomRange ? "" : period}
              onChange={(val) => {
                setStartDate("");
                setEndDate("");
                setPeriod(val);
              }}
              size="sm"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="filter-tgl-mulai" className="sr-only">
                Tanggal mulai
              </label>
              <input
                id="filter-tgl-mulai"
                type="date"
                value={startDate}
                max={endDate || localDateIso(0)}
                onChange={(e) => setStartDate(e.target.value)}
                className={cx(
                  "tabular min-h-[38px] rounded-md border bg-surface px-2.5 py-1.5 text-small font-medium text-fg",
                  startDate ? "border-brand" : "border-line",
                )}
              />
              <span aria-hidden className="text-small text-fg-secondary">
                –
              </span>
              <label htmlFor="filter-tgl-akhir" className="sr-only">
                Tanggal akhir
              </label>
              <input
                id="filter-tgl-akhir"
                type="date"
                value={endDate}
                min={startDate || undefined}
                max={localDateIso(0)}
                onChange={(e) => setEndDate(e.target.value)}
                className={cx(
                  "tabular min-h-[38px] rounded-md border bg-surface px-2.5 py-1.5 text-small font-medium text-fg",
                  endDate ? "border-brand" : "border-line",
                )}
              />
              {hasCustomRange && (
                <button
                  type="button"
                  aria-label="Hapus rentang tanggal"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                  }}
                  className="row-hover grid size-9 place-items-center rounded-md text-fg-secondary"
                >
                  <X size={15} aria-hidden />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
              <div className="relative">
                <label htmlFor="filter-pembeli" className="sr-only">
                  Filter jenis pembeli
                </label>
                <select
                  id="filter-pembeli"
                  value={customerFilter}
                  onChange={(e) => setCustomerFilter(e.target.value)}
                  className="min-h-[38px] appearance-none rounded-md border border-line bg-surface py-1.5 pe-8 ps-3 text-small font-medium text-fg"
                >
                  {CUSTOMER_FILTERS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  aria-hidden
                  className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-fg-secondary"
                />
              </div>

              <div className="relative">
                <label htmlFor="filter-bayar" className="sr-only">
                  Filter metode pembayaran
                </label>
                <select
                  id="filter-bayar"
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  className="min-h-[38px] appearance-none rounded-md border border-line bg-surface py-1.5 pe-8 ps-3 text-small font-medium text-fg"
                >
                  <option value="Semua">Semua bayar</option>
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  aria-hidden
                  className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-fg-secondary"
                />
              </div>
            </div>
          </div>

          <Card aria-label="Riwayat penjualan" className="overflow-hidden">
            {!transactions ? (
              <div className="divide-y divide-line">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} aria-hidden className="flex items-center gap-3 px-5 py-3.5">
                    <span className="h-3.5 w-32 rounded-xs bg-muted" />
                    <span className="h-3.5 w-56 rounded-xs bg-muted" />
                    <span className="ml-auto h-3.5 w-24 rounded-xs bg-muted" />
                  </div>
                ))}
              </div>
            ) : transactions.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="font-semibold text-fg">
                  {period === "today" && !hasCustomRange
                    ? "Belum ada penjualan hari ini"
                    : "Tidak ada transaksi pada filter ini"}
                </p>
                <p className="mt-1 text-body-sm text-fg-secondary">
                  Catat transaksi baru atau ubah rentang waktu untuk melihat nota sebelumnya.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" className="btn-primary" onClick={() => setCreateOpen(true)}>
                    <Plus size={15} aria-hidden />
                    Catat Penjualan
                  </button>
                  {period === "today" && !hasCustomRange && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setPeriod("30d")}
                    >
                      Lihat 30 hari terakhir
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <SalesTable transactions={transactions} onSelectDetail={setSelectedTrxId} />
            )}
          </Card>
        </>
      )}

      <SaleCreateDialog
        open={createOpen}
        groups={groups}
        catalogMap={catalogMap}
        loading={!products}
        onClose={() => setCreateOpen(false)}
        onSaved={handleSaved}
      />

      <TransactionDetailDialog transactionId={selectedTrxId} onClose={() => setSelectedTrxId(null)} />
    </>
  );
}
