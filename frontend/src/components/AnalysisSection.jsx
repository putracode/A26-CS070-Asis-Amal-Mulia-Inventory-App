import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ChevronDown, ExternalLink, RefreshCw, TriangleAlert } from "lucide-react";
import api from "../services/api";
import { Badge, Card, CardHeader, LegendItem, Segmented } from "./ui";
import { InsightCaption, SmartInsightPanel } from "./SmartInsight";
import DsRiskPredictionCard from "./DsRiskPredictionCard";
import { cx } from "../lib/ui-helpers";
import { compactRupiah, formatNumber, formatRupiah, formatUnits, isoDate, monthLabel } from "../lib/inventory";

const levels = ["Semua jenjang", "SD", "SMP", "SMA", "Pramuka"];
const streamlitUrl = import.meta.env.VITE_STREAMLIT_URL;
const dayFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

const RANGE_PRESETS = [
  { key: "30d", label: "30 hari", days: -29 },
  { key: "90d", label: "3 bulan", days: -89 },
  { key: "365d", label: "12 bulan", days: -365 },
];

function filterParams(range, level) {
  const params = { startDate: range.start, endDate: range.end, withSmartInsight: "true" };
  if (level !== levels[0]) params.schoolLevel = level;
  return params;
}

const validRange = (r) => Boolean(r.start && r.end && r.start <= r.end);

function rangeLabel({ start, end }) {
  const day = (iso) => dayFmt.format(new Date(`${iso}T00:00:00`));
  return start === end ? day(start) : `${day(start)} – ${day(end)}`;
}

const dateInput = "tabular min-h-[38px] rounded-md border border-line bg-surface px-2.5 py-1.5 text-body-sm font-medium text-fg sm:min-h-0 sm:text-small";

