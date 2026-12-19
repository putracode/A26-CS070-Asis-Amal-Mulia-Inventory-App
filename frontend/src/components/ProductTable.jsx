import { useCallback, useEffect, useMemo, useRef } from "react";
import DataTable from "datatables.net-react";
import DT from "datatables.net-dt";
import "datatables.net-responsive-dt";
import "datatables.net-fixedheader-dt";
import "datatables.net-buttons-dt";
import "datatables.net-colreorder-dt";
import JSZip from "jszip";
import "datatables.net-dt/css";
import "datatables.net-responsive-dt/css";
import "datatables.net-fixedheader-dt/css";
import "datatables.net-buttons-dt/css";
import "datatables.net-colreorder-dt/css";
import "../styles/datatables.css";
import { Badge } from "./ui";
import { cx, statusTone } from "../lib/ui-helpers";
import { alertLabel, formatNumber, priceRange, priceText } from "../lib/inventory";

DT.Buttons.jszip(JSZip); // the Excel button builds .xlsx with JSZip
const { use: registerDataTable } = DataTable;
registerDataTable(DT);

const severity = { danger: 2, warning: 1, ok: 0 };
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const sizeText = (p) => p.skus.map((s) => `${s.size}: ${s.stock}`).join(" · ");
const skuRange = (p) => {
  if (p.skus.length <= 1) return p.skus[0].sku;
  const first = p.skus[0].sku;
  const last = p.skus.at(-1).sku;
  const prefix = first.match(/^([A-Z]+-)/)?.[1];
  return prefix && last.startsWith(prefix) ? `${first}–${last.slice(prefix.length)}` : `${first} – ${last}`;
};

const chipTone = {
  danger: "border-danger/30 bg-danger-bg text-danger",
  warning: "border-warning/30 bg-warning-bg text-warning",
  ok: "border-line bg-subtle text-fg-secondary",
};

const chipDot = {
  danger: "bg-danger",
  warning: "bg-warning",
  ok: "bg-brand-accent",
};

const chipTrack = {
  danger: "bg-danger/15",
  warning: "bg-warning/20",
  ok: "bg-brand/10",
};

const chipBar = {
  danger: "bg-danger",
  warning: "bg-warning",
  ok: "bg-brand",
};

const sizeStockPct = (stock, min) => {
  const cur = Math.max(0, Number(stock) || 0);
  const target = Math.max(1, Number(min) || 0);
  if (cur <= 0) return 0;
  return Math.min(100, Math.max(6, Math.round((cur / target) * 100)));
};

// HTML string for DataTables' mobile child row (built outside React).
function sizeChipsHtml(row) {
  const ordered = [...(row.skus ?? [])].sort((a, b) => severity[b.status] - severity[a.status]);
  if (!ordered.length) return escapeHtml(row.sizes ?? "—");
  const unit = escapeHtml(row.unit || "pcs");
  const items = ordered
    .map((s) => {
      const title = `Ukuran ${s.size}: stok ${s.stock} ${row.unit || "pcs"} · minimum ${s.min} ${row.unit || "pcs"} · ${alertLabel[s.status]}`;
      return `<li title="${escapeHtml(title)}" class="inline-flex flex-col gap-1 rounded-lg border px-2 py-1.5 leading-none ${chipTone[s.status]}"><span class="inline-flex items-center gap-1 whitespace-nowrap text-caption font-medium"><span class="size-1.5 shrink-0 rounded-full ${chipDot[s.status]}"></span>Uk. ${escapeHtml(s.size)}</span><span class="tabular whitespace-nowrap text-small font-bold ${s.status === "ok" ? "text-fg" : ""}">${formatNumber(s.stock)} <span class="text-caption font-medium">${unit}</span></span><span class="block h-1 w-full overflow-hidden rounded-full ${chipTrack[s.status]}"><span class="block h-full rounded-full ${chipBar[s.status]}" style="width:${sizeStockPct(s.stock, s.min)}%"></span></span></li>`;
    })
    .join("");
  return `<ul class="flex flex-wrap gap-1.5" aria-label="Stok per ukuran">${items}</ul>`;
}

