import { useState } from "react";
import toast from "react-hot-toast";
import { CalendarRange, ChevronDown, ExternalLink, Info, MessageCircle, Ruler } from "lucide-react";
import { Card, CardHeader, LegendItem, PageHeader, Segmented } from "../../components/ui";
import { cx } from "../../lib/ui-helpers";
import { insightKpis, keyInsights, monthlyTrend, stockMovement, topProducts } from "../../data/mock";

const insightIcons = { "calendar-range": CalendarRange, ruler: Ruler, "message-circle": MessageCircle };
const levels = ["Semua jenjang", "SD", "SMP", "SMA/SMK", "Pramuka"];
const streamlitUrl = import.meta.env.VITE_STREAMLIT_URL;

const fmt = (n) =>
  n >= 1000 ? `${(n / 1000).toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}rb` : String(n);

function MonthlyTrend() {
  const max = Math.max(...monthlyTrend.map(([, v]) => v));
  return (
    <Card aria-labelledby="tren-bulanan" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="tren-bulanan" title="Tren penjualan bulanan" className="flex-wrap">
        <span className="text-small text-fg-secondary">stel terjual · Des 2025 – Nov 2026</span>
      </CardHeader>
      <ol
        aria-label="Stel terjual per bulan"
        className="flex h-[280px] items-end gap-1.5 p-5 sm:gap-2.5"
      >
        {monthlyTrend.map(([m, v]) => {
          const peak = v >= 1500;
          const mid = v >= 600 && !peak;
          return (
            <li key={m} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
              <span className={cx("tabular text-caption font-semibold", peak ? "text-brand" : "text-fg-secondary")}>
                <span className="sr-only">{m}: </span>
                {fmt(v)}
              </span>
              <span
                aria-hidden
                className={cx("w-full rounded-t-[3px]", peak ? "bg-brand-strong" : mid ? "bg-brand-mid" : "bg-brand-accent")}
                style={{ height: `${(v / max) * 190}px` }}
              />
              <span aria-hidden className="text-caption text-fg-secondary">
                {m}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function TopProducts() {
  const max = topProducts[0][1];
  return (
    <Card aria-labelledby="produk-terlaris" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="produk-terlaris" title="Produk terlaris">
        <span className="text-small text-fg-secondary">12 bulan · stel</span>
      </CardHeader>
      <ol className="flex flex-col gap-3 p-5">
        {topProducts.map(([name, v], i) => (
          <li key={name} className="flex items-center gap-3">
            <span className="tabular w-3.5 text-small font-semibold text-fg-secondary">{i + 1}</span>
            <span className="w-[120px] shrink-0 text-body-sm text-fg sm:w-[190px]">{name}</span>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span
                aria-hidden
                className={cx("h-3.5 rounded-sm", i < 2 ? "bg-brand" : "bg-brand-accent")}
                style={{ width: `${(v / max) * 100}%`, maxWidth: "calc(100% - 3rem)" }}
              />
              <span className="tabular text-small font-semibold text-fg">{v}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function StockMovement() {
  const max = Math.max(...stockMovement.flatMap(([, a, b]) => [a, b]));
  return (
    <Card aria-labelledby="pergerakan-stok" className="flex min-w-0 flex-1 flex-col">
      <CardHeader id="pergerakan-stok" title="Pergerakan stok">
        <LegendItem color="var(--brand-accent)" label="Masuk" />
        <LegendItem color="var(--brand-strong)" label="Keluar" />
      </CardHeader>
      <ol aria-label="Stok masuk dan keluar per bulan, dalam pcs" className="flex min-h-[240px] flex-1 items-end gap-3.5 p-5">
        {stockMovement.map(([m, inQty, outQty]) => (
          <li key={m} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span className="sr-only">
              {m}: masuk {inQty} pcs, keluar {outQty} pcs
            </span>
            <span aria-hidden className="flex w-full items-end gap-[3px]">
              <span className="flex-1 rounded-t-[2px] bg-brand-accent" style={{ height: `${(inQty / max) * 170}px` }} />
              <span className="flex-1 rounded-t-[2px] bg-brand-strong" style={{ height: `${(outQty / max) * 170}px` }} />
            </span>
            <span aria-hidden className="text-caption text-fg-secondary">
              {m}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default function Insights() {
  const [period, setPeriod] = useState("12 bulan");
  const [level, setLevel] = useState(levels[0]);

  return (
    <>
      <PageHeader pretitle="Analisis · Diperbarui 1 Des, 10:40" title="Insight Bisnis">
        <Segmented label="Rentang waktu" options={["30 hari", "90 hari", "12 bulan"]} value={period} onChange={setPeriod} className="[&>button]:py-1.5" />
        <div className="relative">
          <label htmlFor="kategori" className="sr-only">
            Kategori
          </label>
          <select
            id="kategori"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="input appearance-none py-2 pr-9 text-fg"
          >
            {levels.map((l) => (
              <option key={l} value={l}>
                Kategori: {l}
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

      <Card as="dl" aria-label="Ringkasan 12 bulan" className="grid grid-cols-2 lg:grid-cols-4">
        {insightKpis.map((k, i) => (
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
            <dd className={cx("text-small font-medium", k.good ? "text-brand" : "text-fg-secondary")}>{k.sub}</dd>
          </div>
        ))}
      </Card>

      <div className="flex flex-col gap-4 xl:flex-row">
        <MonthlyTrend />
        <Card aria-labelledby="temuan-utama" className="flex flex-col xl:w-[400px] xl:shrink-0">
          <CardHeader id="temuan-utama" title="Temuan utama" />
          <ul>
            {keyInsights.map((ins, i) => {
              const Icon = insightIcons[ins.icon];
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
        <TopProducts />
        <StockMovement />
      </div>

      <p className="flex items-center gap-1.5 text-small text-fg-secondary">
        <Info size={14} aria-hidden className="shrink-0" />
        Angka diolah layanan AI dari data transaksi toko. Identitas pelanggan tidak disimpan.
      </p>
    </>
  );
}
