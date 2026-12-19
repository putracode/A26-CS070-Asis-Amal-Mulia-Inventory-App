import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { ChevronDown, Plus, RefreshCw, RotateCcw, TriangleAlert } from "lucide-react";
import { Card, PageHeader, Segmented, Switch } from "../../components/ui";
import ProductTable from "../../components/ProductTable";
import ProductDetailDrawer from "../../components/ProductDetailDrawer";
import ProductDialog from "../../components/ProductDialog";
import { cx } from "../../lib/ui-helpers";
import { getSessionUser } from "../../lib/session";
import {
  announceStockChange,
  displayName,
  fetchAllProducts,
  formatNumber,
  groupProducts,
  levelFilters,
  matchesLevel,
  productBase,
} from "../../lib/inventory";

export default function Products() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const lowOnly = params.get("stok") === "menipis";
  const [level, setLevel] = useState("Semua");
  const [type, setType] = useState("Semua");

  const [rows, setRows] = useState(null); // raw SKU rows from the API
  const [loadError, setLoadError] = useState(false);
  const [detailKey, setDetailKey] = useState(null);
  const [tableReset, setTableReset] = useState(0);
  const [dialog, setDialog] = useState({ open: false, preset: null, editing: null });
  const isOwner = getSessionUser()?.role === "owner";

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      setRows(await fetchAllProducts());
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    // Fetching on mount; the state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const groups = useMemo(() => (rows ? groupProducts(rows) : []), [rows]);
  const categories = useMemo(() => [...new Set(groups.map((g) => g.category))], [groups]);
  const levels = useMemo(() => [...new Set(groups.map((g) => g.level))], [groups]);
  const nextSku = useMemo(() => {
    const max = (rows ?? []).reduce((m, r) => Math.max(m, Number(r.sku_code.match(/^SKU-(\d+)$/)?.[1] ?? 0)), 0);
    return `SKU-${String(max + 1).padStart(4, "0")}`;
  }, [rows]);

  function setParam(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const filtered = useMemo(
    () =>
      groups
        .filter((p) => matchesLevel(p.level, level))
        .filter((p) => type === "Semua" || p.category === type)
        .filter((p) => !lowOnly || p.status !== "ok"),
    [groups, level, type, lowOnly],
  );

  const activeProduct = useMemo(
    () => (detailKey ? groups.find((g) => g.key === detailKey) ?? null : null),
    [groups, detailKey],
  );

  function onSaved(row, mode = "create") {
    setRows((list) => {
      const items = list ?? [];
      const next = mode === "edit" ? items.map((r) => (r.id === row.id ? row : r)) : [...items, row];
      return next.sort((a, b) => a.sku_code.localeCompare(b.sku_code));
    });
    setDialog({ open: false, preset: null, editing: null });
    announceStockChange();
    toast.success(
      mode === "edit"
        ? `${displayName(productBase(row.full_name))} ukuran ${row.size} diperbarui.`
        : `${displayName(productBase(row.full_name))} ukuran ${row.size} ditambahkan.`,
    );
  }

  function onDeleted(id) {
    setRows((list) => (list ?? []).filter((r) => r.id !== id));
    announceStockChange();
  }

  const stats = useMemo(() => {
    const counts = { ok: 0, warning: 0, danger: 0 };
    for (const g of groups) counts[g.status] = (counts[g.status] ?? 0) + 1;
    return counts;
  }, [groups]);

  const hasFilters = level !== "Semua" || type !== "Semua" || lowOnly || query.trim() !== "";

  function resetFilters() {
    setLevel("Semua");
    setType("Semua");
    const next = new URLSearchParams(params);
    next.delete("q");
    next.delete("stok");
    setParams(next, { replace: true });
    setTableReset((n) => n + 1);
  }

  const pretitle = rows
    ? `Inventaris · ${formatNumber(groups.length)} produk · ${formatNumber(rows.length)} varian ukuran`
    : "Inventaris";

  return (
    <>
      <PageHeader
        pretitle={pretitle}
        title="Produk & Stok"
        description="Cari katalog, cek stok tiap ukuran, dan kelola harga eceran serta grosir."
      >
        <button type="button" className="btn-primary" disabled={!rows} onClick={() => setDialog({ open: true, preset: null, editing: null })}>
          <Plus size={16} aria-hidden />
          Tambah Produk
        </button>
      </PageHeader>

      {rows && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" role="group" aria-label="Ringkasan katalog">
          {[
            {
              label: "Produk",
              dot: "bg-brand",
              value: formatNumber(groups.length),
              unit: "produk",
              sub: `${formatNumber(rows.length)} varian ukuran`,
            },
            {
              label: "Stok aman",
              dot: "bg-brand-mid",
              value: formatNumber(stats.ok ?? 0),
              unit: "produk",
              sub: "di atas stok minimum",
            },
            {
              label: "Menipis",
              dot: "bg-warning",
              value: formatNumber(stats.warning ?? 0),
              unit: "produk",
              sub: "≤ stok minimum",
            },
            {
              label: "Kritis",
              dot: "bg-danger",
              value: formatNumber(stats.danger ?? 0),
              unit: "produk",
              sub: "≤ ½ stok minimum",
            },
          ].map((item) => (
            <Card key={item.label} className="flex flex-col gap-1 p-3.5 sm:gap-1.5 sm:p-4">
              <p className="flex items-center gap-1.5 text-caption font-medium text-fg-secondary sm:gap-2 sm:text-small">
                <span aria-hidden className={cx("size-2 shrink-0 rounded-full", item.dot)} />
                {item.label}
              </p>
              <p className="flex flex-wrap items-baseline gap-1.5">
                <span className="tabular text-title font-bold tracking-[-0.02em] text-fg sm:text-heading">{item.value}</span>
                <span className="text-caption text-fg-secondary sm:text-small">{item.unit}</span>
              </p>
              <p className="text-caption leading-snug text-fg-secondary">{item.sub}</p>
            </Card>
          ))}
        </div>
      )}

      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-caption font-medium text-fg-secondary">Jenjang</span>
            <Segmented
              label="Jenjang"
              options={levelFilters}
              value={level}
              onChange={setLevel}
              className="relative max-w-full overflow-x-auto"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="jenis-produk" className="text-caption font-medium text-fg-secondary">
              Jenis produk
            </label>
            <div className="relative">
              <select
                id="jenis-produk"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="input min-h-[36px] w-[190px] max-w-full appearance-none py-1.5 pr-9 text-body-sm text-fg"
              >
                <option value="Semua">Semua jenis</option>
                {categories.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-secondary" />
            </div>
          </div>
          <div className="flex min-h-[36px] flex-wrap items-center gap-2 sm:ml-auto">
            <Switch
              checked={lowOnly}
              onChange={(v) => setParam("stok", v ? "menipis" : "")}
              label="Hanya perlu dipesan"
            />
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="btn-secondary min-h-[36px] gap-1.5 px-3 py-1.5 text-small">
                <RotateCcw size={14} aria-hidden />
                Reset filter
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card aria-label="Daftar produk" className="overflow-hidden">
        {loadError ? (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <TriangleAlert size={22} aria-hidden className="text-warning" />
            <p className="max-w-[46ch] text-body text-fg">Daftar produk belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.</p>
            <button type="button" className="btn-secondary" onClick={load}>
              <RefreshCw size={15} aria-hidden />
              Coba lagi
            </button>
          </div>
        ) : rows === null ? (
          <div className="divide-y divide-line">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} aria-hidden className="flex items-center gap-3 px-5 py-3.5">
                <span className="h-3.5 w-52 rounded-xs bg-muted" />
                <span className="ml-auto h-3.5 w-72 rounded-xs bg-muted" />
              </div>
            ))}
          </div>
        ) : (
          <ProductTable
            key={tableReset}
            products={filtered}
            search={query}
            onOpenDetail={(p) => setDetailKey(p.key)}
          />
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-1 text-small text-fg-secondary">
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5" aria-label="Keterangan warna stok">
          <li className="font-medium text-fg">Status tiap ukuran:</li>
          {[
            ["bg-danger", "Kritis", "≤ ½ stok min"],
            ["bg-warning", "Menipis", "≤ stok min"],
            ["bg-brand", "Aman", "> stok min"],
          ].map(([dot, label, desc]) => (
            <li key={label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cx("size-2.5 rounded-full", dot)} />
              <span className="font-semibold text-fg">{label}</span>
              <span>({desc})</span>
            </li>
          ))}
        </ul>
        <p>
          Stok minimum dihitung otomatis dari prediksi.{" "}
          <Link to="/prediksi" className="link-hover font-medium text-brand">
            Perbarui di Prediksi
          </Link>
        </p>
      </div>

      <ProductDetailDrawer
        product={activeProduct}
        isOwner={isOwner}
        onClose={() => setDetailKey(null)}
        onAddSize={(preset) => setDialog({ open: true, preset, editing: null })}
        onEditSku={(group, sku) =>
          setDialog({
            open: true,
            preset: null,
            editing: {
              ...sku,
              name: group.name,
              category: group.category,
              variant: group.variant,
              level: group.level,
              unit: group.unit,
            },
          })
        }
        onDeleted={onDeleted}
      />

      <ProductDialog
        open={dialog.open}
        preset={dialog.preset}
        editing={dialog.editing}
        nextSku={nextSku}
        categories={categories}
        levels={levels}
        onClose={() => setDialog({ open: false, preset: null, editing: null })}
        onSaved={onSaved}
      />
    </>
  );
}
