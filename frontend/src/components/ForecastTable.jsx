import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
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
import { PackagePlus } from "lucide-react";
import { Badge } from "./ui";
import { cx } from "../lib/ui-helpers";
import { displayName, formatNumber, productBase } from "../lib/inventory";

DT.Buttons.jszip(JSZip);
const { use: registerDataTable } = DataTable;
registerDataTable(DT);

const ForecastOrderContext = createContext({
  orderMap: {},
  onUpdateItem: () => {},
});

const STATUS_RANK = { KRITIS: 0, MENIPIS: 1, AMAN: 2 };
const STATUS_LABEL = { KRITIS: "Kritis", MENIPIS: "Menipis", AMAN: "Aman" };

const headerOffset = () => document.querySelector("header")?.offsetHeight ?? 0;

const language = {
  decimal: ",",
  thousands: ".",
  search: "Cari",
  searchPlaceholder: "Produk, SKU, ukuran…",
  lengthMenu: "Tampilkan _MENU_ ukuran",
  info: "Menampilkan _START_–_END_ dari _TOTAL_ ukuran",
  infoEmpty: "Tidak ada ukuran ditampilkan",
  infoFiltered: "(disaring dari _MAX_)",
  emptyTable: "Tidak ada ukuran pada filter ini.",
  zeroRecords: "Tidak ada ukuran yang cocok. Ubah kata kunci atau filter.",
  loadingRecords: "Memuat saran pesan…",
  processing: "Memproses…",
  paginate: { first: "Pertama", last: "Terakhir", next: "Berikutnya", previous: "Sebelumnya" },
  aria: {
    orderable: "Urutkan kolom ini",
    orderableReverse: "Balik urutan kolom ini",
    orderableRemove: "Hapus urutan kolom ini",
    paginate: {
      first: "Halaman pertama",
      last: "Halaman terakhir",
      next: "Halaman berikutnya",
      previous: "Halaman sebelumnya",
      number: "",
    },
  },
};

function StatusBadge({ status }) {
  if (status === "KRITIS") return <Badge tone="danger">Kritis</Badge>;
  if (status === "MENIPIS") return <Badge tone="warning">Menipis</Badge>;
  return <Badge tone="brand">Aman</Badge>;
}

function StockBar({ current, min, status }) {
  const cur = Math.max(0, Number(current) || 0);
  const target = Math.max(1, Number(min) || 1);
  const pct = Math.min(100, Math.round((cur / target) * 100));
  const tone = status === "KRITIS" ? "bg-danger" : status === "MENIPIS" ? "bg-warning" : "bg-brand";

  return (
    <div className="flex flex-col gap-1">
      <div className="tabular flex items-baseline gap-1 whitespace-nowrap text-body-sm">
        <span className={cx("font-semibold", status === "KRITIS" ? "text-danger" : "text-fg")}>
          {formatNumber(cur)}
        </span>
        <span className="text-caption text-fg-secondary">/ min {formatNumber(min)}</span>
      </div>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cx("h-full rounded-full transition-[width] duration-300 ease-out", tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function SelectCell({ sku, label, size }) {
  const { orderMap, onUpdateItem } = useContext(ForecastOrderContext);
  const entry = orderMap[sku];
  const checked = Boolean(entry?.checked);

  return (
    <input
      type="checkbox"
      checked={checked}
      aria-label={`Sertakan ${label} ukuran ${size}`}
      onChange={(e) => onUpdateItem(sku, { checked: e.target.checked })}
      className="size-[18px] cursor-pointer rounded-sm accent-[var(--brand)]"
    />
  );
}

function OrderQtyCell({ sku, label, size, recommended, unit }) {
  const { orderMap, onUpdateItem } = useContext(ForecastOrderContext);
  const entry = orderMap[sku];
  const orderQty = entry?.orderQty ?? String(recommended ?? 0);
  const qtyNum = Number(orderQty) || 0;
  const recNum = Number(recommended) || 0;
  const qtyChanged = qtyNum !== recNum;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="inline-flex items-center gap-1.5">
        <input
          type="number"
          inputMode="numeric"
          min="0"
          value={orderQty}
          aria-label={`Jumlah pesan ${label} ukuran ${size}`}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "");
            onUpdateItem(sku, { orderQty: v, checked: Number(v) > 0 });
          }}
          className="tabular w-[72px] rounded-md border border-line bg-surface px-2.5 py-1 text-body-sm font-semibold text-brand outline-none transition-colors duration-150 focus:border-brand"
        />
        <span className="text-caption text-fg-secondary">{unit || "pcs"}</span>
      </div>
      {qtyChanged && <span className="tabular text-micro text-fg-secondary">Saran: {formatNumber(recNum)}</span>}
    </div>
  );
}