function AnalysisSkeleton() {
  return (
    <div role="status" aria-label="Memuat analisis dan insight" className="flex flex-col gap-4">
      <span className="sr-only">Memuat analisis dan Smart Insight…</span>
      <Card className="flex flex-col gap-3 p-5">
        <div className="h-4 w-36 rounded bg-muted motion-safe:animate-pulse" />
        <div className="h-4 w-4/5 rounded bg-subtle motion-safe:animate-pulse" />
        <div className="h-3.5 w-2/3 rounded bg-subtle motion-safe:animate-pulse" />
      </Card>
      <div className="flex flex-col gap-4 xl:flex-row">
        <Card className="h-[300px] flex-1 p-5">
          <div className="h-4 w-40 rounded bg-muted motion-safe:animate-pulse" />
          <div className="mt-8 flex h-[170px] items-end gap-3">
            {[45, 70, 55, 90, 62, 78, 50, 84].map((h, i) => (
              <div key={i} className="flex-1 rounded-t bg-subtle motion-safe:animate-pulse" style={{ height: `${h}%` }} />
            ))}
          </div>
        </Card>
        <Card className="h-[300px] p-5 xl:w-[400px] xl:shrink-0">
          <div className="h-4 w-40 rounded bg-muted motion-safe:animate-pulse" />
          <div className="mt-8 flex items-center gap-6">
            <div className="size-[140px] shrink-0 rounded-full bg-subtle motion-safe:animate-pulse" />
            <div className="flex flex-1 flex-col gap-3">
              <div className="h-4 w-28 rounded bg-subtle motion-safe:animate-pulse" />
              <div className="h-4 w-24 rounded bg-subtle motion-safe:animate-pulse" />
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function DateRange({ value, onChange, activePreset, onPreset }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="Preset rentang waktu">
        {RANGE_PRESETS.map((p) => {
          const active = activePreset === p.key;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onPreset(p)}
              aria-pressed={active}
              className={cx(
                "min-h-[32px] rounded-md px-2.5 py-1 text-small font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
                active ? "bg-brand text-fg-on-brand" : "text-fg-secondary hover:bg-subtle hover:text-fg",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <fieldset className="flex flex-wrap items-center gap-1.5">
        <legend className="sr-only">Rentang tanggal kustom</legend>
        <label htmlFor="analisis-mulai" className="sr-only">
          Tanggal mulai
        </label>
        <input
          id="analisis-mulai"
          type="date"
          value={value.start}
          max={value.end || undefined}
          onChange={(e) => onChange({ ...value, start: e.target.value })}
          className={dateInput}
        />
        <span aria-hidden className="text-small text-fg-secondary">
          –
        </span>
        <label htmlFor="analisis-akhir" className="sr-only">
          Tanggal akhir
        </label>
        <input
          id="analisis-akhir"
          type="date"
          value={value.end}
          min={value.start || undefined}
          max={isoDate(0)}
          onChange={(e) => onChange({ ...value, end: e.target.value })}
          className={dateInput}
        />
      </fieldset>
    </div>
  );
}

function TrendChart({ months, periodLabel, insight, isLevelFiltered }) {
  const [metric, setMetric] = useState("Unit");
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const key = metric === "Unit" ? "total_units" : metric === "Omzet" ? "total_revenue" : "total_transactions";
  const values = months.map((m) => Number(m[key]) || 0);
  const max = Math.max(1, ...values);
  const fmt = (v) => (metric === "Omzet" ? compactRupiah(v).replace("Rp ", "") : formatNumber(v));
  const activeMonth = hoveredIdx != null ? months[hoveredIdx] : null;

  return (
    <Card aria-labelledby="chart-tren" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="chart-tren" title="Penjualan per bulan">
        <span className="flex flex-wrap items-center gap-2.5">
          {isLevelFiltered && <Badge tone="neutral">Semua jenjang</Badge>}
          <span className="text-small text-fg-secondary">{periodLabel}</span>
          <Segmented label="Ukuran" size="sm" options={["Unit", "Nota", "Omzet"]} value={metric} onChange={setMetric} />
        </span>
      </CardHeader>

      {months.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada transaksi pada rentang ini.</p>
      ) : (
        <div className="flex flex-col px-5 pb-4 pt-3">
          <div className="mb-2 flex min-h-[22px] items-center justify-between text-caption text-fg-secondary">
            {activeMonth ? (
              <span className="tabular font-medium text-fg">
                {monthLabel(activeMonth.month, true)} · {formatUnits(activeMonth.total_units)} ·{" "}
                {formatNumber(activeMonth.total_transactions)} nota · {formatRupiah(Number(activeMonth.total_revenue) || 0)}
              </span>
            ) : (
              <span>Arahkan kursor atau ketuk batang untuk melihat detail bulan.</span>
            )}
          </div>

          <ol aria-label={`${metric} per bulan`} className="flex h-[208px] items-end gap-1.5 sm:gap-2.5">
            {months.map((m, i) => {
              const isSelected = hoveredIdx === i;
              return (
                <li key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredIdx(i)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(i)}
                    onBlur={() => setHoveredIdx(null)}
                    onClick={() => setHoveredIdx((prev) => (prev === i ? null : i))}
                    aria-label={`${monthLabel(m.month, true)}: ${formatUnits(m.total_units)}, ${formatNumber(m.total_transactions)} nota, ${formatRupiah(Number(m.total_revenue) || 0)}`}
                    className="group flex h-full w-full flex-col items-center justify-end gap-1.5 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    <span className={cx("tabular text-caption font-semibold transition-colors", isSelected ? "text-brand" : "text-fg-secondary")}>
                      {fmt(values[i])}
                    </span>
                    <span
                      aria-hidden
                      className={cx(
                        "w-full rounded-t-[4px] transition-[height,background-color] duration-300 ease-out motion-reduce:transition-none",
                        isSelected
                          ? "bg-brand"
                          : values[i] >= max * 0.6
                            ? "bg-brand-strong group-hover:bg-brand"
                            : "bg-brand-accent group-hover:bg-brand-mid",
                      )}
                      style={{ height: `${Math.max(4, (values[i] / max) * 146)}px` }}
                    />
                    <span
                      aria-hidden
                      className={cx(
                        "text-caption text-fg-secondary",
                        months.length > 6 && i % 2 === 1 && !isSelected && "hidden sm:inline",
                        isSelected && "font-semibold text-fg",
                      )}
                    >
                      {monthLabel(m.month)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <InsightCaption insight={insight} section="tren-bulanan" />
    </Card>
  );
}

const customerColors = { UMUM: "var(--brand)", MITRA: "var(--brand-accent)" };
const customerNames = { UMUM: "Pembeli umum", MITRA: "Mitra / sekolah" };

function CustomerDonut({ rows, periodLabel, insight, isLevelFiltered }) {
  const total = rows.reduce((s, r) => s + (Number(r.total_units) || 0), 0);
  const r = 64.5;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <Card aria-labelledby="chart-pembeli" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="chart-pembeli" title="Unit terjual per pembeli">
        <span className="flex items-center gap-2">
          {isLevelFiltered && <Badge tone="neutral">Semua jenjang</Badge>}
          <span className="text-small text-fg-secondary">{periodLabel}</span>
        </span>
      </CardHeader>
      <div className="flex flex-1 flex-wrap items-center gap-6 p-5">
        <div className="relative size-[150px] shrink-0">
          <svg viewBox="0 0 150 150" className="size-full -rotate-90" aria-hidden>
            <circle cx="75" cy="75" r={r} fill="none" stroke="var(--bg-muted)" strokeWidth="21" />
            {total > 0 &&
              rows.map((row) => {
                const len = ((Number(row.total_units) || 0) / total) * c;
                const el = (
                  <circle
                    key={row.customer_type}
                    cx="75"
                    cy="75"
                    r={r}
                    fill="none"
                    stroke={customerColors[row.customer_type]}
                    strokeWidth="21"
                    strokeDasharray={`${len} ${c - len}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += len;
                return el;
              })}
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular text-heading font-bold text-fg">{formatNumber(total)}</span>
            <span className="text-small text-fg-secondary">unit</span>
          </p>
        </div>
        <ul className="flex min-w-[9rem] flex-1 flex-col gap-3">
          {rows.map((row) => (
            <li key={row.customer_type} className="flex flex-col gap-0.5">
              <span className="flex items-center gap-2 text-body-sm text-fg">
                <LegendItem color={customerColors[row.customer_type]} label={customerNames[row.customer_type]} />
                <span className="tabular ms-auto font-semibold">
                  {total ? Math.round(((Number(row.total_units) || 0) / total) * 100) : 0}%
                </span>
              </span>
              <span className="tabular ps-[18px] text-small text-fg-secondary">
                {formatNumber(row.total_transactions)} nota · {compactRupiah(row.total_revenue)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <InsightCaption insight={insight} section="komposisi-pembeli" />
    </Card>
  );
}

function TopProducts({ rows, insight, level }) {
  const max = Math.max(1, ...rows.map((r) => r.total_sold));
  return (
    <Card aria-labelledby="produk-terlaris" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="produk-terlaris" title="Produk terlaris">
        <span className="flex items-center gap-2">
          {level !== levels[0] && <Badge tone="brand">{level}</Badge>}
          <span className="text-small text-fg-secondary">per ukuran</span>
        </span>
      </CardHeader>
      {rows.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada data pada filter ini.</p>
      ) : (
        <ol className="flex flex-col gap-3 p-5">
          {rows.map((r, i) => (
            <li key={r.sku_code} className="flex items-center gap-3">
              <span className="tabular w-4 shrink-0 text-small font-semibold text-fg-secondary">{i + 1}</span>
              <span
                title={r.item_name}
                className="w-[140px] shrink-0 truncate text-body-sm text-fg sm:w-[230px]"
              >
                {r.item_name}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  aria-hidden
                  className={cx("h-3 rounded-sm transition-[width] duration-300 ease-out motion-reduce:transition-none", i < 3 ? "bg-brand" : "bg-brand-accent")}
                  style={{ width: `${(r.total_sold / max) * 100}%`, maxWidth: "calc(100% - 3rem)" }}
                />
                <span className="tabular whitespace-nowrap text-small font-semibold text-fg">
                  {formatNumber(r.total_sold)} <span className="font-normal text-fg-secondary">{r.unit || "pcs"}</span>
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <InsightCaption insight={insight} section="produk-terlaris" />
    </Card>
  );
}

function PaymentMethods({ rows, insight, isLevelFiltered }) {
  const total = rows.reduce((s, r) => s + Number(r.total_transactions || 0), 0);
  return (
    <Card aria-labelledby="metode-pembayaran" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="metode-pembayaran" title="Metode pembayaran">
        <span className="flex items-center gap-2">
          {isLevelFiltered && <Badge tone="neutral">Semua jenjang</Badge>}
          <span className="text-small text-fg-secondary">% nota</span>
        </span>
      </CardHeader>
      {rows.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada data.</p>
      ) : (
        <ul className="flex flex-col gap-3 p-5">
          {rows.map((p) => {
            const pct = total ? Math.round((Number(p.total_transactions) / total) * 100) : 0;
            return (
              <li key={p.payment_method} className="flex items-center gap-3 text-small">
                <span className="w-20 shrink-0 text-fg">{p.payment_method}</span>
                <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted">
                  <span className="block h-full rounded-sm bg-brand-mid transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
                </span>
                <span className="tabular w-10 text-end font-semibold text-fg">{pct}%</span>
              </li>
            );
          })}
        </ul>
      )}
      <InsightCaption insight={insight} section="metode-pembayaran" />
    </Card>
  );
}

export default function AnalysisSection({ onInsight }) {
  const [preset, setPreset] = useState("365d");
  const [range, setRange] = useState(() => ({ start: isoDate(-365), end: isoDate(0) }));
  const [shown, setShown] = useState(range);
  const [level, setLevel] = useState(levels[0]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [rewriting, setRewriting] = useState(false);

  useEffect(() => {
    if (!validRange(range)) return undefined;
    let alive = true;
    const requested = range;
    api
      .get("/insights", { params: filterParams(requested, level) })
      .then(({ data: res }) => {
        if (!alive) return;
        setData(res.data);
        setShown(requested);
        setError(false);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [range, level, reload]);

  const rewriteWithAi = async () => {
    setRewriting(true);
    try {
      const { data: res } = await api.get("/insights", { params: { ...filterParams(shown, level), narrativeMode: "llm" } });
      const next = res.data?.smartInsight;
      if (!next) throw new Error(res.data?.smartInsightError);
      if (next.summary?.fallback_used) toast("AI sedang tidak tersedia, ringkasan tetap memakai versi otomatis.");
      setData((d) => (d ? { ...d, smartInsight: next, smartInsightError: null } : d));
    } catch {
      toast.error("Ringkasan belum bisa ditulis ulang. Coba lagi sebentar lagi.");
    } finally {
      setRewriting(false);
    }
  };

  const periodLabel = rangeLabel(shown);
  const insight = data?.smartInsight;
  const isLevelFiltered = level !== levels[0];

  useEffect(() => {
    onInsight?.(insight ?? null);
  }, [insight, onInsight]);

  return (
    <section id="analisis" aria-labelledby="judul-analisis" className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="me-auto flex flex-col gap-0.5">
          <p className="eyebrow">Analisis · data transaksi toko</p>
          <h2 id="judul-analisis" className="text-heading font-bold tracking-[-0.018em] text-fg">
            Insight bisnis
          </h2>
          <p className="text-small text-fg-secondary">
            Ringkasan otomatis penjualan, stok, dan pembayaran untuk periode terpilih.
          </p>
        </div>

        <DateRange
          value={range}
          activePreset={preset}
          onPreset={(p) => {
            setPreset(p.key);
            setRange({ start: isoDate(p.days), end: isoDate(0) });
          }}
          onChange={(next) => {
            setPreset("custom");
            setRange(next);
          }}
        />

        <div className="relative">
          <label htmlFor="jenjang" className="sr-only">
            Jenjang
          </label>
          <select
            id="jenjang"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="input min-h-[38px] appearance-none py-1.5 pr-9 text-body-sm text-fg sm:min-h-0"
          >
            {levels.map((l) => (
              <option key={l} value={l}>
                Jenjang: {l}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-secondary" />
        </div>

        {streamlitUrl && (
          <a href={streamlitUrl} target="_blank" rel="noreferrer" className="btn-secondary">
            Dasbor lengkap (Streamlit)
            <ExternalLink size={15} aria-hidden />
            <span className="sr-only">, buka di tab baru</span>
          </a>
        )}
      </div>

      {error ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <TriangleAlert size={22} aria-hidden className="text-warning" />
          <p className="max-w-[46ch] text-pretty text-body text-fg">Analisis belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.</p>
          <button type="button" className="btn-secondary" onClick={() => setReload((n) => n + 1)}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      ) : !data ? (
        <AnalysisSkeleton />
      ) : (
        <>
          <SmartInsightPanel insight={insight} error={data.smartInsightError} onRewrite={rewriteWithAi} rewriting={rewriting} />

          <div className="flex flex-col gap-4 xl:flex-row">
            <TrendChart months={data.monthlyTrend ?? []} periodLabel={periodLabel} insight={insight} isLevelFiltered={isLevelFiltered} />
            <CustomerDonut rows={data.customerTypes ?? []} periodLabel={periodLabel} insight={insight} isLevelFiltered={isLevelFiltered} />
          </div>

          <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
            <TopProducts rows={data.topProducts ?? []} insight={insight} level={level} />
            <PaymentMethods rows={data.paymentMethods ?? []} insight={insight} isLevelFiltered={isLevelFiltered} />
          </div>

          {data.dsModelPrediction && (
            <DsRiskPredictionCard prediction={data.dsModelPrediction} level={level} />
          )}
        </>
      )}
    </section>
  );
}
