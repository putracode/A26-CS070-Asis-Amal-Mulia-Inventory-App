import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  CircleCheck,
  LoaderCircle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, PageHeader, Segmented } from "../../components/ui";
import { cx } from "../../lib/ui-helpers";
import {
  alertLabel,
  announceStockChange,
  displayName,
  fetchAllProducts,
  formatNumber,
  groupProducts,
  productBase,
} from "../../lib/inventory";

// The backend has no DELETE for stock_movements, so undo records an OUT with this note.
const UNDO_NOTE = "Pembatalan stok masuk";
const MAX_NOTES_LENGTH = 500;

const timeFmt = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long" });
const monthFmt = new Intl.DateTimeFormat("id-ID", { month: "long" });

const MOVEMENT_OPTIONS = [
  { value: "IN", label: "Stok masuk", icon: ArrowDownToLine },
  { value: "ADJUSTMENT", label: "Penyesuaian", icon: SlidersHorizontal },
];

const levelBuckets = [
  { label: "SD", color: "bg-brand-strong" },
  { label: "SMP", color: "bg-brand-mid" },
  { label: "SMA", color: "bg-brand-accent" },
  { label: "Pramuka", color: "bg-brand-tint" },
  { label: "Lainnya", color: "bg-fg-placeholder" },
];

function bucketOf(level = "") {
  const parts = level.split("/").map((p) => p.trim());
  return levelBuckets.find((b) => parts.includes(b.label))?.label ?? "Lainnya";
}

function sizeError(raw) {
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n)) return "Isi angka bulat";
  if (n <= 0) return "Harus lebih dari 0";
  return null;
}

const isUndo = (m) => m.movement_type === "OUT" && m.notes === UNDO_NOTE;
const isAddition = (m) => m.movement_type === "IN" || m.movement_type === "ADJUSTMENT";

/**
 * One form submit writes one movement per size. Fold movements back into those
 * submissions: same person, type, product and note, recorded within a minute.
 */
function batchMovements(list) {
  const batches = [];
  for (const m of list) {
    const base = productBase(m.product_name);
    const t = new Date(m.created_at).getTime();
    const last = batches.at(-1);
    if (
      last &&
      last.userId === m.user_id &&
      last.type === m.movement_type &&
      last.base === base &&
      last.notes === (m.notes ?? "") &&
      Math.abs(last.time - t) < 60_000
    ) {
      last.items.push(m);
      last.qty += m.quantity;
    } else {
      batches.push({
        id: m.id,
        userId: m.user_id,
        by: m.recorded_by,
        type: m.movement_type,
        base,
        unit: m.unit || "pcs",
        notes: m.notes ?? "",
        level: m.school_level,
        time: t,
        qty: m.quantity,
        items: [m],
      });
    }
  }
  return batches;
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

  const [products, recent, thisMonth] = await Promise.all([
    fetchAllProducts(),
    api.get("/stock-movements", { params: { limit: 120 } }),
    api.get("/stock-movements", { params: { startDate: monthStart.toISOString(), limit: 500 } }),
  ]);

  return {
    products,
    history: recent.data.data ?? [],
    month: thisMonth.data.data ?? [],
  };
}

