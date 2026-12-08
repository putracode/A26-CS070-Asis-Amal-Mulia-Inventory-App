import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Download,
  LoaderCircle,
  Minus,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, PageHeader, Segmented } from "../../components/ui";
import { cx, td, th } from "../../lib/ui-helpers";
import {
  announceStockChange,
  displayName,
  fetchAllProducts,
  formatNumber,
  formatRupiah,
  productBase,
} from "../../lib/inventory";

const MAX_NOTES_LENGTH = 500;
const PAGE_SIZE = 10;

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

const CUSTOMER_OPTIONS = [
  { value: "umum", label: "Pembeli umum" },
  { value: "mitra", label: "Mitra / sekolah" },
];
const CUSTOMER_FILTERS = [
  { value: "Semua", label: "Semua pembeli" },
  { value: "umum", label: "Pembeli umum" },
  { value: "mitra", label: "Mitra / sekolah" },
];
// Sama dengan validator backend: PG-01, SEK-02, dst.
const PARTNER_CODE = /^[A-Z]{2,4}-\d{2,3}$/;

const customerLabel = (code) => (!code || code === "UMUM" ? "Pembeli umum" : `Mitra ${code}`);

/** Harga per baris ditentukan server dengan aturan yang sama: grosir bila qty >= min_wholesale_qty. */
function linePrice(item, qty = item.qty) {
  const wholesale = item.wholesaleQty != null && qty >= item.wholesaleQty;
  return { wholesale, unitPrice: wholesale ? item.wholesalePrice : item.retailPrice };
}

