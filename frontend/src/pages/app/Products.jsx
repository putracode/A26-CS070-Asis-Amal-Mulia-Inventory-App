import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { ChevronDown, Plus, RefreshCw, TriangleAlert } from "lucide-react";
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

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <Segmented label="Jenjang" options={levelFilters} value={level} onChange={setLevel} className="relative max-w-full overflow-x-auto" />
        <div className="relative">
          <label htmlFor="jenis-produk" className="sr-only">
            Jenis produk
          </label>
          <select
            id="jenis-produk"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="input min-h-[40px] max-w-full appearance-none pr-9 text-fg sm:min-h-0"
          >
            {["Semua", ...categories].map((t) => (
              <option key={t} value={t}>
                Jenis: {t}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-secondary" />
        </div>
        <div className="sm:ml-auto">
          <Switch checked={lowOnly} onChange={(v) => setParam("stok", v ? "menipis" : "")} label="Hanya stok menipis" />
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
            products={filtered}
            search={query}
            onOpenDetail={(p) => setDetailKey(p.key)}
          />
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-1 text-small text-fg-secondary">
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5" aria-label="Keterangan warna stok">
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
