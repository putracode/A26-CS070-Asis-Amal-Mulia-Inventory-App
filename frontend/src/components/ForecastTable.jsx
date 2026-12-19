import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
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
import StockMeter from "./StockMeter";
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

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

const badgeToneClass = {
  KRITIS: "bg-danger-bg text-danger",
  MENIPIS: "bg-warning-bg text-warning",
  AMAN: "bg-brand-soft text-brand",
};

function statusBadgeHtml(status) {
  return `<span class="inline-flex items-center whitespace-nowrap rounded-sm px-2 py-0.5 text-small font-semibold ${badgeToneClass[status] ?? "bg-muted text-fg"}">${escapeHtml(STATUS_LABEL[status] ?? status)}</span>`;
}

function stockDetailHtml(row) {
  const cur = Math.max(0, Number(row.current_stock) || 0);
  const min = Math.max(1, Number(row.min_stock) || 1);
  const unit = escapeHtml(row.unit || "pcs");
  const pct = cur <= 0 ? 0 : Math.min(100, Math.max(6, Math.round((cur / min) * 100)));
  const tone =
    row.status === "KRITIS"
      ? { bar: "bg-danger", text: "text-danger" }
      : row.status === "MENIPIS"
        ? { bar: "bg-warning", text: "text-warning" }
        : { bar: "bg-brand", text: "text-fg" };
  return `<div class="flex min-w-[150px] max-w-[240px] flex-col gap-1.5"><div class="tabular flex flex-wrap items-baseline gap-x-1"><strong class="${tone.text} text-body-sm font-semibold">${formatNumber(cur)} ${unit}</strong><span class="text-caption text-fg-secondary">/ min ${formatNumber(min)} ${unit}</span></div><span class="block h-1.5 w-full overflow-hidden rounded-full bg-muted"><span class="block h-full rounded-full ${tone.bar}" style="width:${pct}%"></span></span></div>`;
}

function actionDetailHtml(row) {
  return `<button type="button" data-open-stock-in="${escapeHtml(row.sku_code)}" class="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1 text-small font-medium text-fg transition-colors duration-150 hover:bg-subtle">Catat masuk</button>`;
}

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

function StockBar({ current, min, status, unit }) {
  return <StockMeter current={current} min={min} status={status} unit={unit} className="w-[128px]" />;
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
          className="input-number tabular w-[68px] rounded-md border border-line bg-surface px-2.5 py-1 text-body-sm font-semibold text-brand outline-none transition-colors duration-150 focus:border-brand"
        />
        <span className="text-caption text-fg-secondary">{unit || "pcs"}</span>
      </div>
      {qtyChanged && <span className="tabular text-micro text-fg-secondary">Saran: {formatNumber(recNum)}</span>}
    </div>
  );
}

export default function ForecastTable({ items, orderMap, onUpdateItem }) {
  const tableRef = useRef(null);
  const navigate = useNavigate();
  const ctxValue = useMemo(() => ({ orderMap, onUpdateItem }), [orderMap, onUpdateItem]);

  function onTableClick(e) {
    const trigger = e.target?.closest?.("[data-open-stock-in]");
    if (!trigger) return;
    const sku = trigger.getAttribute("data-open-stock-in");
    if (sku) navigate(`/stok-masuk?produk=${encodeURIComponent(sku)}`);
  }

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
          return <StockBar current={row.current_stock} min={row.min_stock} status={row.status} unit={row.unit} />;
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
          title: "Pilih",
          orderable: false,
          searchable: false,
          className: "all no-export no-colvis no-reorder",
          width: "44px",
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
          width: "150px",
        },
        {
          name: "orderQty",
          data: "recQtyNum",
          title: "Jumlah pesan",
          type: "num",
          className: "all whitespace-nowrap",
          responsivePriority: 2,
          width: "128px",
        },
        {
          name: "actions",
          data: null,
          title: "Aksi",
          orderable: false,
          searchable: false,
          className: "no-export no-colvis no-reorder dt-actions",
          responsivePriority: 5,
          width: "116px",
        },
      ],
      order: [
        [2, "asc"],
        [4, "desc"],
      ],
      pageLength: 10,
      lengthMenu: [10, 25, 50, 100],
      autoWidth: false,
      responsive: {
        details: {
          // DataTables builds child rows outside React; return plain HTML so hidden values never render as [object HTMLDivElement].
          renderer: (api, rowIdx, columns) => {
            const row = api.row(rowIdx).data() ?? {};
            const hidden = new Set(columns.filter((c) => c.hidden).map((c) => c.title));
            const rows = [];
            if (hidden.has("Status")) rows.push(["Status", statusBadgeHtml(row.status)]);
            if (hidden.has("Stok / min")) rows.push(["Stok / min", stockDetailHtml(row)]);
            if (hidden.has("Aksi")) rows.push(["Aksi", actionDetailHtml(row)]);
            if (!rows.length) return false;
            return `<dl class="flex flex-col gap-2.5 py-1">${rows
              .map(
                ([label, value]) =>
                  `<div class="flex items-start gap-3"><dt class="w-24 shrink-0 pt-0.5 text-caption font-semibold uppercase tracking-[0.04em] text-fg-secondary">${escapeHtml(label)}</dt><dd class="min-w-0 flex-1 text-body-sm text-fg">${value}</dd></div>`,
              )
              .join("")}</dl>`;
          },
        },
      },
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
      <div className="dt-amal" onClick={onTableClick}>
        <DataTable ref={tableRef} data={data} options={options} slots={slots} className="display w-full text-body-sm" />
      </div>
    </ForecastOrderContext.Provider>
  );
}
