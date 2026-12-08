import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PackagePlus, Plus, RefreshCw, Shirt, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, LegendItem, PageHeader, Segmented } from "../../components/ui";
import { cx, th, td } from "../../lib/ui-helpers";
import {
  alertTone,
  compactRupiah,
  displayName,
  formatNumber,
  formatRupiah,
  isoDate,
  monthLabel,
  productBase,
} from "../../lib/inventory";

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });

function change(now, before) {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

function StatCard({ label, value, delta, sub, period = "30 hari", goodWhenUp = true }) {
  const up = delta != null && delta >= 0;
  const good = delta == null ? true : up === goodWhenUp;
  const TrendIcon = up ? TrendingUp : TrendingDown;
  return (
    <Card as="article" className="flex flex-col gap-2.5 p-5">
      <div className="flex items-center gap-2">
        <h2 className="eyebrow flex-1">{label}</h2>
        <span className="text-small text-fg-secondary">{period}</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">{value}</span>
        {delta != null && (
          <span className={cx("inline-flex items-center gap-[3px] text-body-sm font-semibold", good ? "text-brand" : "text-danger")}>
            {delta > 0 ? "+" : ""}
            {delta}%
            <TrendIcon size={15} aria-hidden />
          </span>
        )}
      </p>
      <p className="text-small text-fg-secondary">{sub}</p>
    </Card>
  );
}

function TrendChart({ months }) {
  const [metric, setMetric] = useState("Unit");
  const key = metric === "Unit" ? "total_units" : metric === "Omzet" ? "total_revenue" : "total_transactions";
  const values = months.map((m) => Number(m[key]) || 0);
  const max = Math.max(1, ...values);
  const fmt = (v) => (metric === "Omzet" ? compactRupiah(v).replace("Rp ", "") : formatNumber(v));

  return (
    <Card aria-labelledby="chart-tren" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="chart-tren" title="Penjualan 12 bulan terakhir">
        <Segmented label="Ukuran" size="sm" options={["Unit", "Nota", "Omzet"]} value={metric} onChange={setMetric} />
      </CardHeader>
      {months.length === 0 ? (
        <p className="p-5 text-body-sm text-fg-secondary">Belum ada transaksi dalam 12 bulan terakhir.</p>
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
    </Card>
  );
}

const customerColors = { UMUM: "var(--brand)", MITRA: "var(--brand-accent)" };
const customerNames = { UMUM: "Pembeli umum", MITRA: "Mitra / sekolah" };

function CustomerDonut({ rows }) {
  const total = rows.reduce((s, r) => s + (Number(r.total_units) || 0), 0);
  const r = 64.5;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <Card aria-labelledby="chart-pembeli" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="chart-pembeli" title="Unit terjual per pembeli">
        <span className="text-small text-fg-secondary">12 bulan</span>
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
      <p className="border-t border-line px-5 py-3 text-small text-fg-secondary">
        Stok minimum hanya menghitung pembeli umum; pesanan mitra dipesan khusus.
      </p>
    </Card>
  );
}

function RecentTransactions({ rows }) {
  return (
    <Card aria-labelledby="trx-terbaru" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="trx-terbaru" title="Transaksi terbaru">
        <Link to="/penjualan" className="link-hover text-body-sm font-medium text-brand">
          Lihat semua<span className="sr-only"> penjualan</span>
        </Link>
      </CardHeader>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-body-sm">
          <thead className="bg-subtle">
            <tr>
              <th scope="col" className={cx(th, "w-[132px]")}>No. nota</th>
              <th scope="col" className={th}>Barang</th>
              <th scope="col" className={cx(th, "w-[110px]")}>Pembeli</th>
              <th scope="col" className={cx(th, "w-12 text-right")}>Qty</th>
              <th scope="col" className={cx(th, "w-[110px] text-right")}>Total</th>
              <th scope="col" className={cx(th, "w-[72px] text-right")}>Tanggal</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr className="border-t border-line">
                <td colSpan={6} className="px-5 py-8 text-center text-fg-secondary">
                  Belum ada transaksi.
                </td>
              </tr>
            )}
            {rows.map((t) => (
              <tr key={t.id} className="row-hover border-t border-line">
                <td className={cx(td, "tabular whitespace-nowrap font-mono text-small text-fg-secondary")}>{t.transaction_code}</td>
                <td className={cx(td, "text-fg")}>
                  <span className="line-clamp-1">{t.items_summary || "—"}</span>
                </td>
                <td className={td}>
                  {t.customer_code === "UMUM" ? <Badge>Umum</Badge> : <Badge tone="brand">{t.customer_code}</Badge>}
                </td>
                <td className={cx(td, "tabular text-right text-fg")}>{formatNumber(t.total_qty ?? 0)}</td>
                <td className={cx(td, "tabular whitespace-nowrap text-right font-medium text-fg")}>
                  {formatRupiah(Number(t.total_amount) || 0)}
                </td>
                <td className={cx(td, "tabular whitespace-nowrap text-right text-fg-secondary")}>
                  {dateFmt.format(new Date(t.transaction_date))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const rank = { KRITIS: 0, MENIPIS: 1, AMAN: 2 };

function LowStock({ rows }) {
  const shown = [...rows].sort((a, b) => rank[a.alert_status] - rank[b.alert_status] || a.current_stock - b.current_stock).slice(0, 6);
  return (
    <Card aria-labelledby="stok-menipis" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="stok-menipis" title="Perlu dipesan">
        <Badge tone="danger" className="rounded-lg font-bold">
          {formatNumber(rows.length)}
          <span className="sr-only"> ukuran</span>
        </Badge>
      </CardHeader>
      {shown.length === 0 ? (
        <p className="px-5 py-6 text-body-sm text-fg-secondary">Semua stok di atas stok minimum.</p>
      ) : (
        <ul>
          {shown.map((item, i) => (
            <li key={item.id} className={cx("flex items-center gap-3 px-5 py-3", i > 0 && "border-t border-line")}>
              <span aria-hidden className="grid size-[34px] shrink-0 place-items-center rounded-md bg-muted text-fg-secondary">
                <Shirt size={17} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-body-sm font-semibold text-fg">{displayName(productBase(item.full_name))}</span>
                <span className="text-small text-fg-secondary">
                  Uk. {item.size} · min {item.min_stock} · pesan {formatNumber(item.recommended_restock_qty)}
                </span>
              </span>
              <Badge tone={alertTone[item.alert_status]} className="tabular py-[3px]">
                {item.current_stock} {item.unit}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <Link to="/stok-masuk" className="link-hover border-t border-line px-5 py-3 text-body-sm font-medium text-brand">
        Catat stok masuk
      </Link>
    </Card>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    const today = isoDate(0);
    const meta = (params) => api.get("/transactions", { params: { ...params, limit: 1 } }).then((r) => r.data.meta);
    const [now, before, insights, recent, low] = await Promise.all([
      meta({ startDate: isoDate(-29), endDate: today }),
      meta({ startDate: isoDate(-59), endDate: isoDate(-30) }),
      api.get("/insights", { params: { startDate: isoDate(-365) } }).then((r) => r.data.data),
      api.get("/transactions", { params: { limit: 6 } }).then((r) => r.data.data ?? []),
      api.get("/products/low-stock").then((r) => r.data.data ?? []),
    ]);
    return { now, before, insights, recent, low };
  }, []);

  const refresh = useCallback(() => {
    setError(false);
    load().then(setData, () => setError(true));
  }, [load]);

  useEffect(() => {
    let alive = true;
    load().then(
      (d) => alive && setData(d),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [load]);

  const summary = data?.insights?.summary;
  const months = (data?.insights?.monthlyTrend ?? []).slice(-12);

  return (
    <>
      <PageHeader pretitle={`Ringkasan · ${new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" })}`} title="Dasbor Toko">
        <Link to="/stok-masuk" className="btn-secondary">
          <PackagePlus size={16} aria-hidden />
          Stok Masuk
        </Link>
        <Link to="/penjualan" className="btn-primary">
          <Plus size={16} aria-hidden />
          Catat Penjualan
        </Link>
      </PageHeader>

      {error ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <TriangleAlert size={22} aria-hidden className="text-warning" />
          <p className="max-w-[46ch] text-pretty text-body text-fg">Ringkasan toko belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.</p>
          <button type="button" className="btn-secondary" onClick={refresh}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      ) : !data ? (
        <p role="status" className="text-body-sm text-fg-secondary">
          Memuat ringkasan toko…
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Omzet"
              value={compactRupiah(data.now.totalRevenue)}
              delta={change(data.now.totalRevenue, data.before.totalRevenue)}
              sub={`vs ${compactRupiah(data.before.totalRevenue)} 30 hari sebelumnya`}
            />
            <StatCard
              label="Unit terjual"
              value={`${formatNumber(data.now.totalItems)} pcs`}
              delta={change(data.now.totalItems, data.before.totalItems)}
              sub={`vs ${formatNumber(data.before.totalItems)} pcs 30 hari sebelumnya`}
            />
            <StatCard
              label="Nota"
              value={formatNumber(data.now.total)}
              delta={change(data.now.total, data.before.total)}
              sub={`${formatNumber(data.now.partnerCount)} nota dari mitra / sekolah`}
            />
            <StatCard
              label="Perlu dipesan"
              period="saat ini"
              value={`${formatNumber((summary?.kritis_count ?? 0) + (summary?.menipis_count ?? 0))} ukuran`}
              sub={`${formatNumber(summary?.kritis_count ?? 0)} kritis · dari ${formatNumber(summary?.total_skus ?? 0)} SKU`}
            />
          </div>

          <div className="flex flex-col gap-4 xl:flex-row">
            <TrendChart months={months} />
            <CustomerDonut rows={data.insights?.customerTypes ?? []} />
          </div>

          <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
            <RecentTransactions rows={data.recent} />
            <LowStock rows={data.low} />
          </div>
        </>
      )}
    </>
  );
}
