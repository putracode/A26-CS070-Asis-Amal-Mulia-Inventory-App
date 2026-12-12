import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ChevronDown, ExternalLink, Info, RefreshCw, TriangleAlert } from "lucide-react";
import api from "../services/api";
import { Card, CardHeader, LegendItem, Segmented } from "./ui";
import { InsightCaption, SmartInsightPanel } from "./SmartInsight";
import { cx } from "../lib/ui-helpers";
import { compactRupiah, formatNumber, isoDate, monthLabel } from "../lib/inventory";

/**
 * Bagian "Analisis" di Dasbor: filter, ringkasan Smart Insight, dan grafik yang masing-masing
 * diberi caption (headline section dari AI). Data: GET /insights?withSmartInsight=true.
 */

const levels = ["Semua jenjang", "SD", "SMP", "SMA", "Pramuka"];
const streamlitUrl = import.meta.env.VITE_STREAMLIT_URL;
const dayFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });

function filterParams(range, level) {
  const params = { startDate: range.start, endDate: range.end, withSmartInsight: "true" };
  if (level !== levels[0]) params.schoolLevel = level;
  return params;
}

const validRange = (r) => Boolean(r.start && r.end && r.start <= r.end);

/** "1 Des 2025 – 9 Des 2026" untuk judul grafik. */
function rangeLabel({ start, end }) {
  const day = (iso) => dayFmt.format(new Date(`${iso}T00:00:00`));
  return start === end ? day(start) : `${day(start)} – ${day(end)}`;
}

const dateInput = "tabular rounded-md border border-line bg-surface px-2.5 py-1.5 text-base font-medium text-fg sm:text-small";

function DateRange({ value, onChange }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">Rentang tanggal</legend>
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
  );
}

function TrendChart({ months, periodLabel, insight }) {
  const [metric, setMetric] = useState("Unit");
  const key = metric === "Unit" ? "total_units" : metric === "Omzet" ? "total_revenue" : "total_transactions";
  const values = months.map((m) => Number(m[key]) || 0);
  const max = Math.max(1, ...values);
  const fmt = (v) => (metric === "Omzet" ? compactRupiah(v).replace("Rp ", "") : formatNumber(v));

  return (
    <Card aria-labelledby="chart-tren" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="chart-tren" title="Penjualan per bulan">
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-small text-fg-secondary">{periodLabel}</span>
          <Segmented label="Ukuran" size="sm" options={["Unit", "Nota", "Omzet"]} value={metric} onChange={setMetric} />
        </span>
      </CardHeader>
      {months.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada transaksi pada rentang ini.</p>
      ) : (
        <ol aria-label={`${metric} per bulan`} className="flex h-[230px] items-end gap-1.5 p-5 sm:gap-2.5">
          {months.map((m, i) => (
            <li key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
              <span className="tabular text-caption font-semibold text-fg-secondary">
                <span className="sr-only">{monthLabel(m.month, true)}: </span>
                {fmt(values[i])}
              </span>
              <span
                aria-hidden
                className={cx("w-full rounded-t-[3px]", values[i] >= max * 0.6 ? "bg-brand-strong" : "bg-brand-accent")}
                style={{ height: `${(values[i] / max) * 160}px` }}
              />
              <span aria-hidden className="text-caption text-fg-secondary">
                {monthLabel(m.month)}
              </span>
            </li>
          ))}
        </ol>
      )}
      <InsightCaption insight={insight} section="tren-bulanan" />
    </Card>
  );
}

const customerColors = { UMUM: "var(--brand)", MITRA: "var(--brand-accent)" };
const customerNames = { UMUM: "Pembeli umum", MITRA: "Mitra / sekolah" };

function CustomerDonut({ rows, periodLabel, insight }) {
  const total = rows.reduce((s, r) => s + (Number(r.total_units) || 0), 0);
  const r = 64.5;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <Card aria-labelledby="chart-pembeli" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="chart-pembeli" title="Unit terjual per pembeli">
        <span className="text-small text-fg-secondary">{periodLabel}</span>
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
            <span className="text-small text-fg-secondary">pcs</span>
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
      <p className="px-5 pb-4 text-caption text-fg-secondary">
        Stok minimum hanya menghitung pembeli umum; pesanan mitra dipesan khusus.
      </p>
      <InsightCaption insight={insight} section="komposisi-pembeli" />
    </Card>
  );
}

