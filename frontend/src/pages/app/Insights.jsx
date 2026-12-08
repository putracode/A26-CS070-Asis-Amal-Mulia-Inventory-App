import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { CalendarRange, ChevronDown, ExternalLink, Info, PackageSearch, RefreshCw, TriangleAlert, Users } from "lucide-react";
import api from "../../services/api";
import { Card, CardHeader, LegendItem, PageHeader, Segmented } from "../../components/ui";
import { cx } from "../../lib/ui-helpers";
import { compactRupiah, formatNumber, isoDate, monthLabel } from "../../lib/inventory";

const levels = ["Semua jenjang", "SD", "SMP", "SMA", "Pramuka"];
const PERIODS = { "30 hari": 30, "90 hari": 90, "12 bulan": 365 };
const streamlitUrl = import.meta.env.VITE_STREAMLIT_URL;

const fmt = (n) =>
  n >= 1000 ? `${(n / 1000).toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}rb` : String(n);

function MonthlyTrend({ rows, periodLabel }) {
  const values = rows.map((r) => Number(r.total_units) || 0);
  const max = Math.max(1, ...values);
  return (
    <Card aria-labelledby="tren-bulanan" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="tren-bulanan" title="Tren penjualan bulanan" className="flex-wrap">
        <span className="text-small text-fg-secondary">pcs terjual · {periodLabel}</span>
      </CardHeader>
      {rows.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada transaksi pada rentang ini.</p>
      ) : (
        <ol aria-label="Unit terjual per bulan" className="flex h-[280px] items-end gap-1.5 p-5 sm:gap-2.5">
          {rows.map((r, i) => {
            const peak = values[i] >= max * 0.6;
            return (
              <li key={r.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                <span className={cx("tabular text-caption font-semibold", peak ? "text-brand" : "text-fg-secondary")}>
                  <span className="sr-only">{monthLabel(r.month, true)}: </span>
                  {fmt(values[i])}
                </span>
                <span
                  aria-hidden
                  className={cx("w-full rounded-t-[3px]", peak ? "bg-brand-strong" : "bg-brand-accent")}
                  style={{ height: `${(values[i] / max) * 190}px` }}
                />
                <span aria-hidden className="text-caption text-fg-secondary">
                  {monthLabel(r.month)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

function TopProducts({ rows }) {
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
    </Card>
  );
}

const customerColors = { UMUM: "var(--brand-strong)", MITRA: "var(--brand-accent)" };
const customerNames = { UMUM: "Pembeli umum", MITRA: "Mitra / sekolah" };

function SalesMix({ customers, payments }) {
  const totalRevenue = customers.reduce((s, r) => s + Number(r.total_revenue || 0), 0);
  const totalTrx = payments.reduce((s, r) => s + Number(r.total_transactions || 0), 0);
  return (
    <Card aria-labelledby="komposisi" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="komposisi" title="Komposisi penjualan" />
      <div className="flex flex-col gap-5 p-5">
        <div className="flex flex-col gap-2">
          <h3 className="text-body-sm font-medium text-fg">Omzet per jenis pembeli</h3>
          <div className="flex h-3.5 overflow-hidden rounded-sm bg-muted" aria-hidden>
            {customers.map((r) => (
              <span
                key={r.customer_type}
                style={{ width: `${totalRevenue ? (Number(r.total_revenue) / totalRevenue) * 100 : 0}%`, background: customerColors[r.customer_type] }}
              />
            ))}
          </div>
          <ul className="flex flex-col gap-1.5">
            {customers.map((r) => (
              <li key={r.customer_type} className="flex items-center gap-2 text-small">
                <LegendItem color={customerColors[r.customer_type]} label={customerNames[r.customer_type]} />
                <span className="tabular ms-auto text-fg">
                  {compactRupiah(r.total_revenue)} · {formatNumber(r.total_units)} pcs · {formatNumber(r.total_transactions)} nota
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-body-sm font-medium text-fg">Metode pembayaran</h3>
          <ul className="flex flex-col gap-2">
            {payments.map((p) => {
              const pct = totalTrx ? Math.round((Number(p.total_transactions) / totalTrx) * 100) : 0;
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
        </div>
      </div>
    </Card>
  );
}

/** Temuan yang dihitung langsung dari angka, bukan teks tetap. */
function findings(data) {
  const out = [];
  const months = data.monthlyTrend ?? [];
  if (months.length >= 2) {
    const peak = months.reduce((a, b) => (Number(b.total_units) > Number(a.total_units) ? b : a));
    const avg = months.reduce((s, m) => s + Number(m.total_units), 0) / months.length;
    out.push({
      icon: CalendarRange,
      title: `Puncak penjualan: ${monthLabel(peak.month, true)}`,
      desc: `${formatNumber(peak.total_units)} pcs, ${(Number(peak.total_units) / Math.max(avg, 1)).toLocaleString("id-ID", { maximumFractionDigits: 1 })}× rata-rata bulanan pada rentang ini.`,
    });
  }
  const mitra = (data.customerTypes ?? []).find((c) => c.customer_type === "MITRA");
  const units = (data.customerTypes ?? []).reduce((s, c) => s + Number(c.total_units), 0);
  if (mitra && units) {
    out.push({
      icon: Users,
      title: `Mitra: ${Math.round((Number(mitra.total_units) / units) * 100)}% unit terjual`,
      desc: `${formatNumber(mitra.total_transactions)} nota mitra/sekolah. Pesanan ini tidak dihitung dalam stok minimum karena dipesan khusus.`,
    });
  }
  const s = data.summary;
  if (s) {
    out.push({
      icon: PackageSearch,
      title: `${formatNumber(s.kritis_count + s.menipis_count)} ukuran perlu dipesan`,
      desc: `${formatNumber(s.kritis_count)} kritis dan ${formatNumber(s.menipis_count)} menipis terhadap stok minimum hasil prediksi${
        s.last_forecast_at ? ` (diperbarui ${new Date(s.last_forecast_at).toLocaleDateString("id-ID", { day: "numeric", month: "short" })})` : " (prediksi belum pernah dibuat)"
      }.`,
    });
  }
  return out;
}

export default function Insights() {
  const [period, setPeriod] = useState("12 bulan");
  const [level, setLevel] = useState(levels[0]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    const params = { startDate: isoDate(-PERIODS[period]) };
    if (level !== levels[0]) params.schoolLevel = level;
    api
      .get("/insights", { params })
      .then(({ data: res }) => {
        if (!alive) return;
        setData(res.data);
        setError(false);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [period, level, reload]);

  const totals = useMemo(() => {
    const rows = data?.customerTypes ?? [];
    const sum = (k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
    return { revenue: sum("total_revenue"), units: sum("total_units"), trx: sum("total_transactions") };
  }, [data]);

  const kpis = data
    ? [
        { label: "Omzet", value: compactRupiah(totals.revenue), sub: `${period} terakhir` },
        { label: "Unit terjual", value: `${formatNumber(totals.units)} pcs`, sub: `${formatNumber(totals.trx)} nota` },
        {
          label: "Rata-rata / nota",
          value: compactRupiah(totals.trx ? totals.revenue / totals.trx : 0),
          sub: `${(totals.trx ? totals.units / totals.trx : 0).toLocaleString("id-ID", { maximumFractionDigits: 1 })} pcs per nota`,
        },
        {
          label: "Perlu dipesan",
          value: `${formatNumber((data.summary?.kritis_count ?? 0) + (data.summary?.menipis_count ?? 0))} ukuran`,
          sub: `dari ${formatNumber(data.summary?.total_skus ?? 0)} SKU`,
        },
      ]
    : [];

  return (
    <>
      <PageHeader pretitle="Analisis · data transaksi toko" title="Insight Bisnis">
        <Segmented label="Rentang waktu" options={Object.keys(PERIODS)} value={period} onChange={setPeriod} className="[&>button]:py-1.5" />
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
      </PageHeader>

      {error ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <TriangleAlert size={22} aria-hidden className="text-warning" />
          <p className="max-w-[46ch] text-pretty text-body text-fg">Insight belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.</p>
          <button type="button" className="btn-secondary" onClick={() => setReload((n) => n + 1)}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      ) : !data ? (
        <p role="status" className="text-body-sm text-fg-secondary">
          Memuat insight…
        </p>
      ) : (
        <>
          <Card as="dl" aria-label={`Ringkasan ${period}`} className="grid grid-cols-2 lg:grid-cols-4">
            {kpis.map((k, i) => (
              <div
                key={k.label}
                className={cx(
                  "flex flex-col gap-1 border-line px-5 py-4",
                  i % 2 === 1 && "border-l",
                  i >= 2 && "border-t lg:border-t-0",
                  i === 2 && "lg:border-l",
                )}
              >
                <dt className="text-small text-fg-secondary">{k.label}</dt>
                <dd className="tabular text-heading font-bold tracking-[-0.018em] text-fg">{k.value}</dd>
                <dd className="text-small font-medium text-fg-secondary">{k.sub}</dd>
              </div>
            ))}
          </Card>

          <div className="flex flex-col gap-4 xl:flex-row">
            <MonthlyTrend rows={data.monthlyTrend ?? []} periodLabel={`${period} terakhir`} />
            <Card aria-labelledby="temuan-utama" className="flex flex-col xl:w-[400px] xl:shrink-0">
              <CardHeader id="temuan-utama" title="Temuan utama" />
              <ul>
                {findings(data).map((ins, i) => {
                  const Icon = ins.icon;
                  return (
                    <li key={ins.title} className={cx("flex gap-3 px-5 py-3.5", i > 0 && "border-t border-line")}>
                      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-soft text-brand">
                        <Icon size={16} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-body-sm font-semibold text-fg">{ins.title}</span>
                        <span className="text-small leading-normal text-fg-secondary [text-wrap:pretty]">{ins.desc}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>

          <div className="flex flex-col gap-4 xl:flex-row">
            <TopProducts rows={data.topProducts ?? []} />
            <SalesMix customers={data.customerTypes ?? []} payments={data.paymentMethods ?? []} />
          </div>
        </>
      )}

      <p className="flex items-center gap-1.5 text-small text-fg-secondary">
        <Info size={14} aria-hidden className="shrink-0" />
        Angka dihitung dari data transaksi toko. Filter jenjang hanya berlaku untuk produk terlaris. Identitas pelanggan tidak disimpan.
      </p>
    </>
  );
}
