import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { ChevronDown, Download, EllipsisVertical, Plus, RefreshCw, Search, Shirt, TriangleAlert } from "lucide-react";
import { Badge, Card, PageHeader, Segmented, Switch } from "../../components/ui";
import ProductDialog from "../../components/ProductDialog";
import { cx, statusTone, td, th } from "../../lib/ui-helpers";
import {
  alertLabel,
  announceStockChange,
  displayName,
  fetchAllProducts,
  formatNumber,
  groupProducts,
  levelFilters,
  matchesLevel,
  priceRange,
  productBase,
} from "../../lib/inventory";

const PAGE_SIZE = 10;

const chipTone = {
  danger: "bg-danger-bg text-danger",
  warning: "bg-warning-bg text-warning",
  ok: "border border-line bg-subtle text-fg-secondary",
};

function SizeChip({ size, qty, unit, status, min }) {
  return (
    <li
      title={`Stok minimum ${min} ${unit} (dari prediksi)`}
      className={cx("inline-flex items-center gap-[5px] rounded-sm px-2 py-[3px]", chipTone[status])}
    >
      <span className="text-caption">
        <span className="sr-only">Ukuran </span>
        {size}
      </span>
      <span className={cx("tabular text-small font-bold", status === "ok" && "text-fg")}>
        <span className="sr-only">: </span>
        {qty}
        <span className="sr-only">
          {" "}
          {unit}, {alertLabel[status]}
        </span>
      </span>
    </li>
  );
}

function RowMenu({ product, onAddSize }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector("a,button")?.focus();
    function onDoc(e) {
      if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);

  function close() {
    setOpen(false);
    btnRef.current?.focus();
  }

  function onMenuKey(e) {
    const items = [...menuRef.current.querySelectorAll("a,button")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") close();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length].focus();
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length].focus();
    }
    if (e.key === "Tab") setOpen(false);
  }

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        aria-label={`Aksi untuk ${product.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="-m-2 grid size-8 place-items-center rounded-md text-fg-secondary"
      >
        <EllipsisVertical size={16} aria-hidden />
      </button>
      <div
        id={menuId}
        ref={menuRef}
        role="menu"
        aria-label={`Aksi untuk ${product.name}`}
        onKeyDown={onMenuKey}
        inert={!open}
        className={cx(
          "absolute right-0 top-8 z-20 flex w-44 origin-top-right flex-col rounded-md border border-line bg-surface p-1 text-body-sm shadow-panel",
          // visibility flips at once on open (so focus can land) and waits for the fade on close.
          "ease-out",
          open
            ? "visible scale-100 opacity-100 transition-[opacity,transform] duration-150"
            : "invisible opacity-0 transition-[opacity,transform,visibility] duration-100 motion-safe:scale-[0.97]",
        )}
      >
        <Link
          role="menuitem"
          to={`/stok-masuk?produk=${encodeURIComponent(product.key)}`}
          className="row-hover rounded-sm px-2.5 py-2 text-fg"
        >
          Catat stok masuk
        </Link>
        <button
          role="menuitem"
          type="button"
          onClick={() => {
            close();
            onAddSize(product);
          }}
          className="row-hover rounded-sm px-2.5 py-2 text-left text-fg"
        >
          Tambah ukuran
        </button>
        <Link role="menuitem" to="/prediksi" className="row-hover rounded-sm px-2.5 py-2 text-fg">
          Lihat prediksi
        </Link>
      </div>
    </div>
  );
}

/** Semicolon CSV with a BOM, so Excel in an Indonesian locale opens it in columns. */
function downloadCsv(groups) {
  const head = ["SKU", "Produk", "Jenis", "Jenjang", "Ukuran", "Stok", "Satuan", "Stok minimum", "Status", "Harga eceran", "Harga grosir", "Grosir mulai"];
  const cell = (v) => {
    const s = String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [head.join(";")];
  for (const g of groups) {
    for (const s of g.skus) {
      lines.push(
        [s.sku, g.name, g.category, g.level, s.size, s.stock, g.unit, s.min, alertLabel[s.status], s.retail ?? "", s.price ?? "", s.wholesaleQty ?? ""].map(cell).join(";"),
      );
    }
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: `produk-amal-mulia-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  a.click();
  URL.revokeObjectURL(url);
}