function SizeChips({ product, onOpenDetail }) {
  // Prioritaskan ukuran kritis/menipis di depan, tampilkan maksimal 3 agar tabel tidak melebar.
  const ordered = [...product.skus].sort((a, b) => severity[b.status] - severity[a.status]);
  const visible = ordered.slice(0, 3);
  const rest = ordered.length - visible.length;
  const unit = product.unit || "pcs";

  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label={`Stok ${product.name} per ukuran`}>
      {visible.map((s) => (
        <li
          key={s.id}
          title={`Ukuran ${s.size}: stok ${s.stock} ${unit} · minimum ${s.min} ${unit} (dari prediksi) · ${alertLabel[s.status]}`}
          className={cx(
            "inline-flex min-w-[58px] flex-col gap-1 rounded-lg border px-2 py-1.5 leading-none",
            chipTone[s.status],
          )}
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-caption font-medium leading-none">
            <span aria-hidden className={cx("size-1.5 shrink-0 rounded-full", chipDot[s.status])} />
            <span>
              <span className="sr-only">Ukuran </span>
              Uk. {s.size}
            </span>
          </span>
          <span className={cx("tabular whitespace-nowrap text-small font-bold leading-none", s.status === "ok" && "text-fg")}>
            {formatNumber(s.stock)} <span className="text-caption font-medium">{unit}</span>
          </span>
          <span aria-hidden className={cx("block h-1 w-full overflow-hidden rounded-full", chipTrack[s.status])}>
            <span className={cx("block h-full rounded-full", chipBar[s.status])} style={{ width: `${sizeStockPct(s.stock, s.min)}%` }} />
          </span>
          <span className="sr-only">
            , minimum {s.min} {unit}, status {alertLabel[s.status]}
          </span>
        </li>
      ))}
      {rest > 0 && (
        <li>
          <button
            type="button"
            onClick={() => onOpenDetail?.(product)}
            title={`Lihat semua ${ordered.length} ukuran ${product.name}`}
            aria-label={`Lihat ${rest} ukuran lainnya untuk ${product.name}`}
            className="inline-flex min-h-[34px] items-center rounded-lg border border-line bg-surface px-2 py-1 text-caption font-semibold text-brand transition-colors duration-150 hover:bg-brand-soft"
          >
            +{rest} ukuran
          </button>
        </li>
      )}
    </ul>
  );
}

/** Height of the sticky app header, so the floating table header sits right under it. */
const headerOffset = () => document.querySelector("header")?.offsetHeight ?? 0;

const language = {
  decimal: ",",
  thousands: ".",
  search: "Cari",
  searchPlaceholder: "Nama, SKU atau ukuran…",
  lengthMenu: "Tampilkan _MENU_ produk",
  info: "Menampilkan _START_–_END_ dari _TOTAL_ produk",
  infoEmpty: "Tidak ada produk ditampilkan",
  infoFiltered: "(disaring dari _MAX_)",
  emptyTable: "Belum ada produk. Tambahkan produk pertama lewat tombol Tambah Produk.",
  zeroRecords: "Tidak ada produk yang cocok. Ubah kata kunci atau filter.",
  loadingRecords: "Memuat produk…",
  processing: "Memproses…",
  paginate: { first: "Pertama", last: "Terakhir", next: "Berikutnya", previous: "Sebelumnya" },
  aria: {
    orderable: "Urutkan kolom ini",
    orderableReverse: "Balik urutan kolom ini",
    orderableRemove: "Hapus urutan kolom ini",
    paginate: { first: "Halaman pertama", last: "Halaman terakhir", next: "Halaman berikutnya", previous: "Halaman sebelumnya", number: "" },
  },
  buttons: {
    copyTitle: "Disalin ke clipboard",
    copySuccess: { _: "%d produk disalin", 1: "1 produk disalin" },
    copyKeys: "Tekan Ctrl+C untuk menyalin tabel. Tekan Esc untuk menutup.",
  },
};

