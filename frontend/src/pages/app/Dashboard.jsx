import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PackagePlus, Plus, Shirt, TrendingDown, TrendingUp } from "lucide-react";
import { Badge, Card, CardHeader, ChannelBadge, LegendItem, PageHeader, Segmented } from "../../components/ui";
import { cx, th, td } from "../../lib/ui-helpers";
import { dashboardStats, levelShare, lowStock, monthlyTrend, recentTransactions, weeklyChannelSales } from "../../data/mock";

const barColor = { brand: "bg-brand", "brand-mid": "bg-brand-mid", warning: "bg-warning" };

function StatCard({ stat }) {
  const TrendIcon = stat.trend === "up" ? TrendingUp : TrendingDown;
  return (
    <Card as="article" className="flex flex-col gap-2.5 p-5">
      <div className="flex items-center gap-2">
        <h2 className="eyebrow flex-1">{stat.label}</h2>
        <span className="text-small text-fg-secondary">30 hari</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">{stat.value}</span>
        <span className={cx("inline-flex items-center gap-[3px] text-body-sm font-semibold", stat.tone === "good" ? "text-brand" : "text-danger")}>
          {stat.delta}
          <TrendIcon size={15} aria-hidden />
        </span>
      </p>
      <p className="text-small text-fg-secondary">{stat.sub}</p>
      <div className="h-1 rounded-xs bg-muted" role="presentation">
        <div className={cx("h-full rounded-xs", barColor[stat.bar])} style={{ width: `${stat.progress}%` }} />
      </div>
    </Card>
  );
}

const channelColors = ["var(--brand)", "var(--brand-accent)", "var(--brand-tint)"];
const channelNames = ["Toko fisik", "WhatsApp", "Shopee"];

function useChannelSeries(period) {
  return useMemo(() => {
    if (period === "Mingguan") return weeklyChannelSales.map((v, i) => ({ label: `M${i + 1}`, values: v }));
    if (period === "Bulanan") {
      const months = ["Sep", "Okt", "Nov", "Des"];
      return months.map((label, m) => ({
        label,
        values: [0, 1, 2].map((c) => weeklyChannelSales.slice(m * 4, m * 4 + 4).reduce((s, w) => s + w[c], 0)),
      }));
    }
    return monthlyTrend.map(([label, total]) => ({
      label,
      values: [Math.round(total * 0.55), Math.round(total * 0.3), Math.round(total * 0.15)],
    }));
  }, [period]);
}

