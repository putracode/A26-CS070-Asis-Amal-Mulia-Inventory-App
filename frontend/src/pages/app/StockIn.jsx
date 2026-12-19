import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowDownToLine, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, LoaderCircle, RefreshCw, Search, SlidersHorizontal, TriangleAlert, Undo2, X } from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, PageHeader, Segmented } from "../../components/ui";
import StockMeter from "../../components/StockMeter";
import { cx, statusTone, td, th } from "../../lib/ui-helpers";
import useMediaQuery from "../../lib/use-media-query";
import {
  alertLabel,
  announceStockChange,
  displayName,
  fetchAllProducts,
  formatNumber,
  groupProducts,
  isoDate,
  productBase,
  formatUnits,
  sumByUnit,
  unitBreakdown,
} from "../../lib/inventory";

const UNDO_NOTE = "Pembatalan stok masuk";
const ADJUST_DOWN_PREFIX = "[Penyesuaian stok]";
const MAX_NOTES_LENGTH = 500;
const HISTORY_PAGE_SIZE = 5;

const timeFmt = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long" });
const monthFmt = new Intl.DateTimeFormat("id-ID", { month: "long" });

const MOVEMENT_OPTIONS = [
  { value: "IN", label: "Stok masuk", icon: ArrowDownToLine },
  { value: "ADJUSTMENT", label: "Penyesuaian", icon: SlidersHorizontal },
];

const HISTORY_FILTERS = [
  { value: "ALL", label: "Semua" },
  { value: "IN", label: "Masuk" },
  { value: "ADJUSTMENT", label: "Penyesuaian" },
];

const levelBuckets = [
  { label: "SD", color: "bg-brand-strong" },
  { label: "SMP", color: "bg-brand-mid" },
  { label: "SMA", color: "bg-brand-accent" },
  { label: "Pramuka", color: "bg-brand-tint" },
  { label: "Lainnya", color: "bg-line" },
];

function bucketOf(level = "") {
  const parts = level.split("/").map((p) => p.trim());
  return levelBuckets.find((b) => parts.includes(b.label))?.label ?? "Lainnya";
}

function sizeError(raw, isAdjust) {
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n)) return "Isi angka bulat";
  if (isAdjust ? n < 0 : n <= 0) return isAdjust ? "Minimal 0" : "Harus > 0";
  return null;
}

const isUndo = (m) => m.notes === UNDO_NOTE;
const isDownwardAdjust = (m) => m.movement_type === "OUT" && String(m.notes ?? "").startsWith(ADJUST_DOWN_PREFIX);
const isAdjustmentRow = (m) => m.movement_type === "ADJUSTMENT" || isDownwardAdjust(m);
const isStockInRow = (m) => m.movement_type === "IN";
const stripAdjustPrefix = (notes = "") => notes.replace(ADJUST_DOWN_PREFIX, "").trim();

function batchMovements(list) {
  const batches = [];
  for (const m of list) {
    const base = productBase(m.product_name);
    const t = new Date(m.created_at).getTime();
    const kind = isUndo(m) ? "UNDO" : isAdjustmentRow(m) ? "ADJUSTMENT" : "IN";
    const cleanNote = stripAdjustPrefix(m.notes ?? "");
    const signedQty = m.movement_type === "OUT" ? -m.quantity : m.quantity;
    const last = batches.at(-1);
    if (last && last.userId === m.user_id && last.kind === kind && last.base === base && last.notes === cleanNote && Math.abs(last.time - t) < 60_000) {
      last.items.push(m);
      last.signedQty += signedQty;
    } else {
      batches.push({
        id: m.id,
        userId: m.user_id,
        by: m.recorded_by,
        kind,
        base,
        unit: m.unit || "pcs",
        notes: cleanNote,
        level: m.school_level,
        time: t,
        signedQty,
        items: [m],
      });
    }
  }
  return batches;
}