/**
 * Produk & Stok table on DataTables 3 with Responsive (columns fold into a
 * child row on narrow screens), FixedHeader (header stays under the app
 * header while scrolling), Buttons (copy, CSV, Excel, print, column
 * visibility) and ColReorder (drag a header to move its column).
 *
 * Filtering by level, type and low stock happens before the rows arrive; the
 * free-text search, sorting and paging are DataTables'.
 */
export default function ProductTable({ products, search, onOpenDetail }) {
  const tableRef = useRef(null);

  const data = useMemo(
    () =>
      products.map((p) => {
        return {
          ...p,
          rank: severity[p.status],
          sizes: sizeText(p),
          range: skuRange(p),
          priceSummary: `${priceRange(p.retailMin, p.retailMax)} · Grosir ${priceRange(p.priceMin, p.priceMax)}`,
        };
      }),
    [products],
  );

  // Every slot answers DataTables' orthogonal requests: React for display,
  // plain text for search, sort and export.
  const slots = useMemo(
    () => ({
      name: (value, type, row) => {
        if (type === "display")
          return (
            <button
              type="button"
              onClick={() => onOpenDetail(row)}
              className="group flex min-w-0 flex-col gap-0.5 text-left"
            >
              <span className="font-semibold text-fg group-hover:text-brand">{row.name}</span>
              <span className="tabular text-small text-fg-secondary">
                {row.skus.length} ukuran · {row.range}
              </span>
            </button>
          );
        if (type === "filter") return `${row.name} ${row.skus.map((s) => s.sku).join(" ")}`;
        return value;
      },
      level: (value, type) => (type === "display" ? <Badge>{value}</Badge> : value),
      sizes: (value, type, row) => {
        if (type === "display") return <SizeChips product={row} onOpenDetail={onOpenDetail} />;
        // "ukuran 10" and bare "10" both find a size.
        if (type === "filter") return row.skus.map((s) => `${s.size} ukuran ${s.size}`).join(" ");
        return value;
      },
      total: (value, type, row) => (type === "display" || type === "export" ? `${formatNumber(value)} ${row.unit}` : value),
      price: (value, type, row) => {
        if (type === "display")
          return (
            <span className="flex flex-col gap-0.5">
              <span>{priceRange(row.retailMin, row.retailMax)}</span>
              <span className="text-small text-fg-secondary">Grosir {priceRange(row.priceMin, row.priceMax)}</span>
            </span>
          );
        if (type === "export") return priceText(row);
        return value ?? -1;
      },
      status: (value, type, row) =>
        type === "display" ? (
          <Badge tone={statusTone[row.status]}>{alertLabel[row.status]}</Badge>
        ) : type === "export" || type === "filter" ? (
          alertLabel[row.status]
        ) : (
          value
        ),
      actions: (value, type, row) =>
        type === "display" ? (
          <button
            type="button"
            onClick={() => onOpenDetail(row)}
            className="min-h-[34px] rounded-md border border-line bg-surface px-3 py-1 text-small font-medium text-fg hover:bg-subtle"
          >
            Detail
          </button>
        ) : (
          ""
        ),
    }),
    [onOpenDetail],
  );

  const exportOptions = { columns: ":visible:not(.no-export)", orthogonal: "export" };
  const fileBase = `produk-amal-mulia-${new Date().toISOString().slice(0, 10)}`;

  const options = useMemo(
    () => ({
      columns: [
        { name: "name", data: "name", title: "Produk", className: "all", responsivePriority: 1 },
        { name: "level", data: "level", title: "Jenjang", responsivePriority: 4 },
        {
          name: "sizes",
          data: "sizes",
          title: "Stok per ukuran",
          orderable: false,
          responsivePriority: 3,
          className: "dt-sizes",
          width: "300px",
        },
        { name: "total", data: "total", title: "Total", type: "num", className: "tabular whitespace-nowrap", responsivePriority: 5 },
        {
          name: "price",
          data: "retailMin",
          title: "Harga",
          type: "num",
          className: "tabular whitespace-nowrap",
          responsivePriority: 6,
        },
        { name: "status", data: "rank", title: "Status", type: "num", responsivePriority: 2 },
        {
          name: "actions",
          data: null,
          title: "Aksi",
          orderable: false,
          searchable: false,
          className: "all no-export no-colvis no-reorder dt-actions",
          width: "76px",
        },
      ],
      order: [], // keep the catalogue's own order (by SKU) until someone sorts
      pageLength: 10,
      lengthMenu: [10, 25, 50, 100],
      search: { search },
      autoWidth: false,
      responsive: {
        details: {
          // Child row dibangun DataTables di luar React, jadi pakai teks biasa (bukan elemen React).
          renderer: (api, rowIdx, columns) => {
            const row = api.row(rowIdx).data() ?? {};
            const hidden = new Set(columns.filter((c) => c.hidden).map((c) => c.title));
            const rows = [];
            if (hidden.has("Jenjang")) rows.push({ label: "Jenjang", text: row.level });
            if (hidden.has("Stok per ukuran")) rows.push({ label: "Stok per ukuran", html: sizeChipsHtml(row) });
            if (hidden.has("Total")) rows.push({ label: "Total", text: `${formatNumber(row.total)} ${row.unit || "pcs"}` });
            if (hidden.has("Harga")) rows.push({ label: "Harga", text: row.priceSummary });
            if (hidden.has("Status")) rows.push({ label: "Status", text: alertLabel[row.status] ?? row.status });
            if (!rows.length) return false;
            return `<dl class="flex flex-col gap-1.5 py-1">${rows
              .map(
                ({ label, text, html }) =>
                  `<div class="flex items-start gap-3"><dt class="w-24 shrink-0 text-caption font-semibold uppercase tracking-[0.04em] text-fg-secondary">${escapeHtml(label)}</dt><dd class="min-w-0 flex-1 whitespace-normal text-body-sm leading-snug text-fg">${html ?? escapeHtml(text)}</dd></div>`,
              )
              .join("")}</dl>`;
          },
        },
      },
      fixedHeader: { header: true, headerOffset: headerOffset() },
      colReorder: { columns: ":not(.no-reorder)" },
      // Remember column order, visibility and page size; not the search, which comes from the URL.
      stateSave: true,
      stateDuration: 0,
      stateSaveParams: (_settings, state) => {
        delete state.search;
        state.columns?.forEach((c) => delete c.search);
        state.start = 0;
      },
      language,
      layout: {
        topStart: {
          buttons: [
            { extend: "csv", text: "CSV", filename: fileBase, fieldSeparator: ";", bom: true, exportOptions },
            { extend: "excel", text: "Excel", filename: fileBase, title: "Produk & Stok · Amal Mulia", exportOptions },
            { extend: "print", text: "Cetak", title: "Produk & Stok · Amal Mulia", exportOptions },
            { extend: "colvis", text: "Kolom", columns: ":not(.no-colvis)", postfixButtons: ["colvisRestore"] },
          ],
        },
        topEnd: "search",
        bottomStart: ["pageLength", "info"],
        bottomEnd: "paging",
      },
    }),
    // Options are read once when the table is created; slot callbacks stay stable via useMemo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // A new search from the header's quick search while the page is open.
  useEffect(() => {
    const dt = tableRef.current?.dt();
    if (dt && dt.search() !== search) dt.search(search).draw();
  }, [search]);

  // Keep the floating header under the sticky app header as the layout changes at lg.
  const syncOffset = useCallback(() => tableRef.current?.dt()?.fixedHeader.headerOffset(headerOffset()), []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    mq.addEventListener("change", syncOffset);
    return () => mq.removeEventListener("change", syncOffset);
  }, [syncOffset]);

  return (
    <div className="dt-amal">
      <DataTable ref={tableRef} data={data} options={options} slots={slots} className="display w-full text-body-sm" />
    </div>
  );
}
