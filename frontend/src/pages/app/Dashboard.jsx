import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, BarChart3, LayoutDashboard, PackagePlus, Plus, RefreshCw, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, PageHeader } from "../../components/ui";
import AnalysisSection from "../../components/AnalysisSection";
import { cx, th, td } from "../../lib/ui-helpers";
import {
  alertTone,
  compactRupiah,
  displayName,
  formatNumber,
  formatRupiah,
  formatUnits,
  isoDate,
  productBase,
  sumByUnit,
  unitBreakdown,
} from "../../lib/inventory";

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });

function change(now, before) {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Memuat ringkasan toko" className="flex flex-col gap-4">
      <span className="sr-only">Memuat ringkasan toko…</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="flex flex-col gap-3 p-5">
            <div className="h-3.5 w-24 rounded bg-muted motion-safe:animate-pulse" />
            <div className="h-8 w-32 rounded bg-muted motion-safe:animate-pulse" />
            <div className="h-3 w-40 rounded bg-subtle motion-safe:animate-pulse" />
          </Card>
        ))}
      </div>
      <div className="flex flex-col gap-4 xl:flex-row">
        <Card className="h-[260px] flex-1 p-5">
          <div className="h-4 w-40 rounded bg-muted motion-safe:animate-pulse" />
          <div className="mt-5 grid grid-cols-6 gap-2">
            {Array.from({ length: 18 }).map((_, i) => (
              <div key={i} className="h-9 rounded-md bg-subtle motion-safe:animate-pulse" />
            ))}
          </div>
        </Card>
        <div className="h-[260px] rounded-xl bg-brand-strong/90 p-5 xl:w-[400px] xl:shrink-0">
          <div className="h-3.5 w-36 rounded bg-white/15 motion-safe:animate-pulse" />
          <div className="mt-3 h-7 w-44 rounded bg-white/20 motion-safe:animate-pulse" />
          <div className="mt-6 flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-8 rounded bg-white/10 motion-safe:animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, delta, sub, period = "30 hari", goodWhenUp = true, delay = 0 }) {
  const up = delta != null && delta >= 0;
  const good = delta == null ? true : up === goodWhenUp;
  const TrendIcon = up ? TrendingUp : TrendingDown;
  return (
    <Card
      as="article"
      style={{ "--stagger-delay": `${delay}ms` }}
      className="stagger-item flex flex-col gap-2.5 p-5 transition-colors duration-150 hover:border-brand-accent/70"
    >
      <div className="flex items-center gap-2">
        <h2 className="eyebrow flex-1">{label}</h2>
        <span className="text-small text-fg-secondary">{period}</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="tabular text-display-sm font-bold tracking-[-0.02em] text-fg">{value}</span>
        {delta != null && (
          <span className={cx("inline-flex items-center gap-[3px] text-body-sm font-semibold", good ? "text-brand" : "text-danger")}>
            <span className="sr-only">{up ? "Naik" : "Turun"} </span>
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

const SIZE_ORDER = ["S", "M", "L", "XL", "XXL"];
const LEVEL_ROWS = [
  { key: "SD", label: "SD" },
  { key: "SMP", label: "SMP" },
  { key: "SMA", label: "SMA/SMK" },
  { key: "PRAMUKA", label: "Pramuka" },
];

function matchLevel(product) {
  const raw = `${product.school_level || ""} ${product.category || ""}`.toUpperCase();
  if (raw.includes("PRAMUKA")) return "PRAMUKA";
  if (raw.includes("SMA") || raw.includes("SMK")) return "SMA";
  if (raw.includes("SMP")) return "SMP";
  if (raw.includes("SD")) return "SD";
  return null;
}

function matrixCellTone(cell) {
  if (!cell) return "bg-subtle text-fg-placeholder";
  if (cell.kritis > 0) return "border border-danger/25 bg-danger-bg text-danger";
  if (cell.menipis > 0) return "border border-warning/25 bg-warning-bg text-warning";
  return "bg-brand-soft text-brand-strong";
}

function StockSizeMatrix({ products }) {
  const sizesSet = new Set();
  const cells = new Map();

  for (const p of products) {
    const lvl = matchLevel(p);
    const sz = String(p.size || "").trim().toUpperCase();
    if (!lvl || !sz || sz === "ALL" || sz === "ALL SIZE") continue;
    sizesSet.add(sz);
    const k = `${lvl}:${sz}`;
    const cell = cells.get(k) ?? { stock: 0, kritis: 0, menipis: 0, aman: 0 };
    cell.stock += Number(p.current_stock) || 0;
    if (p.alert_status === "KRITIS") cell.kritis += 1;
    else if (p.alert_status === "MENIPIS") cell.menipis += 1;
    else cell.aman += 1;
    cells.set(k, cell);
  }

  const sizes = [...sizesSet]
    .sort((a, b) => {
      const ia = SIZE_ORDER.indexOf(a);
      const ib = SIZE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, "id", { numeric: true });
    })
    .slice(0, 8);

  return (
    <Card aria-labelledby="peta-stok" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="peta-stok" title="Peta stok per ukuran">
        <Link to="/produk" className="link-hover text-body-sm font-medium text-brand">
          Semua produk
        </Link>
      </CardHeader>
      {sizes.length === 0 ? (
        <p className="px-5 py-8 text-body-sm text-fg-secondary">Belum ada data ukuran untuk dipetakan.</p>
      ) : (
        <div className="px-5 pb-4 pt-3">
          <p className="mb-3 text-small leading-snug text-fg-secondary">
            Total stok tiap jenjang dan ukuran. Warna sel mengikuti status terburuk.
          </p>
          <div className="overflow-x-auto pb-1">
            <table className="w-full min-w-[440px] border-separate border-spacing-1.5 text-center text-small">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 w-20 bg-surface pr-2 text-left text-caption font-semibold text-fg-secondary">
                    Jenjang
                  </th>
                  {sizes.map((sz) => (
                    <th key={sz} scope="col" className="pb-1 text-caption font-semibold text-fg-secondary">
                      {sz}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LEVEL_ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" className="sticky left-0 z-10 bg-surface pr-2 text-left text-body-sm font-medium text-fg">
                      {row.label}
                    </th>
                    {sizes.map((sz) => {
                      const cell = cells.get(`${row.key}:${sz}`);
                      const title = cell
                        ? `${row.label} ukuran ${sz}: total stok ${formatNumber(cell.stock)} unit · ${cell.kritis} kritis, ${cell.menipis} menipis, ${cell.aman} aman`
                        : `${row.label} ukuran ${sz}: tidak ada varian`;
                      return (
                        <td key={sz} className="p-0">
                          <span
                            role="img"
                            aria-label={title}
                            title={title}
                            className={cx(
                              "tabular inline-flex h-10 w-full min-w-[44px] items-center justify-center rounded-lg px-1.5 font-semibold",
                              matrixCellTone(cell),
                            )}
                          >
                            {cell ? formatNumber(cell.stock) : "—"}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-5 py-3 text-caption text-fg-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-xs border border-danger/30 bg-danger-bg" />
          Ada yang kritis
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-xs border border-warning/30 bg-warning-bg" />
          Ada yang menipis
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-xs bg-brand-soft" />
          Semua aman
        </span>
      </div>
    </Card>
  );
}

function ForecastRestockCard({ forecast }) {
  const recs = (forecast?.stockRecommendations ?? []).filter((r) => Number(r.recommended_order_qty) > 0).slice(0, 4);
  const totalUnits = Number(forecast?.summary?.totalRestockUnits) || 0;
  const skusToRestock = Number(forecast?.summary?.totalSkusToRestock) || 0;
  const weeksAhead = Number(forecast?.weeksAhead) || 4;
  const restockSplit = unitBreakdown(
    sumByUnit(
      (forecast?.stockRecommendations ?? []).filter((r) => Number(r.recommended_order_qty) > 0),
      (r) => r.recommended_order_qty,
    ),
  );
  const peak = (forecast?.weeklyForecasts ?? forecast?.forecasts ?? []).reduce(
    (best, cur) => ((Number(cur.predicted_units ?? cur.predicted_transactions) || 0) > (Number(best?.predicted_units ?? best?.predicted_transactions) || 0) ? cur : best),
    null,
  );

  return (
    <section
      aria-labelledby="rencana-restock"
      className="on-dark flex flex-col gap-4 rounded-xl bg-brand-strong p-5 text-fg-on-brand xl:w-[400px] xl:shrink-0"
    >
      <div className="flex flex-col gap-1">
        <p className="text-caption font-semibold uppercase tracking-[0.06em] text-brand-accent">
          Rekomendasi restock · {weeksAhead} minggu
        </p>
        <h2 id="rencana-restock" className="tabular text-heading font-bold tracking-[-0.02em] text-fg-on-brand">
          {totalUnits > 0 ? `Siapkan ${formatUnits(totalUnits)}` : "Belum ada rencana restock"}
        </h2>
        {totalUnits > 0 && (skusToRestock > 0 || restockSplit) && (
          <p className="tabular text-small text-brand-tint">
            {[
              skusToRestock > 0 ? `${formatNumber(skusToRestock)} ukuran perlu dipesan` : null,
              restockSplit,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {peak?.week_start && (
          <p className="text-small text-brand-tint">
            Puncak permintaan sekitar {dateFmt.format(new Date(peak.week_start))}
            {peak.season_phase ? ` · ${peak.season_phase}` : ""}
          </p>
        )}
      </div>

      {recs.length === 0 ? (
        <p className="text-body-sm text-brand-tint">
          Jalankan prediksi 4 minggu untuk melihat daftar ukuran prioritas yang perlu dipesan.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-white/10">
          {recs.map((r) => (
            <li key={r.id || r.sku_code} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body-sm font-semibold text-fg-on-brand">{displayName(productBase(r.full_name))}</span>
                <span className="text-small text-brand-tint">
                  Uk. {r.size} · stok {formatNumber(r.current_stock)} {r.unit || "pcs"}
                </span>
              </span>
              <span className="tabular shrink-0 font-mono text-body-sm font-bold text-brand-accent">
                +{formatNumber(r.recommended_order_qty)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Link
        to="/prediksi"
        className="mt-auto inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-surface px-4 py-2.5 text-body-sm font-semibold text-brand-strong transition-[background-color,transform] duration-150 ease-out hover:bg-brand-soft active:scale-[0.97]"
      >
        Lihat detail prediksi
        <ArrowRight size={15} aria-hidden />
      </Link>
    </section>
  );
}

const rank = { KRITIS: 0, MENIPIS: 1, AMAN: 2 };

function daysLeftByProduct(insight) {
  const map = new Map();
  for (const ins of insight?.sections?.["stok-menipis"]?.insights ?? []) {
    if (ins.rule === "stock_critical" && ins.data?.product_id && ins.data.days_left != null) {
      map.set(ins.data.product_id, Math.max(1, Math.round(ins.data.days_left)));
    }
  }
  return map;
}

function LowStock({ rows, insight }) {
  const sorted = [...rows].sort((a, b) => rank[a.alert_status] - rank[b.alert_status] || a.current_stock - b.current_stock);
  const topFive = sorted.slice(0, 5);
  const remaining = Math.max(0, sorted.length - topFive.length);
  const daysLeft = daysLeftByProduct(insight);

  return (
    <Card aria-labelledby="stok-menipis" className="flex flex-col xl:w-[400px] xl:shrink-0">
      <CardHeader id="stok-menipis" title="Perlu dipesan">
        <Badge tone="danger" className="rounded-lg font-bold">
          {formatNumber(rows.length)}
          <span className="sr-only"> ukuran</span>
        </Badge>
      </CardHeader>
      {topFive.length === 0 ? (
        <p className="px-5 py-6 text-body-sm text-fg-secondary">Semua stok di atas stok minimum.</p>
      ) : (
        <ul aria-label={`5 ukuran paling mendesak dari ${sorted.length} yang perlu dipesan`}>
          {topFive.map((item, i) => {
            const target = Math.max(1, (Number(item.min_stock) || 10) * 2);
            const pct = Math.min(100, Math.max(4, Math.round(((Number(item.current_stock) || 0) / target) * 100)));
            const isCritical = item.alert_status === "KRITIS";
            return (
              <li key={item.id} className={cx("flex flex-col gap-2 px-5 py-3", i > 0 && "border-t border-line")}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-body-sm font-semibold text-fg">{displayName(productBase(item.full_name))}</span>
                    <span className="text-small text-fg-secondary">
                      Uk. {item.size} · min {item.min_stock} · pesan {formatNumber(item.recommended_restock_qty)} {item.unit || "pcs"}
                      {daysLeft.has(item.id) && (
                        <span className="font-medium text-danger"> · habis ±{daysLeft.get(item.id)} hari</span>
                      )}
                    </span>
                  </span>
                  <Badge tone={alertTone[item.alert_status]} className="tabular py-[3px]">
                    {item.current_stock} {item.unit}
                  </Badge>
                </div>
                <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cx("h-full rounded-full", isCritical ? "bg-danger" : "bg-warning")}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-body-sm font-medium">
        <Link to="/stok-masuk" className="link-hover text-brand">
          Catat stok masuk
        </Link>
        {remaining > 0 && (
          <Link to="/prediksi" className="link-hover inline-flex items-center gap-1 text-small text-fg-secondary hover:text-fg">
            +{formatNumber(remaining)} lainnya
            <ArrowRight size={13} aria-hidden />
          </Link>
        )}
      </div>
    </Card>
  );
}

export default function Dashboard() {
  const location = useLocation();
  const navigate = useNavigate();
  const [tab, setTab] = useState(() => (location.hash === "#analisis" ? "analisis" : "ringkasan"));
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [insight, setInsight] = useState(null);

  const load = useCallback(async () => {
    const today = isoDate(0);
    const meta = (params) => api.get("/transactions", { params: { ...params, limit: 1 } }).then((r) => r.data.meta);
    const [now, before, recent, low, products, forecast] = await Promise.all([
      meta({ startDate: isoDate(-29), endDate: today }),
      meta({ startDate: isoDate(-59), endDate: isoDate(-30) }),
      api.get("/transactions", { params: { limit: 6 } }).then((r) => r.data.data ?? []),
      api.get("/products/low-stock").then((r) => r.data.data ?? []),
      api.get("/products", { params: { limit: 500 } }).then((r) => r.data.data ?? []).catch(() => []),
      api.get("/forecasts/latest").then((r) => r.data.data ?? null).catch(() => null),
    ]);
    return { now, before, recent, low, products, forecast };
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

  const kritis = (data?.low ?? []).filter((p) => p.alert_status === "KRITIS").length;
  const activeTab = location.hash === "#analisis" ? "analisis" : tab;

  function selectTab(key) {
    setTab(key);
    if (location.hash) navigate(location.pathname, { replace: true });
  }

  const tabs = [
    { key: "ringkasan", label: "Ringkasan 30 Hari", icon: LayoutDashboard },
    { key: "analisis", label: "Analisis & Smart Insight", icon: BarChart3 },
  ];

  return (
    <>
      <PageHeader
        pretitle={`Ringkasan · ${new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" })}`}
        title="Dasbor Toko"
        description="Pantau performa penjualan, peringatan stok, dan rekomendasi restock dalam satu halaman."
      >
        <Link to="/stok-masuk" className="btn-secondary">
          <PackagePlus size={16} aria-hidden />
          Catat Stok Masuk
        </Link>
        <Link to="/penjualan" className="btn-primary">
          <Plus size={16} aria-hidden />
          Catat Penjualan
        </Link>
      </PageHeader>

      <div
        role="tablist"
        aria-label="Bagian dasbor"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const next = activeTab === "ringkasan" ? "analisis" : "ringkasan";
          selectTab(next);
          document.getElementById(`dasbor-tab-${next}`)?.focus();
        }}
        className="flex w-fit flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`dasbor-tab-${t.key}`}
              aria-selected={active}
              aria-controls={`dasbor-panel-${t.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => selectTab(t.key)}
              className={cx(
                "inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-body-sm font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
                active ? "bg-brand text-fg-on-brand" : "text-fg-secondary hover:bg-subtle hover:text-fg",
              )}
            >
              <Icon size={15} aria-hidden />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div
        id="dasbor-panel-ringkasan"
        role="tabpanel"
        aria-labelledby="dasbor-tab-ringkasan"
        hidden={activeTab !== "ringkasan"}
        className={activeTab === "ringkasan" ? "flex flex-col gap-4" : "hidden"}
      >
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
          <DashboardSkeleton />
        ) : (
          <>
            <div className="-mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="eyebrow">30 hari terakhir</h2>
              <p className="text-small text-fg-secondary">Angka dibandingkan dengan 30 hari sebelumnya.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                delay={0}
                label="Omzet"
                value={compactRupiah(data.now.totalRevenue)}
                delta={change(data.now.totalRevenue, data.before.totalRevenue)}
                sub={`vs ${compactRupiah(data.before.totalRevenue)} 30 hari sebelumnya`}
              />
              <StatCard
                delay={50}
                label="Unit terjual"
                value={formatUnits(data.now.totalItems)}
                delta={change(data.now.totalItems, data.before.totalItems)}
                sub={[unitBreakdown(data.now.itemsByUnit), `vs ${formatUnits(data.before.totalItems)} 30 hari sebelumnya`]
                  .filter(Boolean)
                  .join(" · ")}
              />
              <StatCard
                delay={100}
                label="Nota"
                value={formatNumber(data.now.total)}
                delta={change(data.now.total, data.before.total)}
                sub={`${formatNumber(data.now.partnerCount)} nota dari mitra / sekolah`}
              />
              <StatCard
                delay={150}
                label="Perlu dipesan"
                period="saat ini"
                value={`${formatNumber(data.low.length)} ukuran`}
                sub={`${formatNumber(kritis)} kritis · ${formatNumber(data.low.length - kritis)} menipis`}
              />
            </div>

            <div className="flex flex-col gap-4 xl:flex-row xl:items-stretch">
              <StockSizeMatrix products={data.products} />
              <ForecastRestockCard forecast={data.forecast} />
            </div>

            <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
              <RecentTransactions rows={data.recent} />
              <LowStock rows={data.low} insight={insight} />
            </div>
          </>
        )}
      </div>

      <div
        id="dasbor-panel-analisis"
        role="tabpanel"
        aria-labelledby="dasbor-tab-analisis"
        hidden={activeTab !== "analisis"}
        className={activeTab === "analisis" ? "block" : "hidden"}
      >
        <AnalysisSection onInsight={setInsight} />
      </div>
    </>
  );
}
