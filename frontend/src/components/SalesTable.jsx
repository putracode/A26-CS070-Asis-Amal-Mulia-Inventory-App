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
import { formatNumber, formatRupiah } from "../lib/inventory";

DT.Buttons.jszip(JSZip);
const { use: registerDataTable } = DataTable;
registerDataTable(DT);

const dateFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatDate(raw) {
  if (!raw) return "—";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? String(raw) : dateFmt.format(d);
}

const headerOffset = () => document.querySelector("header")?.offsetHeight ?? 0;

const language = {
  decimal: ",",
  thousands: ".",
  search: "Cari",
  searchPlaceholder: "No. nota, barang, pembeli…",
  lengthMenu: "Tampilkan _MENU_ nota",
  info: "Menampilkan _START_–_END_ dari _TOTAL_ nota",
  infoEmpty: "Tidak ada nota ditampilkan",
  infoFiltered: "(disaring dari _MAX_)",
  emptyTable: "Belum ada transaksi pada rentang ini.",
  zeroRecords: "Tidak ada nota yang cocok. Ubah kata kunci atau filter.",
  loadingRecords: "Memuat penjualan…",
  processing: "Memproses…",
  paginate: { first: "Pertama", last: "Terakhir", next: "Berikutnya", previous: "Sebelumnya" },
  aria: {
    orderable: "Urutkan kolom ini",
    orderableReverse: "Balik urutan kolom ini",
    orderableRemove: "Hapus urutan kolom ini",
    paginate: { first: "Halaman pertama", last: "Halaman terakhir", next: "Halaman berikutnya", previous: "Halaman sebelumnya", number: "" },
  },
};

export default function SalesTable({ transactions, onSelectDetail }) {
  const tableRef = useRef(null);

  const data = useMemo(
    () =>
      transactions.map((t) => ({
        ...t,
        dateSort: t.transaction_date ? new Date(t.transaction_date).getTime() : 0,
        qtyNum: Number(t.total_qty) || 0,
        amountNum: Number(t.total_amount) || 0,
      })),
    [transactions],
  );

  const slots = useMemo(
    () => ({
      code: (value, type, row) => {
        if (type === "display")
          return (
            <button
              type="button"
              onClick={() => onSelectDetail(row.id)}
              className="link-hover font-mono text-small font-semibold text-brand"
            >
              {value}
            </button>
          );
        return value;
      },
      date: (value, type, row) => (type === "display" || type === "export" ? formatDate(row.transaction_date) : value),
      items: (value, type, row) => {
        const titleText = row.items_summary || `${formatNumber(row.qtyNum)} pcs`;
        const isPartner = row.customer_code && row.customer_code !== "UMUM";
        if (type === "display") {
          return (
            <div className="flex min-w-0 flex-col gap-0.5 text-start">
              <span className="line-clamp-1 font-medium text-fg">{titleText}</span>
              <span className="flex flex-wrap items-center gap-1.5 text-caption text-fg-secondary">
                {isPartner ? <Badge tone="brand">{row.customer_code}</Badge> : <span>Pembeli umum</span>}
                <span>
                  · {row.recorded_by}
                  {row.notes ? ` · ${row.notes}` : ""}
                </span>
              </span>
            </div>
          );
        }
        return `${titleText} ${row.customer_code || "UMUM"} ${row.recorded_by || ""} ${row.notes || ""}`;
      },
      qty: (value, type) => (type === "display" || type === "export" ? `${formatNumber(value)} pcs` : value),
      payment: (value) => value || "—",
      total: (value, type, row) => {
        if (type === "display") {
          return (
            <span className="inline-flex items-center justify-end gap-1.5 font-semibold text-fg">
              {row.has_wholesale && <span className="text-caption font-semibold text-brand">Grosir</span>}
              <span>{formatRupiah(value)}</span>
            </span>
          );
        }
        if (type === "export") return formatRupiah(value);
        return value;
      },
      actions: (_value, type, row) =>
        type === "display" ? (
          <button
            type="button"
            onClick={() => onSelectDetail(row.id)}
            className="min-h-[34px] rounded-md border border-line bg-surface px-3 py-1 text-small font-medium text-fg hover:bg-subtle"
          >
            Detail
          </button>
        ) : (
          ""
        ),
    }),
    [onSelectDetail],
  );

  const exportOptions = { columns: ":visible:not(.no-export)", orthogonal: "export" };
  const fileBase = `penjualan-amal-mulia-${new Date().toISOString().slice(0, 10)}`;

  const options = useMemo(
    () => ({
      columns: [
        { name: "code", data: "transaction_code", title: "No. nota", className: "all tabular whitespace-nowrap", responsivePriority: 1 },
        { name: "date", data: "dateSort", title: "Tanggal", type: "num", className: "tabular whitespace-nowrap", responsivePriority: 4 },
        { name: "items", data: "items_summary", title: "Barang & pembeli", responsivePriority: 3 },
        { name: "qty", data: "qtyNum", title: "Qty", type: "num", className: "tabular whitespace-nowrap", responsivePriority: 5 },
        { name: "payment", data: "payment_method", title: "Bayar", className: "whitespace-nowrap", responsivePriority: 6 },
        { name: "total", data: "amountNum", title: "Total", type: "num", className: "tabular whitespace-nowrap", responsivePriority: 2 },
        {
          name: "actions",
          data: null,
          title: '<span class="sr-only">Aksi</span>',
          orderable: false,
          searchable: false,
          className: "all no-export no-colvis no-reorder dt-actions",
          width: "76px",
        },
      ],
      order: [[1, "desc"]],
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
            { extend: "excel", text: "Excel", filename: fileBase, title: "Penjualan · Amal Mulia", exportOptions },
            { extend: "print", text: "Cetak", title: "Penjualan · Amal Mulia", exportOptions },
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
    <div className="dt-amal">
      <DataTable ref={tableRef} data={data} options={options} slots={slots} className="display w-full text-body-sm" />
    </div>
  );
}
