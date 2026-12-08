import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CalendarClock,
  CircleCheck,
  Download,
  LoaderCircle,
  PackagePlus,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import api from "../../services/api";
import { Card, CardHeader, PageHeader, Segmented } from "../../components/ui";
import { cx, td, th } from "../../lib/ui-helpers";
import {
  announceStockChange,
  compactRupiah,
  displayName,
  formatNumber,
  formatRupiah,
  productBase,
} from "../../lib/inventory";

const PAGE_SIZE = 10;

// Ramalan selalu 4 minggu (±1 bulan), sama dengan cakupan stok minimum.
const WEEKS_AHEAD = 4;

const STATUS_FILTERS = [
  { value: "ORDER", label: "Perlu dipesan" },
  { value: "KRITIS", label: "Kritis" },
  { value: "MENIPIS", label: "Menipis" },
  { value: "ALL", label: "Semua" },
];

const shortDateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
const fullDateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function formatDate(raw, fmt = shortDateFmt) {
  if (!raw) return "—";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? String(raw) : fmt.format(d);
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
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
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

function StatusBadge({ status }) {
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
      <CircleCheck size={13} aria-hidden className="shrink-0" />
      Aman
    </span>
  );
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
    { label: "Terjual (pembeli umum)", value: formatNumber(summary?.totalPredictedUnits), unit: "pcs" },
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
          <Sparkles size={22} aria-hidden className="text-brand" />
          <div className="flex max-w-[46ch] flex-col gap-1">
            <p className="text-body font-semibold text-fg">Belum ada prediksi</p>
            <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
              Buat prediksi untuk memperkirakan penjualan sebulan ke depan dan menghitung stok minimum setiap ukuran dari histori penjualan.
            </p>
          </div>
          <button type="button" onClick={onGenerate} disabled={busy} className="btn-primary">
            <RefreshCw size={15} aria-hidden className={busy ? "animate-[spin_800ms_linear_infinite]" : undefined} />
            {busy ? "Menghitung…" : "Buat prediksi"}
          </button>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-6 p-5">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col gap-1 rounded-md bg-subtle px-4 py-3.5 text-start">
                <dt className="text-caption text-fg-secondary">{s.label}</dt>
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
            <p className="flex items-start gap-2 rounded-md border border-line px-4 py-3 text-start text-body-sm text-fg">
              <CalendarClock size={17} aria-hidden className="mt-0.5 shrink-0 text-brand" />
              <span className="text-pretty">
                Paling ramai sekitar <strong className="tabular">{formatDate(peak.week_start)} – {formatDate(peak.week_end)}</strong>
                {peak.phase ? ` (${peak.phase.toLowerCase()})` : ""}, kira-kira {formatNumber(peak.units)} dari{" "}
                {formatNumber(summary?.totalPredictedUnits)} pcs. Pastikan barang sudah datang sebelum{" "}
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

const withOrderState = (recs) =>
  (recs ?? []).map((r) => ({ ...r, checked: r.recommended_order_qty > 0, orderQty: String(r.recommended_order_qty ?? 0) }));

export default function Forecast() {
  const [run, setRun] = useState(null);
  const [plan, setPlan] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ORDER");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [serviceError, setServiceError] = useState("");

  // Hasil terakhir yang tersimpan; status & jumlah pesan dihitung ulang server dari stok terkini.
  useEffect(() => {
    let alive = true;
    api
      .get("/forecasts/latest")
      .then(({ data }) => {
        if (!alive) return;
        setRun(data.data);
        setPlan(withOrderState(data.data?.stockRecommendations));
        setPage(1);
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
      setRun(data.data);
      setPlan(withOrderState(data.data?.stockRecommendations));
      setStatusFilter("ORDER");
      setPage(1);
      announceStockChange(); // stok minimum semua produk ikut diperbarui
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

  const filteredPlan = useMemo(() => {
    if (statusFilter === "ALL") return plan;
    if (statusFilter === "ORDER") return plan.filter((r) => r.recommended_order_qty > 0);
    return plan.filter((r) => r.status === statusFilter);
  }, [plan, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPlan.length / PAGE_SIZE));
  const pagedPlan = filteredPlan.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rangeStart = filteredPlan.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, filteredPlan.length);

  const selected = useMemo(() => plan.filter((r) => r.checked && Number(r.orderQty) > 0), [plan]);
  const selectedUnits = selected.reduce((s, r) => s + (Number(r.orderQty) || 0), 0);
  const allFilteredChecked = filteredPlan.length > 0 && filteredPlan.every((r) => r.checked);

  function toggleAllFiltered(checked) {
    const ids = new Set(filteredPlan.map((r) => r.sku_code));
    setPlan((list) => list.map((r) => (ids.has(r.sku_code) ? { ...r, checked } : r)));
  }

  function updateItem(sku, patch) {
    setPlan((list) => list.map((r) => (r.sku_code === sku ? { ...r, ...patch } : r)));
  }

  const dateRangeLabel = forecasts.length
    ? `${formatDate(forecasts[0].week_start, fullDateFmt)} – ${formatDate(forecasts.at(-1).week_end, fullDateFmt)}`
    : "Belum dihitung";

  return (
    <>
      <PageHeader pretitle="Dihitung dari histori penjualan pembeli umum" title="Prediksi & Stok Minimum 1 Bulan ke Depan">
        <div className="flex flex-wrap items-end gap-2.5">
          <button type="button" onClick={runForecast} aria-busy={busy} className="btn-primary py-[9px]">
            {busy ? <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite]" /> : <RefreshCw size={15} aria-hidden />}
            {busy ? "Menghitung…" : "Buat prediksi"}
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

      {loading ? (
        <Card className="flex items-center justify-center gap-2 px-5 py-12 text-body-sm text-fg-secondary">
          <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] text-brand" />
          Memuat hasil prediksi…
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-4 xl:flex-row">
            <MonthlyForecast forecasts={forecasts} summary={summary} periodLabel={dateRangeLabel} busy={busy} onGenerate={runForecast} />

            <section
              aria-labelledby="ringkasan-pesanan"
              className="on-dark flex flex-col gap-4 rounded-md bg-brand-strong p-[22px] text-start text-fg-on-brand xl:w-[380px] xl:shrink-0"
            >
              <h2 id="ringkasan-pesanan" className="text-caption font-semibold uppercase tracking-[0.064em] text-brand-accent">
                Ringkasan &amp; draf pesanan
              </h2>
              <div className="flex flex-col gap-0.5">
                <p className="tabular text-display font-bold tracking-[-0.028em]">{plan.length > 0 ? `+${formatNumber(selectedUnits)} pcs` : "—"}</p>
                <p className="text-body-sm text-brand-tint">
                  {plan.length > 0
                    ? `${formatNumber(selected.length)} ukuran dipilih untuk dipesan`
                    : "Klik Buat prediksi untuk menghitung stok minimum"}
                </p>
              </div>
              <dl className="flex flex-col">
                {[
                  ["Dibuat", run ? `${formatDate(run.generatedAt, dateTimeFmt)} · data s/d ${formatDate(run.dataUntil)}` : "—"],
                  ["Kritis / menipis", summary ? `${formatNumber(summary.kritisCount)} / ${formatNumber(summary.menipisCount)} ukuran` : "—"],
                ].map(([dt, dd]) => (
                  <div key={dt} className="flex gap-3 border-b border-white/15 py-[9px] text-body-sm">
                    <dt className="flex-1 text-brand-tint">{dt}</dt>
                    <dd className="tabular text-end font-semibold">{dd}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex-1" />
              <button
                type="button"
                disabled={selected.length === 0}
                className="btn on-dark w-full bg-surface py-2.5 text-brand-strong disabled:opacity-50"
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
            <CardHeader id="rencana-pesan" title="Stok minimum & saran pesan per ukuran" className="flex-wrap">
              <Segmented
                label="Filter status stok"
                options={STATUS_FILTERS}
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
                size="sm"
              />
            </CardHeader>

            {plan.length === 0 ? (
              <div className="flex flex-col items-start gap-1 px-5 py-8 text-start">
                <p className="text-body-sm font-semibold text-fg">Belum ada hasil</p>
                <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
                  Klik <strong>Buat prediksi</strong> untuk menghitung stok minimum dan jumlah pesan setiap ukuran dari stok terkini.
                </p>
              </div>
            ) : (
              <>
                <div className="relative overflow-x-auto">
                  <table className="w-full min-w-[600px] border-collapse text-body-sm">
                    <thead className="bg-subtle">
                      <tr>
                        <th scope="col" className={cx(th, "w-10")}>
                          <input
                            type="checkbox"
                            checked={allFilteredChecked}
                            aria-label="Pilih semua ukuran pada filter ini"
                            onChange={(e) => toggleAllFiltered(e.target.checked)}
                            className="size-[18px] rounded-sm accent-[var(--brand)]"
                          />
                        </th>
                        <th scope="col" className={th}>
                          Produk &amp; ukuran
                        </th>
                        <th scope="col" className={cx(th, "w-[110px]")}>
                          Status
                        </th>
                        <th scope="col" className={cx(th, "w-[110px]")} title="Stok sekarang / stok minimum">
                          Stok / min
                        </th>
                        <th scope="col" className={cx(th, "w-[110px]")}>
                          Jumlah pesan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedPlan.length === 0 ? (
                        <tr className="border-t border-line">
                          <td colSpan={5} className="px-5 py-8 text-center text-fg-secondary">
                            {statusFilter === "ORDER" ? "Tidak ada ukuran yang perlu dipesan saat ini." : "Tidak ada ukuran dengan status ini."}
                          </td>
                        </tr>
                      ) : (
                        pagedPlan.map((item) => {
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
                                    title="Buka Stok Masuk untuk ukuran ini"
                                    className="link-hover inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-2 py-1 text-small font-semibold text-brand"
                                  >
                                    <PackagePlus size={14} aria-hidden />
                                    Catat masuk
                                  </Link>
                                </div>
                              </td>
                              <td className={cx(td, "!py-2.5")}>
                                <StatusBadge status={item.status} />
                              </td>
                              <td className={cx(td, "tabular whitespace-nowrap !py-2.5 text-fg")}>
                                <span className={item.status === "KRITIS" ? "font-semibold text-danger" : ""}>{formatNumber(item.current_stock)}</span>
                                <span className="text-fg-secondary"> / {formatNumber(item.min_stock)}</span>
                              </td>
                              <td className={cx(td, "!py-2.5")}>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min="0"
                                  value={item.orderQty}
                                  aria-label={`Jumlah pesan ${label} ukuran ${item.size}`}
                                  onChange={(e) => {
                                    const v = e.target.value.replace(/\D/g, "");
                                    updateItem(item.sku_code, { orderQty: v, checked: Number(v) > 0 });
                                  }}
                                  className="tabular w-20 rounded-sm border border-line bg-surface px-2 py-1 text-base font-bold text-brand sm:text-body-sm"
                                />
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
                    aria-label="Navigasi halaman saran pesan"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-subtle px-5 py-3"
                  >
                    <p className="tabular text-small text-fg-secondary">
                      Menampilkan {formatNumber(rangeStart)}–{formatNumber(rangeEnd)} dari {formatNumber(filteredPlan.length)} ukuran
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