export default function Products() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const lowOnly = params.get("stok") === "menipis";
  const [level, setLevel] = useState("Semua");
  const [type, setType] = useState("Semua");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState(null); // raw SKU rows from the API
  const [loadError, setLoadError] = useState(false);
  const [dialog, setDialog] = useState({ open: false, preset: null });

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
    setPage(1);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((p) => matchesLevel(p.level, level))
      .filter((p) => type === "Semua" || p.category === type)
      .filter((p) => !lowOnly || p.status !== "ok")
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.skus.some((s) => s.sku.toLowerCase().includes(q) || s.size.toLowerCase() === q),
      );
  }, [groups, query, level, type, lowOnly]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  function onSaved(row) {
    setRows((list) => [...(list ?? []), row].sort((a, b) => a.sku_code.localeCompare(b.sku_code)));
    setDialog({ open: false, preset: null });
    announceStockChange();
    toast.success(`${displayName(productBase(row.full_name))} ukuran ${row.size} ditambahkan.`);
  }

  const pretitle = rows
    ? `Inventaris · ${formatNumber(groups.length)} produk · ${formatNumber(rows.length)} varian ukuran`
    : "Inventaris";

  return (
    <>
      <PageHeader pretitle={pretitle} title="Produk & Stok">
        <button type="button" className="btn-secondary" disabled={!rows?.length} onClick={() => downloadCsv(filtered)}>
          <Download size={16} aria-hidden />
          Ekspor CSV
        </button>
        <button type="button" className="btn-primary" disabled={!rows} onClick={() => setDialog({ open: true, preset: null })}>
          <Plus size={16} aria-hidden />
          Tambah Produk
        </button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <div className="input w-full sm:w-[320px]">
          <Search size={16} aria-hidden className="shrink-0 text-fg-secondary" />
          <label htmlFor="cari-produk" className="sr-only">
            Cari produk
          </label>
          <input
            id="cari-produk"
            type="search"
            value={query}
            onChange={(e) => setParam("q", e.target.value)}
            placeholder="Cari nama, SKU atau ukuran…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-placeholder"
          />
        </div>
        <Segmented
          label="Jenjang"
          options={levelFilters}
          value={level}
          onChange={(v) => {
            setLevel(v);
            setPage(1);
          }}
          className="relative max-w-full overflow-x-auto"
        />
        <div className="relative">
          <label htmlFor="jenis-produk" className="sr-only">
            Jenis produk
          </label>
          <select
            id="jenis-produk"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
            className="input max-w-full appearance-none pr-9 text-fg"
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
      </div>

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
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[1040px] border-collapse text-body-sm">
                <thead className="bg-subtle">
                  <tr>
                    <th scope="col" className={cx(th, "!px-2 first:!pl-5 last:!pr-5 !py-2.5")}>Produk</th>
                    <th scope="col" className={cx(th, "w-[110px] !px-2 first:!pl-5 last:!pr-5 !py-2.5")}>Jenjang</th>
                    <th scope="col" className={cx(th, "w-[420px] !px-2 first:!pl-5 last:!pr-5 !py-2.5")}>Stok per ukuran</th>
                    <th scope="col" className={cx(th, "w-[80px] !px-2 first:!pl-5 last:!pr-5 !py-2.5")}>Total</th>
                    <th scope="col" className={cx(th, "w-[150px] !px-2 first:!pl-5 last:!pr-5 !py-2.5")}>Harga eceran / grosir</th>
                    <th scope="col" className={cx(th, "w-[90px] !px-2 first:!pl-5 last:!pr-5 !py-2.5")}>Status</th>
                    <th scope="col" className={cx(th, "w-7 !px-2 first:!pl-5 last:!pr-5 !py-2.5")}>
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null &&
                    Array.from({ length: 5 }, (_, i) => (
                      <tr key={i} aria-hidden className="border-t border-line">
                        <td colSpan={7} className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="size-9 shrink-0 rounded-md bg-muted" />
                            <span className="h-3 w-56 rounded-xs bg-muted" />
                            <span className="ml-auto h-3 w-72 rounded-xs bg-muted" />
                          </div>
                        </td>
                      </tr>
                    ))}
                  {visible.map((p) => (
                    <tr key={p.key} className="row-hover border-t border-line">
                      <td className={cx(td, "!px-2 first:!pl-5 last:!pr-5")}>
                        <div className="flex items-center gap-3">
                          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-brand-mid">
                            <Shirt size={18} />
                          </span>
                          <span className="flex min-w-0 flex-col gap-0.5">
                            <span className="font-semibold text-fg">{p.name}</span>
                            <span className="tabular text-small text-fg-secondary">
                              {p.skus.length > 1 ? `${p.skus[0].sku} – ${p.skus.at(-1).sku}` : p.skus[0].sku}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className={cx(td, "!px-2 first:!pl-5 last:!pr-5")}>
                        <Badge>{p.level}</Badge>
                      </td>
                      <td className={cx(td, "!px-2 first:!pl-5 last:!pr-5")}>
                        <ul className="flex flex-wrap gap-1.5" aria-label={`Stok ${p.name} per ukuran`}>
                          {p.skus.map((s) => (
                            <SizeChip key={s.id} size={s.size} qty={s.stock} unit={p.unit} status={s.status} min={s.min} />
                          ))}
                        </ul>
                      </td>
                      <td className={cx(td, "tabular whitespace-nowrap !px-2 first:!pl-5 last:!pr-5 font-semibold text-fg")}>
                        {formatNumber(p.total)} {p.unit}
                      </td>
                      <td className={cx(td, "tabular whitespace-nowrap !px-2 first:!pl-5 last:!pr-5 text-fg")}>
                        <span className="flex flex-col gap-0.5">
                          <span>{priceRange(p.retailMin, p.retailMax)}</span>
                          <span className="text-small text-fg-secondary">
                            Grosir {priceRange(p.priceMin, p.priceMax)}
                            {p.wholesaleQty ? ` · ≥${p.wholesaleQty} ${p.unit}` : ""}
                          </span>
                        </span>
                      </td>
                      <td className={cx(td, "!px-2 first:!pl-5 last:!pr-5")}>
                        <Badge tone={statusTone[p.status]}>{alertLabel[p.status]}</Badge>
                      </td>
                      <td className={cx(td, "!px-2 first:!pl-5 last:!pr-5")}>
                        <RowMenu product={p} onAddSize={(preset) => setDialog({ open: true, preset })} />
                      </td>
                    </tr>
                  ))}
                  {rows !== null && visible.length === 0 && (
                    <tr className="border-t border-line">
                      <td colSpan={7} className="px-5 py-10 text-center">
                        {rows.length === 0 ? (
                          <>
                            <p className="font-semibold text-fg">Belum ada produk</p>
                            <p className="mt-1 text-fg-secondary">Tambahkan produk pertama beserta ukurannya.</p>
                            <button type="button" className="btn-primary mt-4" onClick={() => setDialog({ open: true, preset: null })}>
                              <Plus size={16} aria-hidden />
                              Tambah Produk
                            </button>
                          </>
                        ) : (
                          <>
                            <p className="font-semibold text-fg">Tidak ada produk yang cocok</p>
                            <p className="mt-1 text-fg-secondary">
                              {query ? `Tidak ada hasil untuk “${query}”. ` : ""}Ubah kata kunci atau filter.
                            </p>
                            <button
                              type="button"
                              className="btn-secondary mt-4"
                              onClick={() => {
                                setParams({}, { replace: true });
                                setLevel("Semua");
                                setType("Semua");
                              }}
                            >
                              Hapus semua filter
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
              <p className="flex-1 text-body-sm text-fg-secondary" role="status">
                {rows === null
                  ? "Memuat produk…"
                  : filtered.length > 0
                    ? `Menampilkan ${start + 1}–${start + visible.length} dari ${formatNumber(filtered.length)} produk`
                    : "Tidak ada produk ditampilkan"}
              </p>
              {pages > 1 && (
                <nav aria-label="Halaman" className="flex flex-wrap gap-1">
                  <PageButton label="Halaman sebelumnya" disabled={current === 1} onClick={() => setPage(current - 1)}>
                    ‹
                  </PageButton>
                  {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                    <PageButton key={n} active={n === current} label={`Halaman ${n}`} onClick={() => setPage(n)}>
                      {n}
                    </PageButton>
                  ))}
                  <PageButton label="Halaman berikutnya" disabled={current === pages} onClick={() => setPage(current + 1)}>
                    ›
                  </PageButton>
                </nav>
              )}
            </div>
          </>
        )}
      </Card>

      <ul className="flex flex-wrap items-center gap-4 text-small text-fg-secondary" aria-label="Keterangan warna stok">
        {[
          ["bg-danger-bg", "Kritis · stok separuh stok minimum atau kurang"],
          ["bg-warning-bg", "Menipis · stok sama dengan atau di bawah stok minimum"],
          ["bg-subtle", "Aman · di atas stok minimum"],
        ].map(([bg, text]) => (
          <li key={text} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cx("size-3 rounded-sm border border-line", bg)} />
            {text}
          </li>
        ))}
        <li>
          Stok minimum per ukuran dihitung dari prediksi penjualan.{" "}
          <Link to="/prediksi" className="link-hover font-medium text-brand">
            Perbarui di Prediksi
          </Link>
        </li>
      </ul>

      <ProductDialog
        open={dialog.open}
        preset={dialog.preset}
        nextSku={nextSku}
        categories={categories}
        levels={levels}
        onClose={() => setDialog({ open: false, preset: null })}
        onSaved={onSaved}
      />
    </>
  );
}

function PageButton({ active, disabled, label, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "tabular grid size-[30px] place-items-center rounded-md text-body-sm font-medium transition-colors duration-150 ease-out disabled:text-fg-disabled",
        active ? "bg-brand text-fg-on-brand" : "border border-line bg-surface text-fg",
      )}
    >
      {children}
    </button>
  );
}
