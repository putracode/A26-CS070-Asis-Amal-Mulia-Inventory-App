import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import api from "../../services/api";
import { Card, CardHeader, PageHeader, Segmented } from "../../components/ui";
import { cx, td, th } from "../../lib/ui-helpers";
import {
  displayName,
  fetchAllProducts,
  formatNumber,
  formatRupiah,
  levelFilters,
  productBase,
} from "../../lib/inventory";

const PAGE_SIZE = 10;

const WEEK_OPTIONS = [
  { value: 4, label: "1 bulan" },
  { value: 8, label: "2 bulan" },
  { value: 12, label: "3 bulan" },
];

const METRIC_OPTIONS = [
  { value: "transactions", label: "Transaksi" },
  { value: "revenue", label: "Omzet (Rp)" },
];

const PRIORITY_FILTERS = [
  { value: "ALL", label: "Semua" },
  { value: "KRITIS", label: "Kritis" },
  { value: "MENIPIS", label: "Menipis" },
  { value: "PERLU RESTOCK", label: "Perlu restock" },
];

const shortDateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
const fullDateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

function formatShortDate(raw) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return shortDateFmt.format(d);
}

function formatFullDate(raw) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return fullDateFmt.format(d);
}

function formatCompactRp(n) {
  const val = Number(n) || 0;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (val >= 1_000) return `${Math.round(val / 1_000)} rb`;
  return String(val);
}