function localDateKey(time) {
  const d = new Date(time);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayLabel(time) {
  const d = new Date(time);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hari ini";
  if (d.toDateString() === yesterday.toDateString()) return "Kemarin";
  const s = dayFmt.format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function fetchStockInData() {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [products, recent, thisMonth] = await Promise.all([fetchAllProducts(), api.get("/stock-movements", { params: { limit: 200 } }), api.get("/stock-movements", { params: { startDate: monthStart.toISOString(), limit: 500 } })]);

  return {
    products,
    history: recent.data.data ?? [],
    month: thisMonth.data.data ?? [],
  };
}

/**
 * Searchable combobox for selecting among 60+ uniform products, with optional
 * low-stock quick filter and keyboard navigation.
 */
function ProductPicker({ groups, selected, disabled, onSelect }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (!containerRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups.filter((g) => !onlyLow || g.status !== "ok").filter((g) => !q || g.name.toLowerCase().includes(q) || g.level.toLowerCase().includes(q) || g.category.toLowerCase().includes(q) || g.skus.some((s) => s.sku.toLowerCase().includes(q) || s.size.toLowerCase() === q));
  }, [groups, query, onlyLow]);

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  function openPicker() {
    if (disabled) return;
    setOpen(true);
    setActiveIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function pick(group) {
    onSelect(group.key);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e) {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length) setActiveIndex((i) => (i + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length) setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter" && open && filtered[safeIndex]) {
      e.preventDefault();
      pick(filtered[safeIndex]);
    }
  }

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-body-sm font-medium text-fg">Produk</span>
        {selected && (
          <span className="tabular text-small text-fg-secondary">
            {selected.level} · {selected.skus.length} ukuran · total {formatNumber(selected.total)} {selected.unit}
          </span>
        )}
      </div>

      <button type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} onClick={() => (open ? setOpen(false) : openPicker())} className="input flex min-h-[42px] w-full items-center justify-between gap-2 text-left text-fg disabled:opacity-60">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Search size={15} aria-hidden className="shrink-0 text-fg-secondary" />
          <span className="truncate font-medium">{selected ? `${selected.name} (${selected.level})` : "Memuat produk…"}</span>
          {selected && selected.status !== "ok" && (
            <Badge tone={statusTone[selected.status]} className="shrink-0">
              {alertLabel[selected.status]}
            </Badge>
          )}
        </span>
        <ChevronDown size={16} aria-hidden className={cx("shrink-0 text-fg-secondary motion-safe:transition-transform motion-safe:duration-150", open && "rotate-180")} />
      </button>

      {open && (
        <div onKeyDown={onKeyDown} className="absolute left-0 right-0 top-full z-30 mt-1.5 flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-panel">
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-subtle px-3 py-2.5">
            <div className="flex min-w-[10rem] flex-1 items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5">
              <Search size={15} aria-hidden className="shrink-0 text-fg-secondary" />
              <label htmlFor={`${listId}-search`} className="sr-only">
                Cari nama, SKU, atau jenjang produk
              </label>
              <input
                id={`${listId}-search`}
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Ketik nama, jenjang, atau SKU…"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-body-sm text-fg outline-none placeholder:text-fg-placeholder"
              />
            </div>
            <button
              type="button"
              aria-pressed={onlyLow}
              onClick={() => {
                setOnlyLow((v) => !v);
                setActiveIndex(0);
              }}
              className={cx("min-h-[34px] rounded-md border px-2.5 py-1 text-small font-medium", onlyLow ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-fg-secondary hover:text-fg")}
            >
              Stok menipis saja
            </button>
          </div>

          <ul id={listId} role="listbox" aria-label="Daftar produk" className="max-h-[280px] overflow-y-auto overscroll-contain py-1">
            {filtered.length === 0 ? (
              <li className="px-4 py-6 text-center text-body-sm text-fg-secondary">Tidak ada produk yang cocok.</li>
            ) : (
              filtered.map((g, idx) => {
                const isSelected = g.key === selected?.key;
                const isActive = idx === safeIndex;
                return (
                  <li key={g.key} role="option" aria-selected={isSelected}>
                    <button type="button" onMouseEnter={() => setActiveIndex(idx)} onClick={() => pick(g)} className={cx("flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-body-sm", isActive ? "bg-subtle" : "bg-surface", isSelected && "font-semibold text-brand")}>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-fg">{g.name}</span>
                        <span className="tabular text-caption text-fg-secondary">
                          {g.level} · {g.skus.length} ukuran · stok {formatNumber(g.total)} {g.unit}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {g.status !== "ok" && <Badge tone={statusTone[g.status]}>{alertLabel[g.status]}</Badge>}
                        {isSelected && <Check size={15} aria-hidden className="text-brand" />}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function StockIn() {
  const [params, setParams] = useSearchParams();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [rows, setRows] = useState(null);
  const [history, setHistory] = useState(null);
  const [month, setMonth] = useState(null);
  const [loadError, setLoadError] = useState(false);

  const [productParam, setProductParam] = useState(params.get("produk") ?? "");
  const [movementType, setMovementType] = useState("IN");
  const [qty, setQty] = useState({});
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [banner, setBanner] = useState(null);
  const [bannerKey, setBannerKey] = useState(0);

  const [historyFilter, setHistoryFilter] = useState("ALL");
  const [historyDate, setHistoryDate] = useState(() => isoDate(0));
  const [historyPage, setHistoryPage] = useState(1);

  const formRef = useRef(null);
  const isAdjust = movementType === "ADJUSTMENT";

  const reloadAll = useCallback(async () => {
    setLoadError(false);
    try {
      const data = await fetchStockInData();
      setRows(data.products);
      setHistory(data.history);
      setMonth(data.month);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetchStockInData()
      .then((data) => {
        if (!alive) return;
        setRows(data.products);
        setHistory(data.history);
        setMonth(data.month);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => (rows ? groupProducts(rows) : []), [rows]);

  const product = useMemo(() => {
    if (!groups.length) return null;
    if (!productParam) return groups[0];
    return groups.find((g) => g.key === productParam || g.skus.some((s) => s.sku === productParam || s.id === productParam)) ?? groups[0];
  }, [groups, productParam]);

  function chooseProduct(key) {
    setProductParam(key);
    setQty({});
    setFormError("");
    const next = new URLSearchParams(params);
    next.set("produk", key);
    setParams(next, { replace: true });
  }

  function changeMode(nextType) {
    setMovementType(nextType);
    setQty({});
    setFormError("");
  }

  const skus = product?.skus ?? [];
  const errors = Object.fromEntries(skus.map((s) => [s.id, sizeError(qty[s.id] ?? "", isAdjust)]));
  const errorCount = Object.values(errors).filter(Boolean).length;

  function setSizeQty(id, value) {
    setQty((q) => ({ ...q, [id]: value }));
    if (formError) setFormError("");
  }

  const sizeRows = skus.map((s) => {
    const raw = qty[s.id] ?? "";
    const err = errors[s.id];
    const valid = raw !== "" && !err;
    const num = valid ? Number(raw) : 0;
    const delta = valid ? (isAdjust ? num - s.stock : num) : 0;
    return { ...s, raw, err, valid, num, delta };
  });

  function afterInfo(s) {
    if (s.err) return null;
    if (isAdjust) {
      if (s.delta !== 0) {
        return {
          tone: s.delta > 0 ? "brand" : "danger",
          main: `${s.delta > 0 ? "+" : "−"}${formatNumber(Math.abs(s.delta))} ${product.unit}`,
          sub: `menjadi ${formatNumber(s.num)} ${product.unit}`,
        };
      }
      return { tone: "muted", main: s.valid ? "Sama" : "—", sub: null };
    }
    if (s.delta > 0) {
      return {
        tone: "brand",
        main: `${formatNumber(s.stock + s.delta)} ${product.unit}`,
        sub: `+${formatNumber(s.delta)} dari ${formatNumber(s.stock)}`,
      };
    }
    return { tone: "muted", main: "—", sub: null };
  }

  // In "IN" mode, delta = +entered. In "ADJUSTMENT" mode, entered is target physical stock, so delta = entered - current.
  const pendingChanges = skus
    .map((s) => {
      const raw = qty[s.id] ?? "";
      if (raw === "" || errors[s.id]) return null;
      const num = Number(raw);
      const delta = isAdjust ? num - s.stock : num;
      if (delta === 0) return null;
      return { sku: s, delta, target: isAdjust ? num : s.stock + num };
    })
    .filter(Boolean);

  const netTotal = pendingChanges.reduce((sum, item) => sum + item.delta, 0);
  const restockSkus = skus.filter((s) => s.restock > 0);

  function fillRecommendedRestock() {
    if (!restockSkus.length) return;
    const nextQty = {};
    for (const s of restockSkus) {
      nextQty[s.id] = String(s.restock);
    }
    setQty(nextQty);
    setFormError("");
  }

  async function refreshQuietly() {
    try {
      const data = await fetchStockInData();
      setRows(data.products);
      setHistory(data.history);
      setMonth(data.month);
    } catch {
      toast.error("Data stok belum diperbarui di layar. Muat ulang halaman untuk melihat angka terbaru.", {
        id: "segarkan",
      });
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (saving || !product) return;

    if (errorCount > 0) {
      setFormError(`Perbaiki ${errorCount} ukuran yang tidak valid sebelum menyimpan.`);
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    if (pendingChanges.length === 0) {
      setFormError(isAdjust ? "Isi stok fisik baru yang berbeda dari stok sistem pada minimal satu ukuran." : "Isi jumlah untuk minimal satu ukuran sebelum menyimpan.");
      formRef.current?.querySelector('[id^="qty-"]')?.focus();
      return;
    }

    setFormError("");
    setSaving(true);
    const trimmedNotes = note.trim();
    const done = [];
    const failed = [];

    for (const { sku: s, delta } of pendingChanges) {
      const reqType = delta > 0 ? (isAdjust ? "ADJUSTMENT" : "IN") : "OUT";
      const reqNotes = delta < 0 ? (trimmedNotes ? `${ADJUST_DOWN_PREFIX} ${trimmedNotes}` : ADJUST_DOWN_PREFIX) : trimmedNotes || null;
      try {
        const { data } = await api.post("/stock-movements", {
          productId: s.id,
          movementType: reqType,
          quantity: Math.abs(delta),
          notes: reqNotes,
        });
        const mv = data.data.movement;
        const updated = data.data.product;
        done.push({
          size: s.size,
          productId: s.id,
          delta,
          before: mv.stock_before,
          after: updated.current_stock,
        });
      } catch (err) {
        failed.push({ size: s.size, message: err.response?.data?.message });
      }
    }

    const name = product.name;
    const netDone = done.reduce((n, d) => n + d.delta, 0);
    const actionTitle = isAdjust ? "Penyesuaian stok disimpan" : "Stok ditambahkan";

    setBannerKey((k) => k + 1);
    if (failed.length === 0) {
      setBanner({
        tone: "ok",
        title: actionTitle,
        desc: `${netDone >= 0 ? "+" : "−"}${formatNumber(Math.abs(netDone))} ${product.unit} ${name}. Perubahan: ${done.map((d) => `Uk. ${d.size} (${d.before} → ${d.after} ${product.unit})`).join(", ")}.`,
        undo: done.map(({ productId, delta }) => ({ productId, delta })),
      });
      setQty({});
      setNote("");
      setHistoryPage(1);
    } else {
      const firstReason = failed.find((f) => f.message)?.message;
      setBanner({
        tone: "warning",
        title: done.length ? "Sebagian stok tersimpan" : "Stok belum tersimpan",
        desc: `${done.length ? `Tersimpan: ${done.map((d) => `Uk. ${d.size} (${d.before} → ${d.after})`).join(", ")}. ` : ""}Belum tersimpan: ukuran ${failed
          .map((f) => f.size)
          .join(", ")}.${firstReason ? ` ${firstReason}.` : " Periksa koneksi lalu simpan lagi; angka yang belum tersimpan tetap ada di form."}`,
        undo: done.length ? done.map(({ productId, delta }) => ({ productId, delta })) : undefined,
      });
      setQty((q) => Object.fromEntries(Object.entries(q).filter(([id]) => !done.some((d) => d.productId === id))));
    }

    setSaving(false);
    if (done.length) {
      announceStockChange();
      await refreshQuietly();
    }
  }

  async function undo() {
    if (!banner?.undo || undoing) return;
    setUndoing(true);
    const left = [];
    for (const u of banner.undo) {
      try {
        await api.post("/stock-movements", {
          productId: u.productId,
          movementType: u.delta > 0 ? "OUT" : "ADJUSTMENT",
          quantity: Math.abs(u.delta),
          notes: UNDO_NOTE,
        });
      } catch (err) {
        left.push(err.response?.data?.message);
      }
    }
    setUndoing(false);
    if (left.length === 0) {
      setBanner(null);
      toast.success("Pencatatan terakhir dibatalkan.");
    } else {
      toast.error(left[0] ? `${left[0]}.` : "Pembatalan belum selesai. Periksa koneksi lalu coba lagi.", {
        id: "batal-gagal",
      });
      setBanner((b) => (b ? { ...b, undo: undefined } : b));
    }
    announceStockChange();
    await refreshQuietly();
  }

  const monthSummary = useMemo(() => {
    if (!month) return null;
    const additions = month.filter((m) => (isStockInRow(m) || m.movement_type === "ADJUSTMENT") && !isUndo(m));
    const undone = month.filter((m) => m.movement_type === "OUT" && isUndo(m));
    const byLevel = Object.fromEntries(levelBuckets.map((b) => [b.label, 0]));
    for (const m of additions) byLevel[bucketOf(m.school_level)] += m.quantity;
    for (const m of undone) byLevel[bucketOf(m.school_level)] = Math.max(0, byLevel[bucketOf(m.school_level)] - m.quantity);
    const added = sumByUnit(additions, (m) => m.quantity);
    const removed = sumByUnit(undone, (m) => m.quantity);
    const byUnit = Object.fromEntries(Object.entries(added).map(([u, n]) => [u, Math.max(0, n - (removed[u] || 0))]));
    return {
      qty: Math.max(0, additions.reduce((n, m) => n + m.quantity, 0) - undone.reduce((n, m) => n + m.quantity, 0)),
      split: unitBreakdown(byUnit),
      batches: Math.max(0, batchMovements(additions).length - batchMovements(undone).length),
      byLevel,
    };
  }, [month]);

  const allBatches = useMemo(() => {
    if (!history) return [];
    const relevant = history.filter((m) => isStockInRow(m) || isAdjustmentRow(m) || isUndo(m));
    return batchMovements(relevant);
  }, [history]);

  const filteredBatches = useMemo(() => {
    return allBatches
      .filter((b) => historyFilter === "ALL" || b.kind === historyFilter)
      .filter((b) => !historyDate || localDateKey(b.time) === historyDate);
  }, [allBatches, historyFilter, historyDate]);

  const historyPages = Math.max(1, Math.ceil(filteredBatches.length / HISTORY_PAGE_SIZE));
  const safeHistoryPage = Math.min(historyPage, historyPages);
  const pagedBatches = filteredBatches.slice((safeHistoryPage - 1) * HISTORY_PAGE_SIZE, safeHistoryPage * HISTORY_PAGE_SIZE);

  const historyGroups = useMemo(() => {
    const out = [];
    for (const b of pagedBatches) {
      const label = dayLabel(b.time);
      if (out.at(-1)?.label !== label) out.push({ label, entries: [] });
      out.at(-1).entries.push(b);
    }
    return out;
  }, [pagedBatches]);

  const monthName = monthFmt.format(new Date());

  return (
    <>
      <PageHeader
        pretitle="Inventaris · Pencatatan"
        title="Stok Masuk"
        description="Catat barang masuk atau penyesuaian stok per ukuran; stok sistem langsung diperbarui."
      />

      <div role="status" aria-live="polite">
        {banner && (
          <div key={bannerKey} className={cx("appear flex flex-wrap items-center gap-3 rounded-md border px-4 py-3", banner.tone === "ok" ? "border-brand-accent bg-brand-soft" : "border-warning bg-warning-bg")}>
            {banner.tone === "ok" ? <CircleCheck size={18} aria-hidden className="shrink-0 text-brand" /> : <TriangleAlert size={18} aria-hidden className="shrink-0 text-warning" />}
            <div className="flex min-w-[12rem] flex-1 flex-col gap-0.5 text-start">
              <p className={cx("text-body-sm font-semibold", banner.tone === "ok" ? "text-brand" : "text-warning")}>{banner.title}</p>
              <p className="text-pretty text-body-sm leading-[1.45] text-fg">{banner.desc}</p>
            </div>
            {banner.undo && (
              <button type="button" aria-busy={undoing} disabled={undoing} className="link-hover inline-flex min-h-[40px] items-center gap-1.5 rounded-sm px-2.5 text-body-sm font-semibold text-brand disabled:opacity-60" onClick={undo}>
                {undoing ? <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" /> : <Undo2 size={15} aria-hidden />}
                {undoing ? "Membatalkan…" : "Batalkan"}
              </button>
            )}
            <button type="button" aria-label="Tutup pemberitahuan" onClick={() => setBanner(null)} className="row-hover grid size-10 place-items-center rounded-md text-fg-secondary">
              <X size={16} aria-hidden />
            </button>
          </div>
        )}
      </div>

      {loadError ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <TriangleAlert size={22} aria-hidden className="text-warning" />
          <p className="max-w-[46ch] text-pretty text-body leading-[1.5] text-fg">Data produk dan stok belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.</p>
          <button type="button" className="btn-secondary" onClick={reloadAll}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      ) : (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          <Card as="form" ref={formRef} noValidate onSubmit={submit} aria-labelledby="form-stok-masuk" className="flex min-w-0 flex-1 flex-col">
            <CardHeader id="form-stok-masuk" title={isAdjust ? "Penyesuaian stok (opname)" : "Catat stok masuk"}>
              <Segmented label="Jenis pencatatan stok" options={MOVEMENT_OPTIONS} value={movementType} onChange={changeMode} size="sm" />
            </CardHeader>

            <div className="flex min-w-0 flex-1 flex-col gap-5 p-5">
              <ProductPicker groups={groups} selected={product} disabled={!rows} onSelect={chooseProduct} />

              <fieldset className="flex min-w-0 flex-col gap-2.5" aria-describedby={formError ? "qty-summary-error" : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5 text-start">
                    <legend className="text-body-sm font-medium text-fg">{isAdjust ? "Stok fisik per ukuran" : "Jumlah masuk per ukuran"}</legend>
                    <p className="text-small text-fg-secondary">{isAdjust ? "Isi angka stok fisik hasil cek gudang (boleh lebih kecil, lebih besar, atau 0). Selisih dihitung otomatis." : "Isi hanya ukuran yang bertambah; biarkan kosong jika tidak masuk."}</p>
                  </div>
                  {!isAdjust && restockSkus.length > 0 && (
                    <button type="button" onClick={fillRecommendedRestock} disabled={saving} className="btn-secondary min-h-[36px] gap-1.5 px-3 py-1.5 text-small">
                      <ArrowDownToLine size={14} aria-hidden className="text-brand" />
                      Isi semua saran ({restockSkus.length})
                    </button>
                  )}
                </div>

                {!rows ? (
                  <p className="rounded-md border border-line bg-subtle px-4 py-8 text-center text-body-sm text-fg-secondary">Memuat daftar ukuran…</p>
                ) : sizeRows.length === 0 ? (
                  <p className="rounded-md border border-line bg-subtle px-4 py-8 text-center text-body-sm text-fg-secondary">Produk ini belum memiliki ukuran.</p>
                ) : isDesktop ? (
                  <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full border-collapse text-body-sm">
                      <thead className="bg-subtle">
                        <tr>
                          <th scope="col" className={cx(th, "pl-4")}>
                            Ukuran &amp; status
                          </th>
                          <th scope="col" className={th}>
                            Stok sistem
                          </th>
                          <th scope="col" className={cx(th, "w-[124px] text-right")}>
                            {isAdjust ? "Stok fisik baru" : "Jumlah masuk"}
                          </th>
                          <th scope="col" className={cx(th, "pr-4 text-right")}>
                            {isAdjust ? "Selisih" : "Sesudah"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sizeRows.map((s) => {
                          const info = afterInfo(s);
                          return (
                            <tr key={s.id} className={cx("border-t border-line transition-colors duration-150 ease-out", s.err ? "bg-danger-bg-subtle" : s.delta > 0 ? "bg-brand-soft/60" : s.delta < 0 ? "bg-warning-bg/50" : "bg-surface")}>
                              <td className={cx(td, "pl-4 align-top")}>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <label htmlFor={`qty-${s.id}`} className="font-semibold text-fg">
                                    Uk. {s.size}
                                  </label>
                                  <Badge tone={statusTone[s.status]}>{alertLabel[s.status]}</Badge>
                                </div>
                                <span className="mt-0.5 block font-mono text-caption text-fg-secondary">{s.sku}</span>
                              </td>
                              <td className={cx(td, "align-top")}>
                                <StockMeter current={s.stock} min={s.min} status={s.status} unit={product.unit} className="w-[122px]" />
                                {!isAdjust && s.restock > 0 && (
                                  <button type="button" onClick={() => setSizeQty(s.id, String(s.restock))} className="mt-1 whitespace-nowrap text-caption font-semibold text-brand hover:underline">
                                    Saran +{formatNumber(s.restock)}
                                  </button>
                                )}
                              </td>
                              <td className={cx(td, "whitespace-nowrap text-right align-top")}>
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <input
                                    id={`qty-${s.id}`}
                                    name={`qty-${s.sku}`}
                                    type="number"
                                    inputMode="numeric"
                                    min={isAdjust ? "0" : "1"}
                                    step="1"
                                    placeholder={isAdjust ? String(s.stock) : "0"}
                                    value={s.raw}
                                    onChange={(e) => setSizeQty(s.id, e.target.value)}
                                    aria-invalid={s.err ? "true" : undefined}
                                    aria-describedby={`hasil-${s.id}`}
                                    className={cx(
                                      "input-number tabular min-h-[38px] w-[72px] rounded-md border bg-surface px-2 py-1.5 text-right text-body font-semibold placeholder:text-fg-placeholder",
                                      s.err ? "border-danger text-danger" : s.delta > 0 ? "border-brand text-fg" : s.delta < 0 ? "border-warning text-fg" : "border-line text-fg",
                                    )}
                                  />
                                  <span className="w-6 text-left text-small font-medium text-fg-secondary">{product.unit}</span>
                                </div>
                              </td>
                              <td id={`hasil-${s.id}`} className={cx(td, "tabular whitespace-nowrap pr-4 text-right align-top")}>
                                {s.err ? (
                                  <span className="inline-flex items-center justify-end gap-1 text-small font-medium text-danger">
                                    <TriangleAlert size={13} aria-hidden className="shrink-0" />
                                    {s.err}
                                  </span>
                                ) : (
                                  <>
                                    <span className={cx("font-semibold", info.tone === "brand" ? "text-brand" : info.tone === "danger" ? "text-danger" : "text-fg-secondary")}>
                                      {info.main}
                                    </span>
                                    {info.sub && <span className="block text-caption font-medium text-fg-secondary">{info.sub}</span>}
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <ul className="flex min-w-0 flex-col gap-2.5" aria-label="Stok per ukuran">
                    {sizeRows.map((s) => {
                      const info = afterInfo(s);
                      return (
                        <li key={s.id} className={cx("min-w-0 rounded-xl border p-3.5 transition-colors duration-150 ease-out", s.err ? "border-danger/40 bg-danger-bg-subtle" : s.delta > 0 ? "border-brand/30 bg-brand-soft/50" : s.delta < 0 ? "border-warning/30 bg-warning-bg/50" : "border-line bg-surface")}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-body font-semibold text-fg">Uk. {s.size}</p>
                              <p className="font-mono text-caption text-fg-secondary">{s.sku}</p>
                            </div>
                            <Badge tone={statusTone[s.status]}>{alertLabel[s.status]}</Badge>
                          </div>
                          <div className="mt-3 rounded-lg border border-line bg-surface p-3">
                            <StockMeter current={s.stock} min={s.min} status={s.status} unit={product.unit} />
                            {!isAdjust && s.restock > 0 && (
                              <button type="button" onClick={() => setSizeQty(s.id, String(s.restock))} className="mt-2 text-small font-semibold text-brand hover:underline">
                                Isi saran +{formatNumber(s.restock)} {product.unit}
                              </button>
                            )}
                          </div>
                          <div className="mt-3 flex items-end justify-between gap-3">
                            <label htmlFor={`qty-${s.id}`} className="text-small font-medium text-fg">
                              {isAdjust ? "Stok fisik baru" : "Jumlah masuk"}
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                id={`qty-${s.id}`}
                                name={`qty-${s.sku}`}
                                type="number"
                                inputMode="numeric"
                                min={isAdjust ? "0" : "1"}
                                step="1"
                                placeholder={isAdjust ? String(s.stock) : "0"}
                                value={s.raw}
                                onChange={(e) => setSizeQty(s.id, e.target.value)}
                                aria-invalid={s.err ? "true" : undefined}
                                aria-describedby={`hasil-${s.id}`}
                                className={cx(
                                  "input-number tabular min-h-[42px] w-24 rounded-md border bg-surface px-2.5 py-1.5 text-right text-body font-semibold placeholder:text-fg-placeholder",
                                  s.err ? "border-danger text-danger" : s.delta > 0 ? "border-brand text-fg" : s.delta < 0 ? "border-warning text-fg" : "border-line text-fg",
                                )}
                              />
                              <span className="w-6 text-left text-small font-medium text-fg-secondary">{product.unit}</span>
                            </div>
                          </div>
                          <p id={`hasil-${s.id}`} className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-small">
                            {s.err ? (
                              <>
                                <TriangleAlert size={14} aria-hidden className="shrink-0 text-danger" />
                                <span className="font-medium text-danger">{s.err}</span>
                              </>
                            ) : (
                              <>
                                <span className="text-fg-secondary">{isAdjust ? "Selisih:" : "Sesudah:"}</span>
                                <span className={cx("tabular font-semibold", info.tone === "brand" ? "text-brand" : info.tone === "danger" ? "text-danger" : "text-fg-secondary")}>
                                  {info.main}
                                </span>
                                {info.sub && <span className="tabular text-caption text-fg-secondary">· {info.sub}</span>}
                              </>
                            )}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {formError && (
                  <p id="qty-summary-error" className="flex items-center gap-1.5 text-small font-medium text-danger">
                    <TriangleAlert size={14} aria-hidden className="shrink-0" />
                    <span>{formError}</span>
                  </p>
                )}
              </fieldset>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="catatan" className="text-body-sm font-medium text-fg">
                    Catatan {isAdjust ? "(disarankan isi alasan selisih)" : "(opsional)"}
                  </label>
                  <span className="tabular text-caption text-fg-secondary">
                    {note.length}/{MAX_NOTES_LENGTH}
                  </span>
                </div>
                <textarea
                  id="catatan"
                  name="notes"
                  rows={2}
                  maxLength={MAX_NOTES_LENGTH}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={isAdjust ? "Mis. Hasil opname rak gudang: 2 pcs rusak / terselip" : "Mis. Kiriman konveksi gelombang 1 tahun ajaran baru"}
                  className="input min-h-[68px] w-full resize-y leading-[1.5] text-fg placeholder:text-fg-placeholder"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-line bg-subtle px-5 py-3.5">
              <div className="flex min-w-[12rem] flex-1 flex-col gap-0.5 text-start">
                <p className="tabular text-body font-semibold text-fg">
                  {isAdjust ? "Selisih bersih" : "Total masuk"}:{" "}
                  <span className={cx(netTotal < 0 && "text-danger")}>
                    {isAdjust && netTotal > 0 ? "+" : netTotal < 0 ? "−" : ""}
                    {formatNumber(Math.abs(netTotal))} {product?.unit ?? "pcs"}
                  </span>
                  {pendingChanges.length > 0 && <span className="ms-1.5 text-small font-normal text-fg-secondary">({pendingChanges.length} ukuran)</span>}
                </p>
                {errorCount > 0 && <p className="text-small font-medium text-danger">{errorCount} ukuran perlu diperbaiki sebelum disimpan.</p>}
              </div>
              <button
                type="button"
                className="btn-secondary min-h-[40px] disabled:opacity-45"
                disabled={saving || (pendingChanges.length === 0 && !note && Object.values(qty).every((v) => !v))}
                onClick={() => {
                  setQty({});
                  setNote("");
                  setFormError("");
                }}
              >
                Kosongkan
              </button>
              <button type="submit" aria-busy={saving} disabled={!rows} className="btn-primary min-h-[40px] px-4 aria-busy:opacity-85">
                {saving ? <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" /> : <Check size={16} aria-hidden />}
                {saving ? "Menyimpan…" : isAdjust ? "Simpan penyesuaian" : "Simpan stok masuk"}
              </button>
            </div>
          </Card>

          <div className="flex flex-col gap-4 xl:w-[400px] xl:shrink-0">
            <Card className="flex flex-col gap-3 p-5" aria-labelledby="ringkasan-bulan">
              <h2 id="ringkasan-bulan" className="eyebrow">
                Stok masuk {monthName}
              </h2>
              {!monthSummary ? (
                <p className="text-body-sm text-fg-secondary">Memuat ringkasan…</p>
              ) : (
                <>
                  <p className="flex flex-wrap items-baseline gap-2.5">
                    <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">{formatUnits(monthSummary.qty)}</span>
                    <span className="text-body-sm text-fg-secondary">{monthSummary.batches
                        ? [monthSummary.split, `dari ${monthSummary.batches} pencatatan`].filter(Boolean).join(" · ")
                        : "belum ada pencatatan bulan ini"}</span>
                  </p>
                  {monthSummary.qty > 0 && (
                    <>
                      <div className="flex h-2 gap-0.5" aria-hidden>
                        {levelBuckets
                          .filter((b) => monthSummary.byLevel[b.label] > 0)
                          .map((b) => (
                            <span key={b.label} className={cx("rounded-xs", b.color)} style={{ flexGrow: monthSummary.byLevel[b.label] }} />
                          ))}
                      </div>
                      <ul className="flex flex-wrap gap-x-3.5 gap-y-1">
                        {levelBuckets
                          .filter((b) => monthSummary.byLevel[b.label] > 0)
                          .map((b) => (
                            <li key={b.label} className="tabular inline-flex items-center gap-1.5 text-small text-fg-secondary">
                              <span aria-hidden className={cx("size-2 rounded-xs", b.color)} />
                              {b.label} {formatNumber(monthSummary.byLevel[b.label])}
                            </li>
                          ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </Card>

            <Card aria-labelledby="riwayat-masuk" className="flex flex-col overflow-hidden">
              <CardHeader id="riwayat-masuk" title="Riwayat pencatatan">
                <Segmented
                  label="Filter riwayat"
                  size="sm"
                  options={HISTORY_FILTERS}
                  value={historyFilter}
                  onChange={(v) => {
                    setHistoryFilter(v);
                    setHistoryPage(1);
                  }}
                />
              </CardHeader>

              <div className="flex flex-wrap items-center gap-2 border-b border-line bg-subtle px-5 py-2.5">
                <label htmlFor="riwayat-tanggal" className="text-small font-medium text-fg-secondary">
                  Tanggal
                </label>
                <input
                  id="riwayat-tanggal"
                  type="date"
                  value={historyDate}
                  max={isoDate(0)}
                  onChange={(e) => {
                    setHistoryDate(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="tabular min-h-[34px] flex-1 rounded-md border border-line bg-surface px-2.5 py-1 text-small font-medium text-fg"
                />
                {historyDate ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDate("");
                      setHistoryPage(1);
                    }}
                    className="min-h-[34px] rounded-md border border-line bg-surface px-2.5 py-1 text-small font-medium text-fg-secondary hover:text-fg"
                  >
                    Semua tanggal
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDate(isoDate(0));
                      setHistoryPage(1);
                    }}
                    className="min-h-[34px] rounded-md border border-line bg-surface px-2.5 py-1 text-small font-medium text-brand hover:bg-brand-soft"
                  >
                    Hari ini
                  </button>
                )}
              </div>

              {!history ? (
                <p className="px-5 py-6 text-body-sm text-fg-secondary">Memuat riwayat…</p>
              ) : historyGroups.length === 0 ? (
                <div className="flex flex-col items-start gap-2 px-5 py-8 text-start">
                  <p className="text-body-sm font-semibold text-fg">
                    {historyDate === isoDate(0)
                      ? "Belum ada pencatatan hari ini"
                      : historyDate
                        ? `Tidak ada pencatatan pada ${dayLabel(`${historyDate}T00:00:00`)}`
                        : historyFilter === "ALL"
                          ? "Belum ada pencatatan stok"
                          : "Tidak ada riwayat untuk filter ini"}
                  </p>
                  <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
                    {historyDate
                      ? "Catat stok masuk di formulir sebelah kiri, atau lihat riwayat dari semua tanggal."
                      : historyFilter === "ALL"
                        ? "Pilih produk di formulir lalu isi jumlah ukuran untuk mencatat stok masuk pertama."
                        : "Ubah filter ke Semua untuk melihat seluruh riwayat."}
                  </p>
                  {historyDate && allBatches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryDate("");
                        setHistoryPage(1);
                      }}
                      className="btn-secondary mt-1 min-h-[36px] py-1.5 text-small"
                    >
                      Lihat semua tanggal ({allBatches.length})
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="pb-1">
                    {historyGroups.map((g) => (
                      <section key={g.label} aria-label={g.label}>
                        <h3 className="eyebrow bg-subtle/70 px-5 py-2">{g.label}</h3>
                        <ul className="divide-y divide-line">
                          {g.entries.map((b) => {
                            const undoEntry = b.kind === "UNDO";
                            const adjustEntry = b.kind === "ADJUSTMENT";
                            const orderedItems = [...b.items].reverse();
                            const negative = b.signedQty < 0;
                            return (
                              <li key={b.id} className="flex items-start justify-between gap-3 px-5 py-3">
                                <div className="flex min-w-0 flex-1 flex-col gap-1 text-start">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="break-words text-body-sm font-semibold leading-[1.35] text-fg">{displayName(b.base)}</span>
                                    {undoEntry && <Badge tone="danger">Dibatalkan</Badge>}
                                    {adjustEntry && <Badge tone="warning">Penyesuaian</Badge>}
                                  </div>
                                  <p className="tabular text-small leading-[1.4] text-fg-secondary">{orderedItems.map((m) => `Uk. ${m.size}: ${m.stock_before} → ${m.stock_after}`).join(" · ")}</p>
                                  <p className="tabular text-caption text-fg-secondary">
                                    {b.by} · {timeFmt.format(b.time)}
                                    {b.notes && !undoEntry ? ` · ${b.notes}` : ""}
                                  </p>
                                </div>
                                <span className={cx("tabular shrink-0 whitespace-nowrap pt-0.5 text-body font-bold", negative ? "text-danger" : "text-brand")}>
                                  {negative ? "−" : "+"}
                                  {formatNumber(Math.abs(b.signedQty))}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                  </div>

                  {historyPages > 1 && (
                    <div className="flex items-center justify-between gap-2 border-t border-line bg-subtle px-5 py-2.5 text-small text-fg-secondary">
                      <span className="tabular">
                        Hal. <strong className="text-fg">{safeHistoryPage}</strong> / {historyPages} · {filteredBatches.length} catatan
                      </span>
                      <div className="flex items-center gap-1">
                        <button type="button" aria-label="Halaman riwayat sebelumnya" disabled={safeHistoryPage <= 1} onClick={() => setHistoryPage((p) => Math.max(1, p - 1))} className="grid size-8 place-items-center rounded-md border border-line bg-surface text-fg disabled:text-fg-disabled">
                          <ChevronLeft size={15} aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label="Halaman riwayat berikutnya"
                          disabled={safeHistoryPage >= historyPages}
                          onClick={() => setHistoryPage((p) => Math.min(historyPages, p + 1))}
                          className="grid size-8 place-items-center rounded-md border border-line bg-surface text-fg disabled:text-fg-disabled"
                        >
                          <ChevronRight size={15} aria-hidden />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
