import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { EllipsisVertical, Shirt } from "lucide-react";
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
const sizeText = (p) => p.skus.map((s) => `${s.size}: ${s.stock}`).join(" · ");
const skuRange = (p) => (p.skus.length > 1 ? `${p.skus[0].sku} – ${p.skus.at(-1).sku}` : p.skus[0].sku);

const chipTone = {
  danger: "bg-danger-bg text-danger",
  warning: "bg-warning-bg text-warning",
  ok: "border border-line bg-subtle text-fg-secondary",
};

function SizeChips({ product }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={`Stok ${product.name} per ukuran`}>
      {product.skus.map((s) => (
        <li
          key={s.id}
          title={`Stok minimum ${s.min} ${product.unit} (dari prediksi)`}
          className={cx("inline-flex items-center gap-[5px] rounded-sm px-2 py-[3px]", chipTone[s.status])}
        >
          <span className="text-caption">
            <span className="sr-only">Ukuran </span>
            {s.size}
          </span>
          <span className={cx("tabular text-small font-bold", s.status === "ok" && "text-fg")}>
            <span className="sr-only">: </span>
            {s.stock}
            <span className="sr-only">
              {" "}
              {product.unit}, {alertLabel[s.status]}
            </span>
          </span>
        </li>
      ))}
    </ul>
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
    <div className="relative inline-block">
      <button
        ref={btnRef}
        type="button"
        aria-label={`Aksi untuk ${product.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="grid size-8 place-items-center rounded-md text-fg-secondary"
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
          "absolute right-0 top-9 z-20 flex w-44 origin-top-right flex-col rounded-md border border-line bg-surface p-1 text-left text-body-sm shadow-panel ease-out",
          // visibility flips at once on open (so focus can land) and waits for the fade on close.
          open
            ? "visible scale-100 opacity-100 transition-[opacity,transform] duration-150"
            : "invisible opacity-0 transition-[opacity,transform,visibility] duration-100 motion-safe:scale-[0.97]",
        )}
      >
        <Link role="menuitem" to={`/stok-masuk?produk=${encodeURIComponent(product.key)}`} className="row-hover rounded-sm px-2.5 py-2 text-fg">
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
export default function ProductTable({ products, search, onAddSize }) {
  const tableRef = useRef(null);

  const data = useMemo(
    () => products.map((p) => ({ ...p, rank: severity[p.status], sizes: sizeText(p), range: skuRange(p) })),
    [products],
  );

  // Every slot answers DataTables' orthogonal requests: React for display,
  // plain text for search, sort and export.
  const slots = useMemo(
    () => ({
      name: (value, type, row) => {
        if (type === "display")
          return (
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-brand-mid">
                <Shirt size={18} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold text-fg">{row.name}</span>
                <span className="tabular text-small text-fg-secondary">{row.range}</span>
              </span>
            </div>
          );
        if (type === "filter") return `${row.name} ${row.skus.map((s) => s.sku).join(" ")}`;
        return value;
      },
      level: (value, type) => (type === "display" ? <Badge>{value}</Badge> : value),
      sizes: (value, type, row) => {
        if (type === "display") return <SizeChips product={row} />;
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
      actions: (value, type, row) => (type === "display" ? <RowMenu product={row} onAddSize={onAddSize} /> : ""),
    }),
    [onAddSize],
  );

  const exportOptions = { columns: ":visible:not(.no-export)", orthogonal: "export" };
  const fileBase = `produk-amal-mulia-${new Date().toISOString().slice(0, 10)}`;

  const options = useMemo(
    () => ({
      columns: [
        { name: "name", data: "name", title: "Produk", className: "all", responsivePriority: 1 },
        { name: "level", data: "level", title: "Jenjang", responsivePriority: 4 },
        { name: "sizes", data: "sizes", title: "Stok per ukuran", orderable: false, responsivePriority: 3, className: "dt-sizes" },
        { name: "total", data: "total", title: "Total", type: "num", className: "dt-body-nowrap tabular", responsivePriority: 5 },
        { name: "price", data: "retailMin", title: "Harga", type: "num", className: "dt-body-nowrap tabular", responsivePriority: 6 },
        { name: "status", data: "rank", title: "Status", type: "num", responsivePriority: 2 },
        {
          name: "actions",
          data: null,
          title: '<span class="sr-only">Aksi</span>',
          orderable: false,
          searchable: false,
          className: "all no-export no-colvis no-reorder dt-actions",
          width: "40px",
        },
      ],
      order: [], // keep the catalogue's own order (by SKU) until someone sorts
      pageLength: 10,
      lengthMenu: [10, 25, 50, 100],
      search: { search },
      autoWidth: false,
      responsive: true,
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
            { extend: "copy", text: "Salin", exportOptions },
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
    // Options are read once when the table is created.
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