function exportRestockCsv(rows) {
  const headers = [
    "SKU",
    "Produk",
    "Kategori",
    "Jenjang",
    "Ukuran",
    "Prioritas",
    "Stok Sekarang",
    "Batas Minimum",
    "Prediksi Terjual",
    "Jumlah Pesan",
    "Satuan",
    "Harga Grosir (Rp)",
    "Estimasi Biaya (Rp)",
  ];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(","),
    ...rows.map((r) => {
      const orderQty = Number(r.orderQty) || 0;
      const cost = r.wholesale_price != null ? orderQty * r.wholesale_price : "";
      return [
        r.sku_code,
        displayName(productBase(r.full_name)),
        r.category,
        r.school_level,
        r.size,
        r.priority_status,
        r.current_stock,
        r.min_stock_threshold,
        r.predicted_demand_units,
        orderQty,
        r.unit || "pcs",
        r.wholesale_price ?? "",
        cost,
      ]
        .map(esc)
        .join(",");
    }),
  ];

  const today = new Date().toISOString().slice(0, 10);
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `draf-restock-amal-mulia-${today}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function PriorityBadge({ status }) {
  if (status === "KRITIS") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm border border-danger/40 bg-surface px-2 py-0.5 text-small font-semibold text-danger">
        <CircleAlert size={13} aria-hidden className="shrink-0" />
        Kritis
      </span>
    );
  }
  if (status === "MENIPIS") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm bg-warning-bg px-2 py-0.5 text-small font-semibold text-warning">
        <TriangleAlert size={13} aria-hidden className="shrink-0" />
        Menipis
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm bg-brand-soft px-2 py-0.5 text-small font-semibold text-brand">
      <Sparkles size={13} aria-hidden className="shrink-0" />
      Perlu restock
    </span>
  );
}

function WeeklyForecastChart({ forecasts, metric, onMetricChange, busy, onGenerate }) {
  const values = forecasts.map((f) =>
    metric === "revenue" ? Number(f.predicted_revenue || 0) : Number(f.predicted_transactions || 0),
  );
  const maxVal = Math.max(...values, 1);
  const peakIdx = values.length ? values.indexOf(Math.max(...values)) : -1;

  return (
    <Card aria-labelledby="proyeksi-mingguan" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="proyeksi-mingguan" title="Proyeksi penjualan mingguan" className="flex-wrap">
        <Segmented
          label="Metrik proyeksi"
          options={METRIC_OPTIONS}
          value={metric}
          onChange={onMetricChange}
          size="sm"
        />
      </CardHeader>

      {forecasts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-12 text-center">
          <Sparkles size={22} aria-hidden className="text-brand" />
          <div className="flex max-w-[44ch] flex-col gap-1">
            <p className="text-body font-semibold text-fg">Belum ada proyeksi tersimpan</p>
            <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
              Jalankan prediksi untuk menghitung perkiraan transaksi, omzet mingguan, dan daftar restock prioritas dari data stok terkini.
            </p>
          </div>
          <button type="button" onClick={onGenerate} disabled={busy} className="btn-primary">
            <RefreshCw size={15} aria-hidden className={busy ? "animate-[spin_800ms_linear_infinite]" : undefined} />
            {busy ? "Menghitung…" : "Hitung prediksi"}
          </button>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-4 p-5">
          <ol
            aria-label={
              metric === "revenue"
                ? "Proyeksi omzet per minggu"
                : "Proyeksi jumlah transaksi per minggu"
            }
            className="flex h-[250px] items-end gap-2 pt-4 sm:gap-3"
          >
            {forecasts.map((f, i) => {
              const val = values[i];
              const pct = Math.max(8, Math.round((val / maxVal) * 100));
              const isPeak = i === peakIdx && forecasts.length > 1;
              return (
                <li
                  key={f.id ?? `${f.week_start}-${i}`}
                  className="appear flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span
                    className={cx(
                      "tabular text-center text-caption font-semibold",
                      isPeak ? "text-brand" : "text-fg-secondary",
                    )}
                  >
                    <span className="sr-only">
                      Minggu {i + 1} ({formatShortDate(f.week_start)}–{formatShortDate(f.week_end)}):{" "}
                    </span>
                    {metric === "revenue" ? formatCompactRp(val) : formatNumber(val)}
                  </span>
                  <div className="flex w-full flex-1 items-end">
                    <span
                      aria-hidden
                      className={cx(
                        "w-full rounded-t-sm transition-[height] duration-200 ease-out",
                        isPeak ? "bg-brand-strong" : "bg-brand-accent",
                      )}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className={cx("tabular text-center text-caption", isPeak ? "font-bold text-fg" : "text-fg-secondary")}>
                    M{i + 1}
                  </span>
                </li>
              );
            })}
          </ol>

          <ul className="grid grid-cols-1 gap-2 border-t border-line pt-3.5 sm:grid-cols-2">
            {forecasts.map((f, i) => (
              <li
                key={`detail-${f.id ?? f.week_start}-${i}`}
                className="flex items-center justify-between gap-2 rounded-md bg-subtle px-3 py-2 text-small"
              >
                <div className="flex min-w-0 flex-col gap-0.5 text-start">
                  <span className="tabular font-semibold text-fg">
                    M{i + 1} · {formatShortDate(f.week_start)} – {formatShortDate(f.week_end)}
                  </span>
                  <span className="text-caption text-fg-secondary">{f.season_phase || "Bulan Reguler"}</span>
                </div>
                <div className="tabular shrink-0 text-end">
                  <p className="font-semibold text-fg">{formatNumber(f.predicted_transactions)} trx</p>
                  <p className="text-caption text-fg-secondary">{formatRupiah(f.predicted_revenue)}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export default function Forecast() {
  const [weeksAhead, setWeeksAhead] = useState(4);
  const [schoolLevel, setSchoolLevel] = useState("Semua");
  const [category, setCategory] = useState("Semua");
  const [categories, setCategories] = useState([]);

  const [forecasts, setForecasts] = useState([]);
  const [restockPlan, setRestockPlan] = useState([]);
  const [summary, setSummary] = useState(null);
  const [metric, setMetric] = useState("transactions");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [initialLoading, setInitialLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [serviceError, setServiceError] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchAllProducts().catch(() => []),
      api.get("/forecasts", { params: { limit: 12 } }).catch(() => ({ data: { data: [] } })),
    ]).then(([prods, fcstRes]) => {
      if (!alive) return;
      const uniqueCats = [...new Set(prods.map((p) => p.category).filter(Boolean))].sort();
      setCategories(uniqueCats);

      const savedRows = fcstRes?.data?.data ?? [];
      if (savedRows.length) {
        // Group latest generation batch (same generated_at timestamp)
        const latestTs = savedRows[0].generated_at;
        const latestBatch = savedRows
          .filter((r) => r.generated_at === latestTs)
          .sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)));
        setForecasts(latestBatch);
        setSummary({
          totalPredictedTransactions: latestBatch.reduce((s, r) => s + Number(r.predicted_transactions || 0), 0),
          totalPredictedRevenue: latestBatch.reduce((s, r) => s + Number(r.predicted_revenue || 0), 0),
        });
      }
      setInitialLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const runForecast = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setServiceError("");
    try {
      const payload = {
        weeksAhead: Number(weeksAhead),
        schoolLevel: schoolLevel === "Semua" ? null : schoolLevel,
        category: category === "Semua" ? null : category,
      };
      const { data } = await api.post("/forecasts/generate", payload);
      const res = data?.data ?? {};
      const nextForecasts = res.forecasts ?? [];
      const nextRestock = (res.restockRecommendations ?? []).map((item) => ({
        ...item,
        checked: item.priority_status === "KRITIS" || item.priority_status === "MENIPIS",
        orderQty: String(item.recommended_restock_qty ?? 0),
      }));

      setForecasts(nextForecasts);
      setRestockPlan(nextRestock);
      setSummary(res.summary ?? null);
      setPriorityFilter("ALL");
      setPage(1);
      const periodLabel = WEEK_OPTIONS.find((w) => w.value === Number(weeksAhead))?.label ?? `${weeksAhead} minggu`;
      toast.success(`Prediksi ${periodLabel} diperbarui.`);
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.message;
      setServiceError(
        status === 401
          ? "Sesi berakhir. Masuk ulang untuk menjalankan prediksi."
          : msg
            ? `${msg}. Pastikan layanan AI di port 8000 aktif lalu coba lagi.`
            : "Layanan prediksi AI belum aktif. Jalankan ai-service di port 8000 lalu klik Hitung prediksi.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, weeksAhead, schoolLevel, category]);

  const filteredPlan = useMemo(() => {
    if (priorityFilter === "ALL") return restockPlan;
    return restockPlan.filter((item) => item.priority_status === priorityFilter);
  }, [restockPlan, priorityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPlan.length / PAGE_SIZE));
  const pagedPlan = filteredPlan.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rangeStart = filteredPlan.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, filteredPlan.length);

  const selectedPlan = useMemo(() => restockPlan.filter((item) => item.checked), [restockPlan]);
  const selectedUnits = selectedPlan.reduce((sum, item) => sum + (Number(item.orderQty) || 0), 0);
  const selectedCost = selectedPlan.reduce(
    (sum, item) => sum + (Number(item.orderQty) || 0) * (Number(item.wholesale_price) || 0),
    0,
  );

  const allFilteredChecked =
    filteredPlan.length > 0 && filteredPlan.every((item) => item.checked);

  function toggleAllFiltered(checked) {
    const ids = new Set(filteredPlan.map((i) => i.sku_code));
    setRestockPlan((list) =>
      list.map((item) => (ids.has(item.sku_code) ? { ...item, checked } : item)),
    );
  }

  function updateItem(skuCode, patch) {
    setRestockPlan((list) =>
      list.map((item) => (item.sku_code === skuCode ? { ...item, ...patch } : item)),
    );
  }

  const dateRangeLabel =
    forecasts.length > 0
      ? `${formatFullDate(forecasts[0].week_start)} – ${formatFullDate(forecasts[forecasts.length - 1].week_end)}`
      : "Belum dihitung";

  return (
    <>
      <PageHeader pretitle="Prediksi mingguan · Data stok & penjualan" title="Prediksi & Restock">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="rentang-prediksi" className="eyebrow tracking-[0.045em]">
              Rentang
            </label>
            <div className="relative">
              <select
                id="rentang-prediksi"
                value={weeksAhead}
                onChange={(e) => setWeeksAhead(Number(e.target.value))}
                className="input w-full appearance-none py-2 pe-9 ps-3 text-base font-medium text-fg sm:w-[190px] sm:text-body-sm"
              >
                {WEEK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Calendar
                size={15}
                aria-hidden
                className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-fg-secondary"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="jenjang-prediksi" className="eyebrow tracking-[0.045em]">
              Jenjang
            </label>
            <div className="relative">
              <select
                id="jenjang-prediksi"
                value={schoolLevel}
                onChange={(e) => setSchoolLevel(e.target.value)}
                className="input w-full appearance-none py-2 pe-8 ps-3 text-base font-medium text-fg sm:w-[140px] sm:text-body-sm"
              >
                {levelFilters.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl === "Semua" ? "Semua jenjang" : lvl}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                aria-hidden
                className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-fg-secondary"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="kategori-prediksi" className="eyebrow tracking-[0.045em]">
              Kategori
            </label>
            <div className="relative">
              <select
                id="kategori-prediksi"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="input w-full appearance-none py-2 pe-8 ps-3 text-base font-medium text-fg sm:w-[200px] sm:text-body-sm"
              >
                <option value="Semua">Semua kategori</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                aria-hidden
                className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-fg-secondary"
              />
            </div>
          </div>

          <button type="button" onClick={runForecast} aria-busy={busy} className="btn-primary py-[9px]">
            {busy ? (
              <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite]" />
            ) : (
              <RefreshCw size={15} aria-hidden />
            )}
            {busy ? "Menghitung…" : "Hitung prediksi"}
          </button>
        </div>
      </PageHeader>

      <div role="status" aria-live="polite">
        {serviceError && (
          <div className="appear flex items-start gap-3 rounded-md border border-danger bg-surface px-4 py-3 text-start">
            <TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-danger" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-body-sm font-semibold text-danger">Prediksi belum dapat dijalankan</p>
              <p className="text-pretty text-body-sm text-fg">{serviceError}</p>
            </div>
          </div>
        )}
      </div>

      {initialLoading ? (
        <Card className="flex items-center justify-center gap-2 px-5 py-12 text-body-sm text-fg-secondary">
          <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] text-brand" />
          Memuat data prediksi…
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-4 xl:flex-row">
            <WeeklyForecastChart
              forecasts={forecasts}
              metric={metric}
              onMetricChange={setMetric}
              busy={busy}
              onGenerate={runForecast}
            />

            <section
              aria-labelledby="rekomendasi"
              className="on-dark flex flex-col gap-4 rounded-md bg-brand-strong p-[22px] text-start text-fg-on-brand xl:w-[380px] xl:shrink-0"
            >
              <h2 id="rekomendasi" className="text-caption font-semibold uppercase tracking-[0.064em] text-brand-accent">
                Ringkasan &amp; rekomendasi restock
              </h2>
              <div className="flex flex-col gap-0.5">
                <p className="tabular text-display font-bold tracking-[-0.028em]">
                  {restockPlan.length > 0 ? `+${formatNumber(selectedUnits)} pcs` : "—"}
                </p>
                <p className="text-body-sm text-brand-tint">
                  {restockPlan.length > 0
                    ? `${formatNumber(selectedPlan.length)} dari ${formatNumber(restockPlan.length)} SKU dipilih untuk dipesan`
                    : "Klik Hitung prediksi untuk membuat daftar restock"}
                </p>
              </div>
              <dl className="flex flex-col">
                <div className="flex border-b border-white/15 py-[9px] text-body-sm">
                  <dt className="flex-1 text-brand-tint">Periode</dt>
                  <dd className="tabular font-semibold">{dateRangeLabel}</dd>
                </div>
                <div className="flex border-b border-white/15 py-[9px] text-body-sm">
                  <dt className="flex-1 text-brand-tint">Perkiraan transaksi</dt>
                  <dd className="tabular font-semibold">
                    {summary ? `${formatNumber(summary.totalPredictedTransactions)} trx` : "—"}
                  </dd>
                </div>
                <div className="flex border-b border-white/15 py-[9px] text-body-sm">
                  <dt className="flex-1 text-brand-tint">Perkiraan omzet</dt>
                  <dd className="tabular font-semibold">
                    {summary ? formatRupiah(summary.totalPredictedRevenue) : "—"}
                  </dd>
                </div>
                <div className="flex border-b border-white/15 py-[9px] text-body-sm">
                  <dt className="flex-1 text-brand-tint">Estimasi modal restock</dt>
                  <dd className="tabular font-semibold">
                    {restockPlan.length > 0 ? formatRupiah(selectedCost) : "—"}
                  </dd>
                </div>
              </dl>
              <div className="flex-1" />
              <button
                type="button"
                disabled={selectedPlan.length === 0}
                className="btn on-dark w-full bg-surface py-2.5 text-brand-strong disabled:opacity-50"
                onClick={() => {
                  exportRestockCsv(selectedPlan);
                  toast.success(`Draf restock (${formatNumber(selectedPlan.length)} SKU) diunduh.`);
                }}
              >
                <Download size={16} aria-hidden />
                Unduh draf restock (CSV)
              </button>
            </section>
          </div>

          <Card aria-labelledby="rencana-restock" className="flex flex-col overflow-hidden">
            <CardHeader id="rencana-restock" title="Rencana restock per SKU" className="flex-wrap">
              <Segmented
                label="Filter prioritas restock"
                options={PRIORITY_FILTERS}
                value={priorityFilter}
                onChange={(val) => {
                  setPriorityFilter(val);
                  setPage(1);
                }}
                size="sm"
              />
            </CardHeader>

            {restockPlan.length === 0 ? (
              <div className="flex flex-col items-start gap-1 px-5 py-8 text-start">
                <p className="text-body-sm font-semibold text-fg">Belum ada daftar restock aktif</p>
                <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
                  Klik tombol <strong>Hitung prediksi</strong> di kanan atas untuk menghitung kebutuhan restock per SKU berdasarkan stok terkini dan proyeksi penjualan.
                </p>
              </div>
            ) : (
              <>
                <div className="relative overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-body-sm">
                    <thead className="bg-subtle">
                      <tr>
                        <th scope="col" className={cx(th, "w-10")}>
                          <input
                            type="checkbox"
                            checked={allFilteredChecked}
                            aria-label="Pilih semua SKU pada filter ini"
                            onChange={(e) => toggleAllFiltered(e.target.checked)}
                            className="size-[18px] rounded-sm accent-[var(--brand)]"
                          />
                        </th>
                        <th scope="col" className={th}>
                          Produk &amp; ukuran
                        </th>
                        <th scope="col" className={cx(th, "w-[130px]")}>
                          Prioritas
                        </th>
                        <th scope="col" className={cx(th, "w-[116px]")}>
                          Stok / Min
                        </th>
                        <th scope="col" className={cx(th, "w-[116px]")}>
                          Prediksi terjual
                        </th>
                        <th scope="col" className={cx(th, "w-[118px]")}>
                          Jumlah pesan
                        </th>
                        <th scope="col" className={cx(th, "w-[132px] text-end")}>
                          Estimasi biaya
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedPlan.length === 0 ? (
                        <tr className="border-t border-line">
                          <td colSpan={7} className="px-5 py-8 text-center text-fg-secondary">
                            Tidak ada SKU dengan prioritas ini.
                          </td>
                        </tr>
                      ) : (
                        pagedPlan.map((item) => {
                          const orderQty = Number(item.orderQty) || 0;
                          const rowCost =
                            item.wholesale_price != null ? orderQty * item.wholesale_price : null;
                          const label = displayName(productBase(item.full_name));

                          return (
                            <tr key={item.sku_code} className="row-hover border-t border-line">
                              <td className={cx(td, "!py-2.5")}>
                                <input
                                  type="checkbox"
                                  checked={item.checked}
                                  aria-label={`Sertakan ${label} ukuran ${item.size}`}
                                  onChange={(e) => updateItem(item.sku_code, { checked: e.target.checked })}
                                  className="size-[18px] rounded-sm accent-[var(--brand)]"
                                />
                              </td>
                              <td className={cx(td, "!py-2.5 text-start")}>
                                <div className="flex items-start gap-1.5">
                                  <div className="min-w-0 flex-1">
                                    <p className="break-words font-semibold text-fg">
                                      {label} · Uk. {item.size}
                                    </p>
                                    <p className="tabular text-caption text-fg-secondary">
                                      {item.sku_code} · {item.school_level}
                                    </p>
                                  </div>
                                  <Link
                                    to={`/stok-masuk?produk=${encodeURIComponent(item.sku_code)}`}
                                    aria-label={`Catat stok masuk untuk ${label} ukuran ${item.size}`}
                                    className="link-hover grid size-7 shrink-0 place-items-center rounded-sm text-brand"
                                  >
                                    <ArrowUpRight size={15} aria-hidden />
                                  </Link>
                                </div>
                              </td>
                              <td className={cx(td, "!py-2.5")}>
                                <PriorityBadge status={item.priority_status} />
                              </td>
                              <td className={cx(td, "tabular whitespace-nowrap !py-2.5 text-fg")}>
                                <span className={item.priority_status === "KRITIS" ? "font-semibold text-danger" : ""}>
                                  {formatNumber(item.current_stock)}
                                </span>
                                <span className="text-fg-secondary"> / {formatNumber(item.min_stock_threshold)}</span>
                              </td>
                              <td className={cx(td, "tabular whitespace-nowrap !py-2.5 text-fg")}>
                                {formatNumber(item.predicted_demand_units)} {item.unit || "pcs"}
                              </td>
                              <td className={cx(td, "!py-2.5")}>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min="0"
                                  value={item.orderQty}
                                  aria-label={`Jumlah pesan ${label} ukuran ${item.size}`}
                                  onChange={(e) =>
                                    updateItem(item.sku_code, {
                                      orderQty: e.target.value.replace(/\D/g, ""),
                                      checked: Number(e.target.value) > 0,
                                    })
                                  }
                                  className="tabular w-20 rounded-sm border border-line bg-surface px-2 py-1 text-base font-bold text-brand sm:text-body-sm"
                                />
                              </td>
                              <td className={cx(td, "tabular whitespace-nowrap !py-2.5 text-end font-semibold text-fg")}>
                                {rowCost != null ? formatRupiah(rowCost) : "—"}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {filteredPlan.length > PAGE_SIZE && (
                  <nav
                    aria-label="Navigasi halaman rencana restock"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-subtle px-5 py-3"
                  >
                    <p className="tabular text-small text-fg-secondary">
                      Menampilkan {formatNumber(rangeStart)}–{formatNumber(rangeEnd)} dari{" "}
                      {formatNumber(filteredPlan.length)} SKU
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="btn-secondary min-h-[34px] gap-1 px-2.5 py-1 text-small disabled:opacity-45"
                      >
                        <ChevronLeft size={15} aria-hidden />
                        Sebelumnya
                      </button>
                      <span className="tabular px-2 text-small font-medium text-fg">
                        Hal. {formatNumber(page)} / {formatNumber(totalPages)}
                      </span>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="btn-secondary min-h-[34px] gap-1 px-2.5 py-1 text-small disabled:opacity-45"
                      >
                        Berikutnya
                        <ChevronRight size={15} aria-hidden />
                      </button>
                    </div>
                  </nav>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}