export default function StockIn() {
  const [params, setParams] = useSearchParams();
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
  // { tone, title, desc, undo?: [{ productId, quantity }] }
  const [banner, setBanner] = useState(null);
  // Bumped on each save: remounts the banner so its enter plays.
  const [bannerKey, setBannerKey] = useState(0);
  const formRef = useRef(null);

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
  const byCategory = useMemo(() => {
    const m = new Map();
    for (const g of groups) m.set(g.category, [...(m.get(g.category) ?? []), g]);
    return [...m];
  }, [groups]);

  // Supports deep-linking by product base key, SKU code, or product ID.
  const product = useMemo(() => {
    if (!groups.length) return null;
    if (!productParam) return groups[0];
    return (
      groups.find(
        (g) =>
          g.key === productParam ||
          g.skus.some((s) => s.sku === productParam || s.id === productParam),
      ) ?? groups[0]
    );
  }, [groups, productParam]);

  function chooseProduct(key) {
    setProductParam(key);
    setQty({});
    setFormError("");
    const next = new URLSearchParams(params);
    next.set("produk", key);
    setParams(next, { replace: true });
  }

  const skus = product?.skus ?? [];
  const errors = Object.fromEntries(skus.map((s) => [s.id, sizeError(qty[s.id] ?? "")]));
  const errorCount = Object.values(errors).filter(Boolean).length;
  const filled = skus.filter((s) => !errors[s.id] && Number(qty[s.id]) > 0);
  const total = filled.reduce((sum, s) => sum + Number(qty[s.id]), 0);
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

    if (total === 0) {
      setFormError("Isi jumlah untuk minimal satu ukuran sebelum menyimpan.");
      formRef.current?.querySelector('[id^="qty-"]')?.focus();
      return;
    }

    setFormError("");
    setSaving(true);
    const trimmedNotes = note.trim() || null;
    const done = [];
    const failed = [];

    // One request per size, in order, so a partial failure still reports what saved.
    for (const s of filled) {
      try {
        const { data } = await api.post("/stock-movements", {
          productId: s.id,
          movementType,
          quantity: Number(qty[s.id]),
          notes: trimmedNotes,
        });
        const mv = data.data.movement;
        const updated = data.data.product;
        done.push({
          size: s.size,
          productId: s.id,
          quantity: Number(qty[s.id]),
          before: mv.stock_before,
          after: updated.current_stock,
        });
      } catch (err) {
        failed.push({ size: s.size, message: err.response?.data?.message });
      }
    }

    const name = product.name;
    const added = done.reduce((n, d) => n + d.quantity, 0);
    const actionTitle = movementType === "ADJUSTMENT" ? "Penyesuaian stok disimpan" : "Stok ditambahkan";

    setBannerKey((k) => k + 1);
    if (failed.length === 0) {
      setBanner({
        tone: "ok",
        title: actionTitle,
        desc: `+${formatNumber(added)} ${product.unit} ${name}. Perubahan: ${done
          .map((d) => `Uk. ${d.size} (${d.before} → ${d.after} ${product.unit})`)
          .join(", ")}.`,
        undo: done.map(({ productId, quantity }) => ({ productId, quantity })),
      });
      setQty({});
      setNote("");
    } else {
      const firstReason = failed.find((f) => f.message)?.message;
      setBanner({
        tone: "warning",
        title: done.length ? "Sebagian stok tersimpan" : "Stok belum tersimpan",
        desc: `${done.length ? `Tersimpan: ${done.map((d) => `Uk. ${d.size} +${d.quantity}`).join(", ")}. ` : ""}Belum tersimpan: ukuran ${failed
          .map((f) => f.size)
          .join(", ")}.${firstReason ? ` ${firstReason}.` : " Periksa koneksi lalu simpan lagi; angka yang belum tersimpan tetap ada di form."}`,
        undo: done.length ? done.map(({ productId, quantity }) => ({ productId, quantity })) : undefined,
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
          movementType: "OUT",
          quantity: u.quantity,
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

  // ---- Right column: month summary and recent history ----
  const monthSummary = useMemo(() => {
    if (!month) return null;
    const additions = month.filter(isAddition);
    const undone = month.filter(isUndo);
    const byLevel = Object.fromEntries(levelBuckets.map((b) => [b.label, 0]));
    for (const m of additions) byLevel[bucketOf(m.school_level)] += m.quantity;
    for (const m of undone) byLevel[bucketOf(m.school_level)] = Math.max(0, byLevel[bucketOf(m.school_level)] - m.quantity);
    return {
      qty: Math.max(0, additions.reduce((n, m) => n + m.quantity, 0) - undone.reduce((n, m) => n + m.quantity, 0)),
      batches: Math.max(0, batchMovements(additions).length - batchMovements(undone).length),
      byLevel,
    };
  }, [month]);

  const historyGroups = useMemo(() => {
    if (!history) return [];
    const batches = batchMovements(history.filter((m) => isAddition(m) || isUndo(m))).slice(0, 8);
    const out = [];
    for (const b of batches) {
      const label = dayLabel(b.time);
      if (out.at(-1)?.label !== label) out.push({ label, entries: [] });
      out.at(-1).entries.push(b);
    }
    return out;
  }, [history]);

  const monthName = monthFmt.format(new Date());

  return (
    <>
      <PageHeader pretitle="Inventaris · Pencatatan" title="Stok Masuk" />

      <div role="status" aria-live="polite">
        {banner && (
          <div
            key={bannerKey}
            className={cx(
              "appear flex flex-wrap items-center gap-3 rounded-md border px-4 py-3",
              banner.tone === "ok" ? "border-brand-accent bg-brand-soft" : "border-warning bg-warning-bg",
            )}
          >
            {banner.tone === "ok" ? (
              <CircleCheck size={18} aria-hidden className="shrink-0 text-brand" />
            ) : (
              <TriangleAlert size={18} aria-hidden className="shrink-0 text-warning" />
            )}
            <div className="flex min-w-[12rem] flex-1 flex-col gap-0.5 text-start">
              <p className={cx("text-body-sm font-semibold", banner.tone === "ok" ? "text-brand" : "text-warning")}>
                {banner.title}
              </p>
              <p className="text-pretty text-body-sm leading-[1.45] text-fg">{banner.desc}</p>
            </div>
            {banner.undo && (
              <button
                type="button"
                aria-busy={undoing}
                disabled={undoing}
                className="link-hover inline-flex min-h-[36px] items-center gap-1.5 rounded-sm px-2 text-body-sm font-semibold text-brand disabled:opacity-60"
                onClick={undo}
              >
                {undoing ? (
                  <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite]" />
                ) : (
                  <Undo2 size={15} aria-hidden />
                )}
                {undoing ? "Membatalkan…" : "Batalkan"}
              </button>
            )}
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
            Data produk dan stok belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.
          </p>
          <button type="button" className="btn-secondary" onClick={reloadAll}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      ) : (
        <div className="flex flex-col gap-4 xl:flex-row xl:items-stretch">
          <Card
            as="form"
            ref={formRef}
            noValidate
            onSubmit={submit}
            aria-labelledby="form-stok-masuk"
            className="flex min-w-0 flex-1 flex-col"
          >
            <CardHeader id="form-stok-masuk" title="Catat pergerakan stok">
              <Segmented
                label="Jenis pencatatan stok"
                options={MOVEMENT_OPTIONS}
                value={movementType}
                onChange={setMovementType}
                size="sm"
              />
            </CardHeader>

            <div className="flex flex-1 flex-col gap-5 p-5">
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="produk" className="text-body-sm font-medium text-fg">
                    Produk
                  </label>
                  {product && (
                    <span className="tabular text-small text-fg-secondary">
                      {product.level} · {skus.length} ukuran
                      {restockSkus.length > 0 ? ` · ${restockSkus.length} perlu restock` : ""}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Search
                    size={16}
                    aria-hidden
                    className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fg-secondary"
                  />
                  <select
                    id="produk"
                    name="productId"
                    value={product?.key ?? ""}
                    disabled={!rows}
                    onChange={(e) => chooseProduct(e.target.value)}
                    className="input w-full appearance-none pe-9 ps-9 text-fg"
                  >
                    {!rows && <option value="">Memuat produk…</option>}
                    {byCategory.map(([category, list]) => (
                      <optgroup key={category} label={category}>
                        {list.map((g) => (
                          <option key={g.key} value={g.key}>
                            {g.name} · {g.level}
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
              </div>

              <fieldset className="flex flex-col gap-2.5" aria-describedby={formError ? "qty-summary-error" : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5 text-start">
                    <legend className="text-body-sm font-medium text-fg">Jumlah per ukuran</legend>
                    <p className="text-small text-fg-secondary">Kosongkan ukuran yang tidak masuk.</p>
                  </div>
                  {restockSkus.length > 0 && (
                    <button
                      type="button"
                      onClick={fillRecommendedRestock}
                      disabled={saving}
                      className="btn-secondary min-h-[34px] gap-1.5 px-3 py-1.5 text-small"
                    >
                      <Sparkles size={14} aria-hidden className="text-brand" />
                      Isi saran restock ({restockSkus.length})
                    </button>
                  )}
                </div>

                {!rows ? (
                  <p className="rounded-md border border-line bg-subtle px-3 py-6 text-center text-body-sm text-fg-secondary">
                    Memuat ukuran…
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                    {skus.map((s) => {
                      const err = errors[s.id];
                      const n = !err && Number(qty[s.id]) > 0 ? Number(qty[s.id]) : 0;
                      const isLow = s.status !== "ok";
                      return (
                        <div
                          key={s.id}
                          className={cx(
                            "flex min-w-0 flex-col gap-2 rounded-lg border p-3 transition-[border-color,background-color] duration-150 ease-out",
                            err
                              ? "border-danger bg-surface"
                              : n > 0
                                ? "border-brand-accent bg-brand-soft"
                                : s.status === "danger"
                                  ? "border-danger/40 bg-surface"
                                  : "border-line bg-subtle",
                          )}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <label htmlFor={`qty-${s.id}`} className="text-small font-semibold text-fg">
                              Ukuran {s.size}
                            </label>
                            <span className="tabular font-mono text-caption text-fg-secondary">
                              Min {s.min}
                            </span>
                          </div>
                          <input
                            id={`qty-${s.id}`}
                            name={`qty-${s.sku}`}
                            type="number"
                            inputMode="numeric"
                            min="1"
                            step="1"
                            placeholder="0"
                            value={qty[s.id] ?? ""}
                            onChange={(e) => {
                              setQty((q) => ({ ...q, [s.id]: e.target.value }));
                              if (formError) setFormError("");
                            }}
                            aria-invalid={err ? "true" : undefined}
                            aria-describedby={`hasil-${s.id}`}
                            className={cx(
                              "tabular w-full rounded-sm border bg-surface px-2.5 py-[7px] text-base font-semibold placeholder:text-fg-placeholder",
                              err ? "border-danger text-danger" : "border-line text-fg",
                            )}
                          />
                          <p
                            id={`hasil-${s.id}`}
                            className={cx(
                              "tabular flex items-center gap-1 text-small leading-[1.35]",
                              err
                                ? "font-medium text-danger"
                                : n > 0
                                  ? "font-semibold text-brand"
                                  : s.status === "danger"
                                    ? "font-medium text-danger"
                                    : s.status === "warning"
                                      ? "font-medium text-warning"
                                      : "text-fg-secondary",
                            )}
                          >
                            {err ? (
                              <>
                                <TriangleAlert size={13} aria-hidden className="shrink-0" />
                                <span>{err}</span>
                              </>
                            ) : n > 0 ? (
                              <span>
                                {s.stock} → {s.stock + n} {product.unit}
                              </span>
                            ) : isLow ? (
                              <>
                                <TriangleAlert size={13} aria-hidden className="shrink-0" />
                                <span>
                                  {alertLabel[s.status]} · {s.stock} {product.unit}
                                </span>
                              </>
                            ) : (
                              <span>
                                Stok {s.stock} {product.unit}
                              </span>
                            )}
                          </p>
                        </div>
                      );
                    })}
                  </div>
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
                    Catatan (opsional)
                  </label>
                  <span className="tabular text-caption text-fg-secondary">
                    {note.length}/{MAX_NOTES_LENGTH}
                  </span>
                </div>
                <textarea
                  id="catatan"
                  name="notes"
                  rows={3}
                  maxLength={MAX_NOTES_LENGTH}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Mis. Kiriman Konveksi Bu Sari, gelombang 1 tahun ajaran baru"
                  className="input min-h-[80px] w-full resize-y leading-[1.5] text-fg placeholder:text-fg-placeholder"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-line bg-surface px-5 py-3.5">
              <div className="flex min-w-[12rem] flex-1 flex-col gap-0.5 text-start">
                <p className="tabular text-body font-semibold text-fg">
                  Total {movementType === "ADJUSTMENT" ? "penyesuaian" : "masuk"}: {formatNumber(total)}{" "}
                  {product?.unit ?? "pcs"}
                </p>
                {errorCount > 0 && (
                  <p className="text-small font-medium text-danger">
                    {errorCount} ukuran perlu diperbaiki sebelum disimpan.
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn-secondary disabled:opacity-45"
                disabled={saving}
                onClick={() => {
                  setQty({});
                  setNote("");
                  setFormError("");
                }}
              >
                Kosongkan
              </button>
              <button
                type="submit"
                aria-busy={saving}
                disabled={!rows}
                className="btn-primary px-4 aria-busy:opacity-85"
              >
                {saving ? (
                  <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite]" />
                ) : (
                  <Check size={16} aria-hidden />
                )}
                {saving
                  ? "Menyimpan…"
                  : movementType === "ADJUSTMENT"
                    ? "Simpan penyesuaian"
                    : "Simpan stok masuk"}
              </button>
            </div>
          </Card>

          <div className="flex flex-col gap-4 xl:w-[420px] xl:shrink-0">
            <Card className="flex flex-col gap-3 p-5" aria-labelledby="ringkasan-bulan">
              <h2 id="ringkasan-bulan" className="eyebrow">
                Stok masuk {monthName}
              </h2>
              {!monthSummary ? (
                <p className="text-body-sm text-fg-secondary">Memuat ringkasan…</p>
              ) : (
                <>
                  <p className="flex flex-wrap items-end gap-2.5">
                    <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">
                      {formatNumber(monthSummary.qty)} pcs
                    </span>
                    <span className="pb-1 text-body-sm text-fg-secondary">
                      {monthSummary.batches
                        ? `dari ${monthSummary.batches} pencatatan`
                        : "belum ada pencatatan bulan ini"}
                    </span>
                  </p>
                  {monthSummary.qty > 0 && (
                    <>
                      <div className="flex h-2 gap-0.5" aria-hidden>
                        {levelBuckets
                          .filter((b) => monthSummary.byLevel[b.label] > 0)
                          .map((b) => (
                            <span
                              key={b.label}
                              className={cx("rounded-xs", b.color)}
                              style={{ flexGrow: monthSummary.byLevel[b.label] }}
                            />
                          ))}
                      </div>
                      <ul className="flex flex-wrap gap-3">
                        {levelBuckets
                          .filter((b) => monthSummary.byLevel[b.label] > 0)
                          .map((b) => (
                            <li
                              key={b.label}
                              className="tabular inline-flex items-center gap-[5px] text-small text-fg-secondary"
                            >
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

            <Card aria-labelledby="riwayat-masuk" className="flex flex-1 flex-col pb-2">
              <CardHeader id="riwayat-masuk" title="Riwayat terbaru" />
              {!history ? (
                <p className="px-5 py-6 text-body-sm text-fg-secondary">Memuat riwayat…</p>
              ) : historyGroups.length === 0 ? (
                <div className="flex flex-col gap-1 px-5 py-6 text-start">
                  <p className="text-body-sm font-semibold text-fg">Belum ada pencatatan stok</p>
                  <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
                    Pilih produk di formulir lalu isi jumlah ukuran untuk mencatat stok masuk pertama.
                  </p>
                </div>
              ) : (
                historyGroups.map((g) => (
                  <section key={g.label} aria-label={g.label}>
                    <h3 className="eyebrow px-5 pb-1 pt-3">{g.label}</h3>
                    <ul>
                      {g.entries.map((b) => {
                        const undoEntry = b.type === "OUT";
                        const adjustEntry = b.type === "ADJUSTMENT";
                        const orderedItems = [...b.items].reverse();
                        return (
                          <li key={b.id} className="appear flex items-start gap-3 px-5 py-2.5">
                            <span
                              aria-hidden
                              className={cx(
                                "mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg",
                                undoEntry
                                  ? "bg-danger-bg text-danger"
                                  : adjustEntry
                                    ? "bg-warning-bg text-warning"
                                    : "bg-brand-soft text-brand",
                              )}
                            >
                              {undoEntry ? (
                                <Undo2 size={15} />
                              ) : adjustEntry ? (
                                <SlidersHorizontal size={15} />
                              ) : (
                                <ArrowDownToLine size={15} />
                              )}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-1 text-start">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="break-words text-body-sm font-semibold leading-[1.35] text-fg">
                                  {displayName(b.base)}
                                </span>
                                {undoEntry && (
                                  <span className="inline-flex items-center whitespace-nowrap rounded-sm border border-danger/40 bg-surface px-2 py-0.5 text-small font-semibold text-danger">
                                    Dibatalkan
                                  </span>
                                )}
                                {adjustEntry && <Badge tone="warning">Penyesuaian</Badge>}
                              </div>
                              <p className="tabular text-small leading-[1.4] text-fg-secondary">
                                {orderedItems
                                  .map((m) => `Uk. ${m.size}: ${m.stock_before} → ${m.stock_after}`)
                                  .join(" · ")}
                              </p>
                              <p className="tabular text-caption text-fg-secondary">
                                {b.by} · {timeFmt.format(b.time)}
                                {b.notes && !undoEntry ? ` · ${b.notes}` : ""}
                              </p>
                            </div>
                            <span
                              className={cx(
                                "tabular shrink-0 whitespace-nowrap pt-0.5 text-body font-bold",
                                undoEntry ? "text-danger" : "text-brand",
                              )}
                            >
                              {undoEntry ? "−" : "+"}
                              {formatNumber(b.qty)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