export default function ForecastTable({ items, orderMap, onUpdateItem }) {
  const tableRef = useRef(null);
  const ctxValue = useMemo(() => ({ orderMap, onUpdateItem }), [orderMap, onUpdateItem]);

  const data = useMemo(
    () =>
      items.map((r) => {
        const label = displayName(productBase(r.full_name));
        const cur = Number(r.current_stock) || 0;
        const min = Math.max(1, Number(r.min_stock) || 1);
        return {
          ...r,
          displayLabel: label,
          statusRank: STATUS_RANK[r.status] ?? 2,
          stockRatio: cur / min,
          recQtyNum: Number(r.recommended_order_qty) || 0,
        };
      }),
    [items],
  );

  const slots = useMemo(
    () => ({
      select: (_value, type, row) =>
        type === "display" ? <SelectCell sku={row.sku_code} label={row.displayLabel} size={row.size} /> : "",
      product: (_value, type, row) => {
        if (type === "display") {
          return (
            <div className="flex min-w-0 flex-col text-start">
              <span className="break-words font-semibold text-fg">
                {row.displayLabel} · Uk. {row.size}
              </span>
              <span className="tabular text-caption text-fg-secondary">
                {row.sku_code} · {row.school_level}
              </span>
            </div>
          );
        }
        if (type === "export") return `${row.displayLabel} · Uk. ${row.size} (${row.sku_code})`;
        return `${row.displayLabel} ${row.size} ${row.sku_code} ${row.school_level ?? ""}`;
      },
      status: (_value, type, row) => {
        if (type === "display") return <StatusBadge status={row.status} />;
        if (type === "export" || type === "filter") return STATUS_LABEL[row.status] ?? row.status;
        return row.statusRank;
      },
      stock: (_value, type, row) => {
        if (type === "display") {
          return <StockBar current={row.current_stock} min={row.min_stock} status={row.status} />;
        }
        if (type === "export") return `${row.current_stock} / ${row.min_stock}`;
        return row.stockRatio;
      },
      orderQty: (_value, type, row) => {
        if (type === "display") {
          return (
            <OrderQtyCell
              sku={row.sku_code}
              label={row.displayLabel}
              size={row.size}
              recommended={row.recommended_order_qty}
              unit={row.unit}
            />
          );
        }
        if (type === "export") return `${row.recQtyNum} ${row.unit || "pcs"}`;
        return row.recQtyNum;
      },
      actions: (_value, type, row) =>
        type === "display" ? (
          <Link
            to={`/stok-masuk?produk=${encodeURIComponent(row.sku_code)}`}
            aria-label={`Catat stok masuk untuk ${row.displayLabel} ukuran ${row.size}`}
            title="Buka Stok Masuk untuk ukuran ini"
            className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1 text-small font-medium text-fg transition-colors duration-150 hover:border-brand/50 hover:bg-brand-soft hover:text-brand"
          >
            <PackagePlus size={14} aria-hidden />
            Catat masuk
          </Link>
        ) : (
          ""
        ),
    }),
    [],
  );

  const exportOptions = { columns: ":visible:not(.no-export)", orthogonal: "export" };
  const fileBase = `saran-pesan-amal-mulia-${new Date().toISOString().slice(0, 10)}`;

  const options = useMemo(
    () => ({
      columns: [
        {
          name: "select",
          data: null,
          title: '<span class="sr-only">Pilih</span>',
          orderable: false,
          searchable: false,
          className: "all no-export no-colvis no-reorder",
          width: "40px",
        },
        {
          name: "product",
          data: "displayLabel",
          title: "Produk & ukuran",
          className: "all",
          responsivePriority: 1,
        },
        {
          name: "status",
          data: "statusRank",
          title: "Status",
          type: "num",
          className: "whitespace-nowrap",
          responsivePriority: 3,
          width: "100px",
        },
        {
          name: "stock",
          data: "stockRatio",
          title: "Stok / min",
          type: "num",
          className: "whitespace-nowrap",
          responsivePriority: 4,
          width: "130px",
        },
        {
          name: "orderQty",
          data: "recQtyNum",
          title: "Jumlah pesan",
          type: "num",
          className: "all whitespace-nowrap",
          responsivePriority: 2,
          width: "135px",
        },
        {
          name: "actions",
          data: null,
          title: '<span class="sr-only">Aksi</span>',
          orderable: false,
          searchable: false,
          className: "all no-export no-colvis no-reorder dt-actions",
          width: "120px",
        },
      ],
      order: [
        [2, "asc"],
        [4, "desc"],
      ],
      pageLength: 10,
      lengthMenu: [10, 25, 50, 100],
      autoWidth: false,
      responsive: true,
      fixedHeader: { header: true, headerOffset: headerOffset() },
      colReorder: { columns: ":not(.no-reorder)" },
      language,
      layout: {
        topStart: {
          buttons: [
            { extend: "csv", text: "CSV", filename: fileBase, fieldSeparator: ";", bom: true, exportOptions },
            { extend: "excel", text: "Excel", filename: fileBase, title: "Saran Pesan · Amal Mulia", exportOptions },
            { extend: "print", text: "Cetak", title: "Saran Pesan · Amal Mulia", exportOptions },
            { extend: "colvis", text: "Kolom", columns: ":not(.no-colvis)", postfixButtons: ["colvisRestore"] },
          ],
        },
        topEnd: "search",
        bottomStart: ["pageLength", "info"],
        bottomEnd: "paging",
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const syncOffset = useCallback(() => tableRef.current?.dt()?.fixedHeader.headerOffset(headerOffset()), []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    mq.addEventListener("change", syncOffset);
    return () => mq.removeEventListener("change", syncOffset);
  }, [syncOffset]);

  return (
    <ForecastOrderContext.Provider value={ctxValue}>
      <div className="dt-amal">
        <DataTable ref={tableRef} data={data} options={options} slots={slots} className="display w-full text-body-sm" />
      </div>
    </ForecastOrderContext.Provider>
  );
}