function TopProducts({ rows, insight }) {
  const max = Math.max(1, ...rows.map((r) => r.total_sold));
  return (
    <Card aria-labelledby="produk-terlaris" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="produk-terlaris" title="Produk terlaris">
        <span className="text-small text-fg-secondary">per ukuran · pcs</span>
      </CardHeader>
      {rows.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada data.</p>
      ) : (
        <ol className="flex flex-col gap-3 p-5">
          {rows.map((r, i) => (
            <li key={r.sku_code} className="flex items-center gap-3">
              <span className="tabular w-4 text-small font-semibold text-fg-secondary">{i + 1}</span>
              <span className="w-[140px] shrink-0 text-body-sm text-fg sm:w-[240px]">{r.item_name}</span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  aria-hidden
                  className={cx("h-3.5 rounded-sm", i < 3 ? "bg-brand" : "bg-brand-accent")}
                  style={{ width: `${(r.total_sold / max) * 100}%`, maxWidth: "calc(100% - 3rem)" }}
                />
                <span className="tabular text-small font-semibold text-fg">{formatNumber(r.total_sold)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <InsightCaption insight={insight} section="produk-terlaris" />
    </Card>
  );
}

function PaymentMethods({ rows, insight }) {
  const total = rows.reduce((s, r) => s + Number(r.total_transactions || 0), 0);
  return (
    <Card aria-labelledby="metode-pembayaran" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="metode-pembayaran" title="Metode pembayaran">
        <span className="text-small text-fg-secondary">% nota</span>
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
                  <span className="block h-full rounded-sm bg-brand-mid" style={{ width: `${pct}%` }} />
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
  // Default 12 bulan terakhir; tanggal bebas dipilih lewat kalender.
  const [range, setRange] = useState(() => ({ start: isoDate(-365), end: isoDate(0) }));
  const [shown, setShown] = useState(range);
  const [level, setLevel] = useState(levels[0]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [rewriting, setRewriting] = useState(false);

  useEffect(() => {
    // Saat tanggal sedang diketik/dihapus, rentangnya bisa belum lengkap: tunggu sampai valid.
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

  // Narasi Gemini hanya dibuat saat diminta: lebih lambat (±2 detik) dan memakai kuota API.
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

  // Dasbor memakai insight stok untuk kartu "Perlu dipesan" di bagian Hari ini.
  useEffect(() => {
    onInsight?.(insight ?? null);
  }, [insight, onInsight]);

  return (
    <section id="analisis" aria-labelledby="judul-analisis" className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 pt-2">
        <div className="me-auto flex flex-col gap-0.5">
          <p className="eyebrow">Analisis · data transaksi toko</p>
          <h2 id="judul-analisis" className="text-heading font-bold tracking-[-0.018em] text-fg">
            Insight bisnis
          </h2>
        </div>
        <DateRange value={range} onChange={setRange} />
        <div className="relative">
          <label htmlFor="jenjang" className="sr-only">
            Jenjang
          </label>
          <select id="jenjang" value={level} onChange={(e) => setLevel(e.target.value)} className="input appearance-none py-2 pr-9 text-fg">
            {levels.map((l) => (
              <option key={l} value={l}>
                Jenjang: {l}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-secondary" />
        </div>
        {streamlitUrl ? (
          <a href={streamlitUrl} target="_blank" rel="noreferrer" className="btn-secondary">
            Dasbor lengkap (Streamlit)
            <ExternalLink size={15} aria-hidden />
            <span className="sr-only">, buka di tab baru</span>
          </a>
        ) : (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => toast("Alamat dasbor Streamlit belum diatur. Isi VITE_STREAMLIT_URL di file .env.")}
          >
            Dasbor lengkap (Streamlit)
            <ExternalLink size={15} aria-hidden />
          </button>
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
        <SmartInsightPanel loading />
      ) : (
        <>
          <SmartInsightPanel insight={insight} error={data.smartInsightError} onRewrite={rewriteWithAi} rewriting={rewriting} />

          <div className="flex flex-col gap-4 xl:flex-row">
            <TrendChart months={data.monthlyTrend ?? []} periodLabel={periodLabel} insight={insight} />
            <CustomerDonut rows={data.customerTypes ?? []} periodLabel={periodLabel} insight={insight} />
          </div>

          <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
            <TopProducts rows={data.topProducts ?? []} insight={insight} />
            <PaymentMethods rows={data.paymentMethods ?? []} insight={insight} />
          </div>

          <p className="flex items-center gap-1.5 text-small text-fg-secondary">
            <Info size={14} aria-hidden className="shrink-0" />
            Filter jenjang berlaku untuk ringkasan insight dan produk terlaris; grafik tren, pembeli, dan metode pembayaran menghitung semua jenjang.
          </p>
        </>
      )}
    </section>
  );
}
