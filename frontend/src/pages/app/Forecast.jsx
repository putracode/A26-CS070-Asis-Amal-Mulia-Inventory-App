import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  CalendarClock,
  Download,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import api from "../../services/api";
import { Card, CardHeader, PageHeader } from "../../components/ui";
import ForecastTable from "../../components/ForecastTable";
import { cx } from "../../lib/ui-helpers";
import {
  announceStockChange,
  compactRupiah,
  displayName,
  formatNumber,
  formatRupiah,
  productBase,
  formatUnits,
  sumByUnit,
  unitBreakdown,
} from "../../lib/inventory";

const WEEKS_AHEAD = 4;

const shortDateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
const fullDateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatDate(raw, fmt = shortDateFmt) {
  if (!raw) return "—";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? String(raw) : fmt.format(d);
}

function buildOrderMap(recs) {
  const map = {};
  for (const r of recs ?? []) {
    map[r.sku_code] = {
      checked: r.recommended_order_qty > 0,
      orderQty: String(r.recommended_order_qty ?? 0),
    };
  }
  return map;
}

function exportOrderCsv(rows) {
  const headers = [
    "SKU",
    "Produk",
    "Kategori",
    "Jenjang",
    "Ukuran",
    "Status",
    "Stok sekarang",
    "Stok minimum",
    "Stok sampai (order-up-to)",
    "Jumlah pesan",
    "Satuan",
  ];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(","),
    ...rows.map((r) => {
      const qty = Number(r.orderQty) || 0;
      return [
        r.sku_code,
        displayName(productBase(r.full_name)),
        r.category,
        r.school_level,
        r.size,
        r.status,
        r.current_stock,
        r.min_stock,
        r.order_up_to,
        qty,
        r.unit || "pcs",
      ]
        .map(esc)
        .join(",");
    }),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: `draf-pesanan-amal-mulia-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function MonthlyForecast({ forecasts, summary, periodLabel, busy, onGenerate }) {
  // Minggu teramai hanya disebut bila jelas lebih ramai dari rata-rata (>= 1,3x); angka per minggu
  // sendiri tidak ditampilkan karena akurasinya jauh di bawah total sebulan.
  const values = forecasts.map((f) => Number(f.predicted_units || 0));
  const mean = values.length ? values.reduce((x, y) => x + y, 0) / values.length : 0;
  const peakIdx = values.length > 1 ? values.indexOf(Math.max(...values)) : -1;
  const peak =
    peakIdx >= 0 && values[peakIdx] >= 1.3 * mean
      ? {
          ...forecasts[peakIdx],
          units: values[peakIdx],
          phase: forecasts[peakIdx].season_phase !== "Reguler" ? forecasts[peakIdx].season_phase : null,
        }
      : null;
  const revenue = Number(summary?.totalPredictedRevenue) || 0;

  const stats = [
    { label: "Terjual (pembeli umum)", value: formatNumber(summary?.totalPredictedUnits), unit: "unit" },
    { label: "Nota (semua pembeli)", value: formatNumber(summary?.totalPredictedTransactions), unit: "nota" },
    { label: "Omzet (pembeli umum)", value: compactRupiah(revenue), unit: null, detail: formatRupiah(revenue) },
  ];

  return (
    <Card aria-labelledby="perkiraan-bulanan" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="perkiraan-bulanan" title="Perkiraan penjualan 1 bulan ke depan" className="flex-wrap">
        {forecasts.length > 0 && <span className="tabular text-body-sm text-fg-secondary">{periodLabel}</span>}
      </CardHeader>

      {forecasts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-12 text-center">
          <TrendingUp size={22} aria-hidden className="text-brand" />
          <div className="flex max-w-[46ch] flex-col gap-1">
            <p className="text-body font-semibold text-fg">Belum ada prediksi</p>
            <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
              Buat prediksi untuk memperkirakan penjualan sebulan ke depan dan menghitung stok minimum setiap ukuran dari histori penjualan.
            </p>
          </div>
          <button type="button" onClick={onGenerate} disabled={busy} className="btn-primary">
            <RefreshCw
              size={15}
              aria-hidden
              className={busy ? "animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" : undefined}
            />
            {busy ? "Menghitung…" : "Buat prediksi"}
          </button>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-5 p-5">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {stats.map((s) => (
              <div
                key={s.label}
                className="flex flex-col gap-1.5 rounded-lg border border-line/70 bg-subtle px-4 py-3.5 text-start"
              >
                <dt className="text-caption font-medium text-fg-secondary">{s.label}</dt>
                <dd className="flex flex-col gap-0.5">
                  <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">
                    {s.value}
                    {s.unit && <span className="ms-1.5 text-body-sm font-semibold text-fg-secondary">{s.unit}</span>}
                  </span>
                  {s.detail && <span className="tabular text-caption text-fg-secondary">{s.detail}</span>}
                </dd>
              </div>
            ))}
          </dl>

          {peak && (
            <p className="flex items-start gap-2.5 rounded-lg border border-brand/25 bg-brand-soft/60 px-4 py-3 text-start text-body-sm text-fg">
              <CalendarClock size={17} aria-hidden className="mt-0.5 shrink-0 text-brand" />
              <span className="text-pretty">
                Paling ramai sekitar{" "}
                <strong className="tabular">
                  {formatDate(peak.week_start)} – {formatDate(peak.week_end)}
                </strong>
                {peak.phase ? ` (${peak.phase.toLowerCase()})` : ""}, kira-kira {formatNumber(peak.units)} dari{" "}
                {formatUnits(summary?.totalPredictedUnits)}. Pastikan barang sudah datang sebelum{" "}
                {formatDate(peak.week_start)}.
              </span>
            </p>
          )}

          <p className="mt-auto text-pretty text-caption text-fg-secondary">
            Total untuk 4 minggu ke depan. Unit dan omzet hanya dari pembeli umum; pesanan mitra (sekolah dan pengecer) tidak termasuk.
          </p>
        </div>
      )}
    </Card>
  );
}

export default function Forecast() {
  const [run, setRun] = useState(null);
  const [plan, setPlan] = useState([]);
  const [orderMap, setOrderMap] = useState({});
  const [statusFilter, setStatusFilter] = useState("ORDER");
  const [levelFilter, setLevelFilter] = useState("ALL");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [serviceError, setServiceError] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .get("/forecasts/latest")
      .then(({ data }) => {
        if (!alive) return;
        const recs = data.data?.stockRecommendations ?? [];
        setRun(data.data);
        setPlan(recs);
        setOrderMap(buildOrderMap(recs));
      })
      .catch(() => alive && setServiceError("Hasil prediksi terakhir belum bisa dimuat. Periksa koneksi ke server."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const runForecast = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setServiceError("");
    try {
      const { data } = await api.post("/forecasts/generate", { weeksAhead: WEEKS_AHEAD });
      const recs = data.data?.stockRecommendations ?? [];
      setRun(data.data);
      setPlan(recs);
      setOrderMap(buildOrderMap(recs));
      setStatusFilter("ORDER");
      setLevelFilter("ALL");
      announceStockChange();
      toast.success("Prediksi 1 bulan ke depan dan stok minimum diperbarui.");
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.message;
      setServiceError(
        status === 401
          ? "Sesi berakhir. Masuk ulang untuk membuat prediksi."
          : status === 422
            ? `${msg}.`
            : msg
              ? `${msg}. Pastikan layanan AI aktif lalu coba lagi.`
              : "Layanan prediksi AI belum aktif. Jalankan ai-service lalu klik Buat prediksi.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const forecasts = run?.forecasts ?? [];
  const summary = run?.summary;

  const schoolLevels = useMemo(() => {
    const set = new Set();
    for (const r of plan) {
      if (r.school_level) set.add(r.school_level);
    }
    return Array.from(set).sort();
  }, [plan]);

  const statusCounts = useMemo(() => {
    let order = 0;
    let kritis = 0;
    let menipis = 0;
    for (const r of plan) {
      if (r.recommended_order_qty > 0) order += 1;
      if (r.status === "KRITIS") kritis += 1;
      if (r.status === "MENIPIS") menipis += 1;
    }
    return { ORDER: order, KRITIS: kritis, MENIPIS: menipis, ALL: plan.length };
  }, [plan]);

  const filteredPlan = useMemo(
    () =>
      plan.filter((r) => {
        if (statusFilter === "ORDER" && !(r.recommended_order_qty > 0)) return false;
        if ((statusFilter === "KRITIS" || statusFilter === "MENIPIS") && r.status !== statusFilter) return false;
        if (levelFilter !== "ALL" && r.school_level !== levelFilter) return false;
        return true;
      }),
    [plan, statusFilter, levelFilter],
  );

  const selected = useMemo(
    () =>
      plan
        .map((r) => ({
          ...r,
          checked: Boolean(orderMap[r.sku_code]?.checked),
          orderQty: orderMap[r.sku_code]?.orderQty ?? String(r.recommended_order_qty ?? 0),
        }))
        .filter((r) => r.checked && Number(r.orderQty) > 0),
    [plan, orderMap],
  );

  const selectedUnits = selected.reduce((s, r) => s + (Number(r.orderQty) || 0), 0);
  const selectedSplit = unitBreakdown(sumByUnit(selected, (r) => r.orderQty));
  const allFilteredChecked =
    filteredPlan.length > 0 && filteredPlan.every((r) => Boolean(orderMap[r.sku_code]?.checked));

  const isEdited = useMemo(
    () =>
      plan.some((r) => {
        const entry = orderMap[r.sku_code];
        if (!entry) return false;
        return (
          entry.checked !== (r.recommended_order_qty > 0) ||
          Number(entry.orderQty || 0) !== Number(r.recommended_order_qty ?? 0)
        );
      }),
    [plan, orderMap],
  );

  const handleUpdateItem = useCallback((sku, patch) => {
    setOrderMap((prev) => ({
      ...prev,
      [sku]: { ...prev[sku], ...patch },
    }));
  }, []);

  function toggleAllFiltered(checked) {
    setOrderMap((prev) => {
      const next = { ...prev };
      for (const r of filteredPlan) {
        next[r.sku_code] = { ...next[r.sku_code], checked };
      }
      return next;
    });
  }

  function resetPlanToRecommended() {
    setOrderMap(buildOrderMap(plan));
    toast.success("Jumlah pesan dikembalikan ke saran sistem.");
  }

  const dateRangeLabel = forecasts.length
    ? `${formatDate(forecasts[0].week_start, fullDateFmt)} – ${formatDate(forecasts.at(-1).week_end, fullDateFmt)}`
    : "Belum dihitung";

  const statusTabs = [
    { value: "ORDER", label: "Perlu dipesan", count: statusCounts.ORDER },
    { value: "KRITIS", label: "Kritis", count: statusCounts.KRITIS },
    { value: "MENIPIS", label: "Menipis", count: statusCounts.MENIPIS },
    { value: "ALL", label: "Semua", count: statusCounts.ALL },
  ];

  return (
    <>
      <PageHeader
        pretitle="Analisis · Dihitung dari histori penjualan pembeli umum"
        title="Prediksi & Restock"
        description="Hitung perkiraan penjualan dan stok minimum 1 bulan ke depan, lalu unduh draf pesanan."
      >
        <div className="flex flex-wrap items-end gap-2.5">
          <button type="button" onClick={runForecast} disabled={busy} aria-busy={busy} className="btn-primary">
            {busy ? (
              <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
            ) : (
              <RefreshCw size={15} aria-hidden />
            )}
            {busy ? "Menghitung…" : "Buat prediksi"}
          </button>
        </div>
      </PageHeader>

      <div role="status" aria-live="polite">
        {serviceError && (
          <div className="appear flex items-start gap-3 rounded-lg border border-danger/50 bg-danger-bg/40 px-4 py-3 text-start">
            <TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-danger" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-body-sm font-semibold text-danger">Prediksi belum dapat dijalankan</p>
              <p className="text-pretty text-body-sm text-fg">{serviceError}</p>
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <Card className="flex items-center justify-center gap-2 px-5 py-12 text-body-sm text-fg-secondary">
          <LoaderCircle
            size={16}
            aria-hidden
            className="animate-[spin_800ms_linear_infinite] text-brand motion-reduce:animate-none"
          />
          Memuat hasil prediksi…
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-4 xl:flex-row">
            <MonthlyForecast
              forecasts={forecasts}
              summary={summary}
              periodLabel={dateRangeLabel}
              busy={busy}
              onGenerate={runForecast}
            />

            <section
              aria-labelledby="ringkasan-pesanan"
              className="on-dark flex flex-col gap-4 rounded-xl bg-brand-strong p-[22px] text-start text-fg-on-brand xl:w-[380px] xl:shrink-0"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="ringkasan-pesanan"
                  className="text-caption font-semibold uppercase tracking-[0.064em] text-brand-accent"
                >
                  Ringkasan &amp; draf pesanan
                </h2>
                {isEdited && (
                  <button
                    type="button"
                    onClick={resetPlanToRecommended}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-micro font-medium text-brand-tint transition-colors duration-150 hover:bg-white/10 hover:text-fg-on-brand"
                  >
                    <RotateCcw size={12} aria-hidden />
                    Reset saran
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-0.5">
                <p className="tabular text-display font-bold tracking-[-0.028em]">
                  {plan.length > 0 ? `+${formatUnits(selectedUnits)}` : "—"}
                </p>
                <p className="text-body-sm text-brand-tint">
                  {plan.length > 0
                    ? `${formatNumber(selected.length)} ukuran dipilih untuk dipesan${selectedSplit ? ` · ${selectedSplit}` : ""}`
                    : "Klik Buat prediksi untuk menghitung stok minimum"}
                </p>
              </div>

              <dl className="flex flex-col">
                {[
                  [
                    "Dibuat",
                    run ? `${formatDate(run.generatedAt, dateTimeFmt)} · data s/d ${formatDate(run.dataUntil)}` : "—",
                  ],
                  [
                    "Kritis / menipis",
                    summary ? `${formatNumber(summary.kritisCount)} / ${formatNumber(summary.menipisCount)} ukuran` : "—",
                  ],
                ].map(([dt, dd]) => (
                  <div key={dt} className="flex gap-3 border-b border-white/15 py-[9px] text-body-sm last:border-b-0">
                    <dt className="flex-1 text-brand-tint">{dt}</dt>
                    <dd className="tabular text-end font-semibold">{dd}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex-1" />

              <button
                type="button"
                disabled={selected.length === 0}
                className="btn on-dark w-full bg-surface py-2.5 text-brand-strong transition-colors duration-150 hover:bg-subtle disabled:opacity-50"
                onClick={() => {
                  exportOrderCsv(selected);
                  toast.success(`Draf pesanan (${formatNumber(selected.length)} ukuran) diunduh.`);
                }}
              >
                <Download size={16} aria-hidden />
                Unduh draf pesanan (CSV)
              </button>
            </section>
          </div>

          <Card aria-labelledby="rencana-pesan" className="flex flex-col overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="rencana-pesan" className="card-title">
                  Stok minimum &amp; saran pesan per ukuran
                </h2>
                {plan.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {filteredPlan.length > 0 && (
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-small font-medium text-fg transition-colors duration-150 hover:bg-subtle">
                        <input
                          type="checkbox"
                          checked={allFilteredChecked}
                          onChange={(e) => toggleAllFiltered(e.target.checked)}
                          className="size-4 cursor-pointer rounded-sm accent-[var(--brand)]"
                        />
                        <span>Pilih semua ({formatNumber(filteredPlan.length)})</span>
                      </label>
                    )}

                    {schoolLevels.length > 1 && (
                      <select
                        value={levelFilter}
                        onChange={(e) => setLevelFilter(e.target.value)}
                        aria-label="Filter jenjang"
                        className="input h-[34px] py-1 text-small text-fg"
                      >
                        <option value="ALL">Semua jenjang</option>
                        {schoolLevels.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {plan.length > 0 && (
                <p className="text-small text-fg-secondary">
                  Bandingkan stok saat ini dengan stok minimum tiap ukuran. Bar warna mengikuti status stok; centang ukuran untuk memasukkannya ke draf pesanan.
                </p>
              )}

              {plan.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter status stok">
                  {statusTabs.map((tab) => {
                    const active = statusFilter === tab.value;
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        onClick={() => setStatusFilter(tab.value)}
                        aria-pressed={active}
                        className={cx(
                          "inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-small font-medium transition-colors duration-150",
                          active
                            ? "bg-brand text-fg-on-brand"
                            : "bg-subtle text-fg-secondary hover:bg-muted hover:text-fg",
                        )}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={cx(
                            "tabular rounded-md px-1.5 py-0.5 text-micro font-semibold",
                            active ? "bg-surface/20 text-fg-on-brand" : "bg-surface text-fg-secondary",
                          )}
                        >
                          {formatNumber(tab.count)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {plan.length === 0 ? (
              <div className="flex flex-col items-start gap-1 px-5 py-8 text-start">
                <p className="text-body-sm font-semibold text-fg">Belum ada hasil</p>
                <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
                  Klik <strong>Buat prediksi</strong> untuk menghitung stok minimum dan jumlah pesan setiap ukuran dari stok terkini.
                </p>
              </div>
            ) : (
              <ForecastTable items={filteredPlan} orderMap={orderMap} onUpdateItem={handleUpdateItem} />
            )}
          </Card>
        </>
      )}
    </>
  );
}