function exportTransactionsCsv(rows) {
  const headers = [
    "No. Nota",
    "Tanggal",
    "Pembeli",
    "Pembayaran",
    "Jumlah (pcs)",
    "Total (Rp)",
    "Ada harga grosir",
    "Barang",
    "Pencatat",
    "Catatan",
  ];
  const escapeCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) =>
      [
        r.transaction_code,
        String(r.transaction_date || "").slice(0, 10),
        r.customer_code,
        r.payment_method,
        r.total_qty ?? 0,
        r.total_amount ?? 0,
        r.has_wholesale ? "Ya" : "Tidak",
        r.items_summary ?? "",
        r.recorded_by,
        r.notes ?? "",
      ]
        .map(escapeCell)
        .join(","),
    ),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `penjualan-amal-mulia-${localDateIso()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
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
        "appear flex flex-col gap-2.5 rounded-lg border p-3 transition-[border-color] duration-150 ease-out",
        over ? "border-danger bg-surface" : "border-line bg-surface",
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
          className={cx("flex shrink-0 items-center rounded-md border", over ? "border-danger" : "border-line")}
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
              "tabular w-10 bg-transparent text-center text-base font-bold sm:text-body-sm",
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
          className="danger-hover -m-1 grid size-9 shrink-0 place-items-center rounded-md text-fg-secondary"
        >
          <Trash2 size={15} aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-small">
        <Badge tone={wholesale ? "brand" : "neutral"}>{wholesale ? "Harga grosir" : "Harga eceran"}</Badge>
        <span className="text-fg-secondary">
          {wholesale
            ? `Beli ${formatNumber(item.wholesaleQty)} ${item.unit} atau lebih`
            : toWholesale != null && item.wholesalePrice < item.retailPrice
              ? `Tambah ${formatNumber(toWholesale)} lagi untuk harga grosir ${formatRupiah(item.wholesalePrice)}`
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
            Sisa {formatNumber(left)} {item.unit} setelah transaksi (stok minimum {item.minStock}).
          </span>
        </p>
      )}
    </li>
  );
}

function AddItem({ catalog, takenIds, loading, onAdd }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState("");
  const searchRef = useRef(null);
  const selectRef = useRef(null);

  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((c) => {
      if (takenIds.includes(c.id)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.sku.toLowerCase().includes(q) ||
        c.size.toLowerCase().includes(q) ||
        c.level.toLowerCase().includes(q)
      );
    });
  }, [catalog, takenIds, query]);

  const byCategory = useMemo(() => {
    const map = new Map();
    for (const c of available) {
      map.set(c.category, [...(map.get(c.category) ?? []), c]);
    }
    return [...map];
  }, [available]);

  if (!open) {
    return (
      <button
        type="button"
        disabled={loading}
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => searchRef.current?.focus());
        }}
        className="row-hover flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-line py-2.5 text-body-sm font-medium text-brand disabled:opacity-50"
      >
        <Plus size={15} aria-hidden />
        {loading ? "Memuat katalog produk…" : "Tambah barang (cari nama / ukuran)"}
      </button>
    );
  }

  return (
    <div className="appear flex flex-col gap-2 rounded-lg border border-line bg-subtle p-3">
      <div className="relative">
        <Search
          size={15}
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-secondary"
        />
        <label htmlFor="cari-barang-nota" className="sr-only">
          Filter nama, SKU, atau ukuran barang
        </label>
        <input
          id="cari-barang-nota"
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPick("");
          }}
          placeholder="Cari nama, SKU, atau ukuran…"
          autoComplete="off"
          className="input w-full ps-9 text-base text-fg sm:text-body-sm"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <label htmlFor="pilih-barang" className="sr-only">
          Pilih barang dan ukuran
        </label>
        <div className="relative min-w-0 flex-1">
          <select
            id="pilih-barang"
            ref={selectRef}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="input w-full appearance-none pe-9 text-base text-fg sm:text-body-sm"
          >
            <option value="">
              {available.length ? `Pilih barang (${available.length} tersedia)…` : "Tidak ada barang yang cocok"}
            </option>
            {byCategory.map(([category, list]) => (
              <optgroup key={category} label={category}>
                {list.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.stock <= 0}>
                    {c.name} · Uk. {c.size} (stok {c.stock}
                    {c.stock <= 0 ? " — habis" : ""})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown
            size={16}
            aria-hidden
            className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-fg-secondary"
          />
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            const chosen = catalog.find((x) => x.id === pick);
            if (!chosen) {
              selectRef.current?.focus();
              return;
            }
            onAdd(chosen);
            setPick("");
            setQuery("");
            setOpen(false);
          }}
        >
          Tambahkan
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setOpen(false);
            setQuery("");
            setPick("");
          }}
        >
          Batal
        </button>
      </div>
    </div>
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
    if (!transactionId) return;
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
      className="modal m-auto w-[min(520px,calc(100%-2rem))] max-w-none rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      <div className="flex max-h-[82dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
            <ReceiptText size={17} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
            <h2 id="detail-nota-title" className="tabular text-title-sm font-semibold text-fg">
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
            className="row-hover grid size-9 shrink-0 place-items-center rounded-md text-fg-secondary"
          >
            <X size={17} aria-hidden />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5 text-start">
          {isLoading ? (
            <p className="flex items-center gap-2 py-6 text-body-sm text-fg-secondary">
              <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] text-brand" />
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
          <footer className="flex items-center justify-between border-t border-line bg-subtle px-5 py-3.5">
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
  const [page, setPage] = useState(1);
  const [loadError, setLoadError] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState("Tunai");
  const [customerType, setCustomerType] = useState("umum");
  const [partnerCode, setPartnerCode] = useState("");
  const [partnerError, setPartnerError] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState([]);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);
  const [bannerKey, setBannerKey] = useState(0);

  const [period, setPeriod] = useState("today");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("Semua");
  const [customerFilter, setCustomerFilter] = useState("Semua");
  const [selectedTrxId, setSelectedTrxId] = useState(null);

  const listRef = useRef(null);
  const hasCustomRange = Boolean(startDate || endDate);

  const buildFilterParams = useCallback(
    (targetPage = 1) => {
      const params = {
        limit: PAGE_SIZE,
        offset: (targetPage - 1) * PAGE_SIZE,
      };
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
    },
    [paymentFilter, customerFilter, period, startDate, endDate],
  );

  const loadProducts = useCallback(async () => {
    const rows = await fetchAllProducts();
    setProducts(rows);
    return rows;
  }, []);

  const loadTransactions = useCallback(
    async (targetPage = page) => {
      const { data } = await api.get("/transactions", { params: buildFilterParams(targetPage) });
      setTransactions(data.data ?? []);
      setMeta(data.meta ?? null);
      return data;
    },
    [buildFilterParams, page],
  );

  const reloadAll = useCallback(async () => {
    setLoadError(false);
    try {
      await Promise.all([loadProducts(), loadTransactions(page)]);
    } catch {
      setLoadError(true);
    }
  }, [loadProducts, loadTransactions, page]);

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
      .get("/transactions", { params: buildFilterParams(page) })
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
  }, [buildFilterParams, page]);

  const catalog = useMemo(() => {
    if (!products) return [];
    return products.map((p) => ({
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
    }));
  }, [products]);

  const pcs = items.reduce((sum, i) => sum + i.qty, 0);
  const subtotal = items.reduce((sum, i) => sum + i.qty * linePrice(i).unitPrice, 0);
  const wholesaleLines = items.filter((i) => linePrice(i).wholesale).length;
  const overCount = items.filter((i) => i.qty > i.stock).length;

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
      // Harga tidak dikirim: server menentukan harga eceran/grosir per baris.
      const { data } = await api.post("/transactions", {
        customerCode: customerType === "mitra" ? code : "UMUM",
        paymentMethod,
        notes: note.trim() || null,
        items: items.map((i) => ({ productId: i.id, quantity: i.qty })),
      });

      const saved = data.data;
      const totalAmt = Number(saved.transaction.total_amount) || 0;
      const alerts = saved.lowStockAlerts ?? [];

      setBannerKey((k) => k + 1);
      setBanner({
        code: saved.transaction.transaction_code,
        totalAmt,
        pcs,
        alerts,
      });

      setItems([]);
      setNote("");
      setPage(1);
      announceStockChange();
      await Promise.all([loadProducts(), loadTransactions(1)]);
    } catch (err) {
      const msg = err.response?.data?.message;
      setFormError(msg ? `${msg}.` : "Penjualan belum tersimpan. Periksa koneksi lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  const totalRows = meta?.total ?? transactions?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const rangeStart = totalRows === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalRows);

  const kpis = useMemo(() => {
    const total = meta?.total ?? 0;
    const revenue = meta?.totalRevenue ?? 0;
    const totalItems = meta?.totalItems ?? 0;
    const partners = meta?.partnerCount ?? 0;
    return [
      { label: "Total nota", value: formatNumber(total) },
      { label: "Total omzet", value: formatRupiah(revenue) },
      { label: "Item terjual", value: `${formatNumber(totalItems)} pcs` },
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
      >
        <button
          type="button"
          className="btn-secondary"
          disabled={!transactions?.length}
          onClick={() => {
            exportTransactionsCsv(transactions);
            toast.success("File CSV halaman penjualan diunduh.");
          }}
        >
          <Download size={16} aria-hidden />
          Ekspor CSV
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
                Stok untuk {formatNumber(banner.pcs)} pcs barang otomatis dikurangi.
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
              className="row-hover -m-1.5 grid size-9 place-items-center rounded-md text-fg-secondary"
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
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          <Card
            as="form"
            noValidate
            onSubmit={save}
            aria-labelledby="nota-baru"
            className="flex flex-col xl:w-[460px] xl:shrink-0"
          >
            <CardHeader id="nota-baru" title="Catat penjualan baru">
              <Badge tone="brand">Kode otomatis</Badge>
            </CardHeader>

            <div className="flex flex-1 flex-col gap-4 p-5">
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
                  <div className="appear flex flex-col gap-1">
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
                      className={cx("input tabular w-full text-base text-fg sm:text-body-sm", partnerError && "!border-danger")}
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

              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-body-sm font-medium text-fg">Barang</h3>
                  {items.length > 0 && (
                    <span className="tabular text-small text-fg-secondary">
                      {items.length} jenis · {formatNumber(pcs)} pcs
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
                    <li className="rounded-md border border-line bg-subtle px-3 py-4 text-center text-body-sm text-fg-secondary">
                      Belum ada barang di nota ini. Klik tombol di bawah untuk menambah barang.
                    </li>
                  )}
                </ul>

                <AddItem
                  catalog={catalog}
                  takenIds={items.map((i) => i.id)}
                  loading={!products}
                  onAdd={(c) => {
                    setItems((list) => [...list, { ...c, qty: 1 }]);
                    if (formError) setFormError("");
                  }}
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
            </div>

            <div className="flex flex-col gap-2.5 border-t border-line bg-surface p-5">
              <p className="flex text-body-sm">
                <span className="tabular flex-1 text-fg-secondary">
                  Subtotal ({formatNumber(pcs)} pcs{wholesaleLines ? `, ${wholesaleLines} baris harga grosir` : ""})
                </span>
                <span className="tabular font-medium text-fg">{formatRupiah(subtotal)}</span>
              </p>
              <p className="flex items-end pb-1">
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
                disabled={!products}
                className="btn-primary w-full py-[11px] aria-busy:opacity-85"
              >
                {saving ? (
                  <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite]" />
                ) : (
                  <Check size={16} aria-hidden />
                )}
                {saving ? "Menyimpan…" : "Simpan & kurangi stok"}
              </button>
            </div>
          </Card>

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <Card as="dl" className="grid grid-cols-2 lg:grid-cols-4" aria-label="Ringkasan penjualan">
              {kpis.map((k, i) => (
                <div
                  key={k.label}
                  className={cx(
                    "flex flex-col gap-1 border-line px-[18px] py-3.5 text-start",
                    i % 2 === 1 && "border-s",
                    i >= 2 && "border-t lg:border-t-0",
                    i === 2 && "lg:border-s",
                  )}
                >
                  <dt className="text-small text-fg-secondary">{k.label}</dt>
                  <dd className="tabular text-title font-bold tracking-[-0.017em] text-fg">
                    {meta ? k.value : "—"}
                  </dd>
                </div>
              ))}
            </Card>

            <Card aria-labelledby="riwayat-jual" className="flex flex-1 flex-col overflow-hidden">
              <CardHeader id="riwayat-jual" title="Riwayat penjualan" className="flex-wrap">
                <Segmented
                  label="Rentang waktu penjualan"
                  options={PERIOD_OPTIONS}
                  value={hasCustomRange ? "" : period}
                  onChange={(val) => {
                    setStartDate("");
                    setEndDate("");
                    setPeriod(val);
                    setPage(1);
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
                    max={endDate || undefined}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setPage(1);
                    }}
                    className={cx(
                      "tabular rounded-md border bg-surface px-2.5 py-1.5 text-base font-medium text-fg sm:text-small",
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
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setPage(1);
                    }}
                    className={cx(
                      "tabular rounded-md border bg-surface px-2.5 py-1.5 text-base font-medium text-fg sm:text-small",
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
                        setPage(1);
                      }}
                      className="row-hover grid size-8 place-items-center rounded-md text-fg-secondary"
                    >
                      <X size={14} aria-hidden />
                    </button>
                  )}
                </div>

                <div className="relative">
                  <label htmlFor="filter-pembeli" className="sr-only">
                    Filter jenis pembeli
                  </label>
                  <select
                    id="filter-pembeli"
                    value={customerFilter}
                    onChange={(e) => {
                      setCustomerFilter(e.target.value);
                      setPage(1);
                    }}
                    className="appearance-none rounded-md border border-line bg-surface py-1.5 pe-7 ps-2.5 text-small font-medium text-fg"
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
                    className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-fg-secondary"
                  />
                </div>

                <div className="relative">
                  <label htmlFor="filter-bayar" className="sr-only">
                    Filter metode pembayaran
                  </label>
                  <select
                    id="filter-bayar"
                    value={paymentFilter}
                    onChange={(e) => {
                      setPaymentFilter(e.target.value);
                      setPage(1);
                    }}
                    className="appearance-none rounded-md border border-line bg-surface py-1.5 pe-7 ps-2.5 text-small font-medium text-fg"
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
                    className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-fg-secondary"
                  />
                </div>
              </CardHeader>

              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-body-sm">
                  <thead className="bg-subtle">
                    <tr>
                      <th scope="col" className={cx(th, "w-[132px]")}>
                        No. nota
                      </th>
                      <th scope="col" className={cx(th, "w-[104px]")}>
                        Tanggal
                      </th>
                      <th scope="col" className={th}>
                        Barang / pembeli
                      </th>
                      <th scope="col" className={cx(th, "w-[88px]")}>
                        Bayar
                      </th>
                      <th scope="col" className={cx(th, "w-[120px] text-end")}>
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {!transactions ? (
                      <tr className="border-t border-line">
                        <td colSpan={5} className="px-5 py-8 text-center text-fg-secondary">
                          Memuat riwayat penjualan…
                        </td>
                      </tr>
                    ) : transactions.length === 0 ? (
                      <tr className="border-t border-line">
                        <td colSpan={5} className="px-5 py-8 text-center text-fg-secondary">
                          Belum ada transaksi pada filter ini. Ubah filter atau catat penjualan baru di formulir.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((t) => {
                        const titleText = t.items_summary || `${formatNumber(t.total_qty ?? 0)} pcs`;
                        const subtitleText = `${customerLabel(t.customer_code)} · ${t.recorded_by}${t.notes ? ` · ${t.notes}` : ""}`;

                        return (
                          <tr key={t.id} className="row-hover border-t border-line">
                            <td className={cx(td, "tabular whitespace-nowrap !py-[11px]")}>
                              <button
                                type="button"
                                onClick={() => setSelectedTrxId(t.id)}
                                className="link-hover font-mono text-small font-semibold text-brand"
                              >
                                {t.transaction_code}
                              </button>
                            </td>
                            <td className={cx(td, "tabular whitespace-nowrap !py-[11px] text-fg-secondary")}>
                              {formatDate(t.transaction_date)}
                            </td>
                            <td className={cx(td, "!py-[11px] text-start")}>
                              <p className="line-clamp-2 font-medium text-fg">{titleText}</p>
                              <p className="text-caption text-fg-secondary">{subtitleText}</p>
                            </td>
                            <td className={cx(td, "whitespace-nowrap !py-[11px] text-fg-secondary")}>
                              {t.payment_method}
                            </td>
                            <td className={cx(td, "tabular whitespace-nowrap !py-[11px] text-end font-semibold text-fg")}>
                              {t.has_wholesale && <span className="me-1.5 text-caption font-semibold text-brand">Grosir</span>}
                              {formatRupiah(Number(t.total_amount) || 0)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {totalRows > 0 && (
                <nav
                  aria-label="Navigasi halaman riwayat penjualan"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-subtle px-5 py-3"
                >
                  <p className="tabular text-small text-fg-secondary">
                    Menampilkan {formatNumber(rangeStart)}–{formatNumber(rangeEnd)} dari {formatNumber(totalRows)} nota
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="btn-secondary min-h-[34px] gap-1 px-2.5 py-1 text-small disabled:opacity-45"
                    >
                      <ChevronLeft size={15} aria-hidden />
                      Sebelumnya
                    </button>
                    <span className="tabular px-2 text-small font-medium text-fg">
                      Hal. {formatNumber(page)} / {formatNumber(totalPages)}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="btn-secondary min-h-[34px] gap-1 px-2.5 py-1 text-small disabled:opacity-45"
                    >
                      Berikutnya
                      <ChevronRight size={15} aria-hidden />
                    </button>
                  </div>
                </nav>
              )}
            </Card>
          </div>
        </div>
      )}

      <TransactionDetailDialog transactionId={selectedTrxId} onClose={() => setSelectedTrxId(null)} />
    </>
  );
}