function ChannelChart() {
  const [period, setPeriod] = useState("Mingguan");
  const series = useChannelSeries(period);
  const max = Math.max(...series.map((s) => s.values[0] + s.values[1] + s.values[2]));
  const total = series.reduce((s, x) => s + x.values[0] + x.values[1] + x.values[2], 0);

  return (
    <Card aria-labelledby="chart-kanal" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="chart-kanal" title="Penjualan per kanal">
        <Segmented label="Periode" size="sm" options={["Mingguan", "Bulanan", "Tahunan"]} value={period} onChange={setPeriod} />
      </CardHeader>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap gap-4">
          {channelNames.map((n, i) => (
            <LegendItem key={n} color={channelColors[i]} label={n} />
          ))}
        </div>
        <div
          role="img"
          aria-label={`Grafik batang bertumpuk penjualan ${period.toLowerCase()} per kanal, total ${total.toLocaleString("id-ID")} stel.`}
          className="flex h-[200px] items-end gap-1.5 sm:gap-3"
        >
          {series.map((s) => (
            <div key={s.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
              <div className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px]">
                {s.values.map((v, i) => (
                  <div key={i} style={{ height: `${(v / max) * 171}px`, background: channelColors[i] }} />
                ))}
              </div>
              <span className="text-caption text-fg-secondary">{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function LevelDonut() {
  const r = 64.5;
  const c = 2 * Math.PI * r;
  const offsets = levelShare.map((_, i) => levelShare.slice(0, i).reduce((sum, l) => sum + (l.pct / 100) * c, 0));
  return (
    <Card aria-labelledby="chart-jenjang" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="chart-jenjang" title="Penjualan per jenjang" />
      <div className="flex flex-1 flex-wrap items-center gap-6 p-5">
        <div className="relative size-[150px] shrink-0">
          <svg viewBox="0 0 150 150" className="size-full -rotate-90" aria-hidden>
            {levelShare.map((l, i) => {
              const len = (l.pct / 100) * c;
              return (
                <circle
                  key={l.level}
                  cx="75"
                  cy="75"
                  r={r}
                  fill="none"
                  stroke={l.color}
                  strokeWidth="21"
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offsets[i]}
                />
              );
            })}
          </svg>
          <p className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular text-heading font-bold text-fg">1.284</span>
            <span className="text-small text-fg-secondary">stel</span>
          </p>
        </div>
        <ul className="flex min-w-[9rem] flex-1 flex-col gap-3">
          {levelShare.map((l) => (
            <li key={l.level} className="flex items-center gap-2 text-body-sm text-fg">
              <span aria-hidden className="size-2.5 rounded-xs" style={{ background: l.color }} />
              <span className="flex-1">{l.level}</span>
              <span className="tabular font-semibold">{l.pct}%</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}


function RecentTransactions() {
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
              <th scope="col" className={cx(th, "w-24")}>No. nota</th>
              <th scope="col" className={th}>Produk</th>
              <th scope="col" className={cx(th, "w-16")}>Ukuran</th>
              <th scope="col" className={cx(th, "w-11 text-right")}>Qty</th>
              <th scope="col" className={cx(th, "w-24")}>Kanal</th>
              <th scope="col" className={cx(th, "w-[100px] text-right")}>Total</th>
              <th scope="col" className={cx(th, "w-16 text-right")}>Waktu</th>
            </tr>
          </thead>
          <tbody>
            {recentTransactions.map((t) => (
              <tr key={t.id} className="row-hover border-t border-line">
                <td className={cx(td, "tabular whitespace-nowrap text-fg-secondary")}>{t.id}</td>
                <td className={cx(td, "font-medium text-fg")}>{t.product}</td>
                <td className={cx(td, "text-fg")}>{t.size}</td>
                <td className={cx(td, "tabular text-right text-fg")}>{t.qty}</td>
                <td className={td}>
                  <ChannelBadge channel={t.channel} />
                </td>
                <td className={cx(td, "tabular whitespace-nowrap text-right font-medium text-fg")}>{t.total}</td>
                <td className={cx(td, "tabular text-right text-fg-secondary")}>{t.time}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function LowStock() {
  return (
    <Card aria-labelledby="stok-menipis" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="stok-menipis" title="Stok menipis">
        <Badge tone="danger" className="rounded-lg font-bold">
          7<span className="sr-only"> varian</span>
        </Badge>
      </CardHeader>
      <ul>
        {lowStock.map((item, i) => (
          <li key={item.name} className={cx("flex items-center gap-3 px-5 py-3", i > 0 && "border-t border-line")}>
            <span aria-hidden className="grid size-[34px] shrink-0 place-items-center rounded-md bg-muted text-fg-secondary">
              <Shirt size={17} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-body-sm font-semibold text-fg">{item.name}</span>
              <span className="text-small text-fg-secondary">{item.size}</span>
            </span>
            <Badge tone={item.qty < 10 ? "danger" : "warning"} className="tabular py-[3px]">
              {item.qty} pcs
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function Dashboard() {
  return (
    <>
      <PageHeader pretitle="Ringkasan · Desember 2026" title="Dasbor Toko">
        <Link to="/stok-masuk" className="btn-secondary">
          <PackagePlus size={16} aria-hidden />
          Stok Masuk
        </Link>
        <Link to="/penjualan" className="btn-primary">
          <Plus size={16} aria-hidden />
          Catat Penjualan
        </Link>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {dashboardStats.map((s) => (
          <StatCard key={s.label} stat={s} />
        ))}
      </div>

      <div className="flex flex-col gap-4 xl:flex-row">
        <ChannelChart />
        <LevelDonut />
      </div>

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <RecentTransactions />
        <LowStock />
      </div>
    </>
  );
}
