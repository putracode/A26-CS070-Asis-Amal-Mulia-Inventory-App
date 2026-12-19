import { ChevronDown, Info, Layers, ShieldAlert } from "lucide-react";
import { Badge, Card, CardHeader } from "./ui";
import { cx, td, th } from "../lib/ui-helpers";
import { displayName, formatNumber, productBase } from "../lib/inventory";

const dec3Fmt = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

const dec1Fmt = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const PRIORITY_GUIDE = {
  TINGGI: {
    tone: "danger",
    badgeLabel: "Tinggi",
    summaryLabel: "Risiko tinggi",
    action: "Jahit segera",
    description: "Stok tipis atau peluang permintaan tinggi. Prioritaskan untuk dijahit lebih dulu.",
    legendClassName: "border-danger/25 bg-danger-bg/50",
    dotClassName: "bg-danger",
  },
  SEDANG: {
    tone: "warning",
    badgeLabel: "Sedang",
    summaryLabel: "Risiko sedang",
    action: "Siapkan bahan & pantau",
    description: "Siapkan bahan jahit, lalu pantau stok dan permintaan 4 minggu ke depan.",
    legendClassName: "border-warning/25 bg-warning-bg/50",
    dotClassName: "bg-warning",
  },
  RENDAH: {
    tone: "neutral",
    badgeLabel: "Rendah",
    summaryLabel: "Risiko rendah",
    action: "Stok cukup",
    description: "Belum perlu dijahit; stok saat ini masih mencukupi.",
    legendClassName: "border-line bg-surface",
    dotClassName: "bg-fg-placeholder",
  },
};

function formatMetric(value) {
  const n = Number(value);
  return Number.isFinite(n) ? dec3Fmt.format(n) : "—";
}

function formatPointGain(delta) {
  const n = Number(delta);
  if (!Number.isFinite(n)) return "—";
  const points = Math.abs(n) <= 1 ? n * 100 : n;
  const sign = points > 0 ? "+" : "";
  return `${sign}${dec1Fmt.format(points)} poin F1`;
}

function formatSignedPoints(delta) {
  const n = Number(delta);
  if (!Number.isFinite(n)) return "—";
  const points = Math.abs(n) <= 1 ? n * 100 : n;
  const sign = points > 0 ? "+" : "";
  return `${sign}${dec1Fmt.format(points)} poin`;
}

function guideFor(riskLevel) {
  return PRIORITY_GUIDE[String(riskLevel || "").toUpperCase()] ?? null;
}

function RiskBadge({ riskLevel }) {
  const guide = guideFor(riskLevel);
  if (!guide) return <Badge tone="neutral">—</Badge>;
  return <Badge tone={guide.tone}>{guide.badgeLabel}</Badge>;
}

function AbcBadge({ abcClass }) {
  if (!abcClass) return <span className="text-caption text-fg-secondary">—</span>;
  const normalized = String(abcClass).trim();
  const tone = normalized === "Cepat" ? "brand" : "neutral";
  return (
    <Badge
      tone={tone}
      className={normalized === "Lambat" ? "bg-subtle text-fg-secondary ring-1 ring-inset ring-line" : undefined}
    >
      {normalized}
    </Badge>
  );
}

function isWinningComparisonRow(row, selectedModel) {
  if (!row || !selectedModel) return false;
  if (String(row.model || "").trim().toLowerCase() !== String(selectedModel).trim().toLowerCase()) {
    return false;
  }
  const fs = String(row.feature_set || "").toLowerCase();
  return !fs.includes("tanpa") && !fs.includes("baseline");
}

export default function DsRiskPredictionCard({ prediction, level }) {
  if (!prediction) return null;

  const counts = prediction.summary_counts ?? {
    total_sku: 0,
    high_risk_count: 0,
    medium_risk_count: 0,
    low_risk_count: 0,
  };
  const metrics = prediction.metrics_holdout_2026;
  const comparison = Array.isArray(prediction.model_comparison) ? prediction.model_comparison : [];
  const feSummary = Array.isArray(prediction.feature_engineering_summary)
    ? prediction.feature_engineering_summary
    : [];
  const limitations = Array.isArray(prediction.limitations) ? prediction.limitations : [];
  const rows = Array.isArray(prediction.top_priority_skus) ? prediction.top_priority_skus : [];
  const isLevelFiltered = Boolean(level && level !== "Semua jenjang");
  const horizonLabel = `${prediction.horizon_weeks || 4} minggu ke depan`;
  const f1Gain = Number(metrics?.f1_gain_from_fe);
  const hasAdminDetails = Boolean(
    metrics || comparison.length > 0 || feSummary.length > 0 || limitations.length > 0 || prediction.target_definition
  );

  return (
    <Card aria-labelledby="prediksi-risiko-ds" className="flex flex-col">
      <CardHeader id="prediksi-risiko-ds" title="Prediksi Risiko Stok & Prioritas Jahit">
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Model Data Science</Badge>
          {isLevelFiltered && <Badge tone="brand">Jenjang {level}</Badge>}
          <span className="tabular text-small text-fg-secondary">
            {prediction.period_label ? `${prediction.period_label} · ${horizonLabel}` : horizonLabel}
          </span>
        </span>
      </CardHeader>

      <div className="flex flex-col gap-4 border-b border-line bg-subtle/50 px-5 py-4">
        <p className="text-small leading-relaxed text-fg-secondary [text-wrap:pretty]">
          Gunakan daftar ini untuk menentukan ukuran mana yang perlu dijahit lebih dulu dalam {horizonLabel}, berdasarkan
          peluang permintaan dan stok saat ini.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="list" aria-label="Ringkasan jumlah SKU per tingkat risiko">
            <span
              role="listitem"
              className="tabular inline-flex items-center gap-1.5 rounded-md bg-danger-bg px-2.5 py-1 text-small font-semibold text-danger"
            >
              <ShieldAlert size={14} aria-hidden />
              Risiko tinggi: {formatNumber(counts.high_risk_count)} SKU
            </span>
            <span
              role="listitem"
              className="tabular inline-flex items-center gap-1.5 rounded-md bg-warning-bg px-2.5 py-1 text-small font-semibold text-warning"
            >
              Risiko sedang: {formatNumber(counts.medium_risk_count)} SKU
            </span>
            <span
              role="listitem"
              className="tabular inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-small font-semibold text-fg-secondary"
            >
              Risiko rendah: {formatNumber(counts.low_risk_count)} SKU
            </span>
          </div>

          <span className="tabular text-small text-fg-secondary">
            Total dipantau: <strong className="font-semibold text-fg">{formatNumber(counts.total_sku)} SKU</strong>
          </span>
        </div>

        <ul className="grid gap-2 sm:grid-cols-3" aria-label="Panduan tingkat risiko dan tindakan">
          {Object.entries(PRIORITY_GUIDE).map(([key, guide]) => (
            <li key={key} className={cx("rounded-lg border px-3 py-2.5", guide.legendClassName)}>
              <div className="flex items-center gap-2">
                <span className={cx("size-2 shrink-0 rounded-full", guide.dotClassName)} aria-hidden />
                <span className="text-small font-semibold text-fg">
                  {guide.summaryLabel} · {guide.action}
                </span>
              </div>
              <p className="mt-0.5 text-caption leading-snug text-fg-secondary">{guide.description}</p>
            </li>
          ))}
        </ul>

        <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface px-3.5 py-3 text-small leading-relaxed text-fg-secondary">
          <Info size={15} aria-hidden className="mt-0.5 shrink-0 text-brand" />
          <div className="flex flex-col gap-1 [text-wrap:pretty]">
            <p>
              <strong className="font-semibold text-fg">Stok & stok minimum mengikuti data toko saat ini.</strong>{" "}
              Peluang permintaan dihitung oleh model Data Science.
            </p>
            {prediction.synthetic_notice && <p>{prediction.synthetic_notice}</p>}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line px-5 pb-3 pt-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-body font-bold tracking-[-0.01em] text-fg">Daftar prioritas jahit</h3>
          <p className="text-small text-fg-secondary">Diurutkan dari risiko tertinggi.</p>
        </div>
        {rows.length > 0 && (
          <span className="tabular text-caption text-fg-secondary">
            {counts.total_sku > rows.length
              ? `Menampilkan ${formatNumber(rows.length)} dari ${formatNumber(counts.total_sku)} SKU`
              : `${formatNumber(rows.length)} SKU`}
          </span>
        )}
      </div>

      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[840px] border-collapse text-body-sm">
          <thead className="bg-subtle">
            <tr>
              <th scope="col" className={th}>
                SKU & produk
              </th>
              <th scope="col" className={cx(th, "w-[92px]")}>
                Kelas ABC
              </th>
              <th scope="col" className={cx(th, "w-[170px]")}>
                Stok saat ini / minimum
              </th>
              <th scope="col" className={cx(th, "w-[150px]")}>
                Peluang 4 minggu
              </th>
              <th scope="col" className={cx(th, "w-[104px]")}>
                Risiko
              </th>
              <th scope="col" className={th}>
                Yang perlu dilakukan
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className="border-t border-line">
                <td colSpan={6} className="px-5 py-8 text-center text-fg-secondary">
                  Belum ada SKU pada filter jenjang ini.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const base = productBase(row.full_name);
                const cleanName = displayName(base || row.full_name || row.sku_code);
                const unit = row.unit || "pcs";
                const probPct = Math.max(0, Math.min(100, Math.round(Number(row.demand_prob_4w || 0) * 100)));
                const cur = Number(row.current_stock ?? 0);
                const min = Number(row.min_stock ?? 0);
                const isCriticalStock = cur <= Math.floor(min / 2);
                const isLowStock = cur <= min;
                const guide = guideFor(row.risk_level);
                const probBarColor =
                  row.risk_level === "TINGGI"
                    ? "bg-danger"
                    : row.risk_level === "SEDANG"
                      ? "bg-warning"
                      : "bg-brand-accent";

                return (
                  <tr key={row.sku_code} className="row-hover border-t border-line align-top">
                    <td className={td}>
                      <div className="flex min-w-0 flex-col">
                        <span className="font-semibold text-fg">
                          {cleanName}
                          {row.size ? <span className="font-normal text-fg-secondary"> · Uk. {row.size}</span> : null}
                        </span>
                        <span className="tabular text-caption text-fg-secondary">
                          <span className="font-mono">{row.sku_code}</span>
                          {row.school_level ? ` · ${row.school_level}` : ""}
                        </span>
                      </div>
                    </td>
                    <td className={td}>
                      <AbcBadge abcClass={row.abc_class} />
                    </td>
                    <td className={cx(td, "tabular whitespace-nowrap")}>
                      <span
                        className={cx(
                          "font-semibold",
                          isCriticalStock ? "text-danger" : isLowStock ? "text-warning" : "text-fg",
                        )}
                      >
                        {formatNumber(cur)}
                      </span>
                      <span className="text-caption text-fg-secondary">
                        {" "}
                        / {formatNumber(min)} {unit}
                      </span>
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <span
                            className={cx("block h-full rounded-full", probBarColor)}
                            style={{ width: `${probPct}%` }}
                          />
                        </span>
                        <span className="tabular text-small font-semibold text-fg">{probPct}%</span>
                      </div>
                    </td>
                    <td className={td}>
                      <RiskBadge riskLevel={row.risk_level} />
                    </td>
                    <td className={cx(td, "max-w-[240px]")}>
                      <span className="font-semibold text-fg" title={row.recommended_action || undefined}>
                        {guide?.action ?? row.recommended_action ?? "Pantau stok"}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {hasAdminDetails && (
        <div className="border-t border-line px-5 py-4">
          <details className="group rounded-xl border border-line bg-subtle/30">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-small font-semibold text-fg transition-colors hover:bg-subtle/70 [&::-webkit-details-marker]:hidden">
              <span className="inline-flex min-w-0 items-center gap-2">
                <Layers size={14} aria-hidden className="shrink-0 text-brand" />
                <span>
                  Detail model & performa{" "}
                  <span className="font-normal text-fg-secondary">
                    (untuk admin{comparison.length > 0 ? ` · ${comparison.length} eksperimen` : ""})
                  </span>
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-caption font-semibold text-brand">
                <span className="group-open:hidden">Lihat detail</span>
                <span className="hidden group-open:inline">Sembunyikan</span>
                <ChevronDown
                  size={14}
                  aria-hidden
                  className="transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                />
              </span>
            </summary>

            <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
              {(prediction.selected_model || prediction.target_definition) && (
                <div className="flex flex-col gap-1.5">
                  {prediction.selected_model && (
                    <p className="text-caption text-fg-secondary">
                      Model terpilih: <strong className="font-semibold text-fg">{prediction.selected_model}</strong>
                    </p>
                  )}
                  {prediction.target_definition && (
                    <>
                      <p className="eyebrow">Definisi target prediksi</p>
                      <p className="text-caption leading-relaxed text-fg-secondary [text-wrap:pretty]">
                        {prediction.target_definition}
                      </p>
                    </>
                  )}
                </div>
              )}

              {metrics && (
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-0.5 rounded-lg border border-line/80 bg-surface px-3.5 py-2.5">
                    <dt className="text-caption font-medium text-fg-secondary">F1-score (Holdout 2026)</dt>
                    <dd className="tabular text-title font-bold tracking-[-0.015em] text-fg">
                      {formatMetric(metrics.f1)}
                    </dd>
                    <dd className="tabular text-caption text-fg-secondary">
                      Presisi {formatMetric(metrics.precision)} · Recall {formatMetric(metrics.recall)}
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 rounded-lg border border-line/80 bg-surface px-3.5 py-2.5">
                    <dt className="text-caption font-medium text-fg-secondary">PR-AUC (Holdout 2026)</dt>
                    <dd className="tabular text-title font-bold tracking-[-0.015em] text-fg">
                      {formatMetric(metrics.pr_auc)}
                    </dd>
                    <dd className="tabular text-caption text-fg-secondary">
                      Tanpa FE: {formatMetric(metrics.baseline_no_fe_pr_auc)} ({formatSignedPoints(metrics.pr_auc_gain_from_fe)})
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 rounded-lg border border-line/80 bg-surface px-3.5 py-2.5">
                    <dt className="text-caption font-medium text-fg-secondary">ROC-AUC (Holdout 2026)</dt>
                    <dd className="tabular text-title font-bold tracking-[-0.015em] text-fg">
                      {formatMetric(metrics.roc_auc)}
                    </dd>
                    <dd className="tabular text-caption text-fg-secondary">
                      Tanpa FE: {formatMetric(metrics.baseline_no_fe_roc_auc)} ({formatSignedPoints(metrics.roc_auc_gain_from_fe)})
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 rounded-lg border border-brand/25 bg-brand-soft/40 px-3.5 py-2.5">
                    <dt className="text-caption font-medium text-fg-secondary">Dampak Feature Engineering</dt>
                    <dd
                      className={cx(
                        "tabular text-title font-bold tracking-[-0.015em]",
                        Number.isFinite(f1Gain) && f1Gain < 0 ? "text-warning" : "text-brand",
                      )}
                    >
                      {formatPointGain(metrics.f1_gain_from_fe)}
                    </dd>
                    <dd className="tabular text-caption text-fg-secondary">
                      Tanpa FE {formatMetric(metrics.baseline_no_fe_f1)} → Dengan FE {formatMetric(metrics.f1)}
                    </dd>
                  </div>
                </dl>
              )}

              {comparison.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-caption">
                    <thead className="bg-subtle">
                      <tr>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-left">
                          Model
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-left">
                          Set fitur
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-right">
                          Val F1 (2025)
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-right">
                          Test F1 (2026)
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-right">
                          Presisi
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-right">
                          Recall
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-right">
                          PR-AUC
                        </th>
                        <th scope="col" className="eyebrow px-2.5 py-2 text-right">
                          ROC-AUC
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.map((row, idx) => {
                        const selected = isWinningComparisonRow(row, prediction.selected_model);
                        return (
                          <tr
                            key={`${row.model}-${row.feature_set}-${idx}`}
                            className={cx("border-t border-line", selected && "bg-brand-soft/45")}
                          >
                            <td className="px-2.5 py-2 font-medium text-fg">
                              <span className="inline-flex items-center gap-1.5">
                                {row.model}
                                {selected && <Badge tone="brand">Terpilih</Badge>}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 text-fg-secondary">{row.feature_set}</td>
                            <td className="tabular px-2.5 py-2 text-right text-fg">{formatMetric(row.val_f1)}</td>
                            <td className="tabular px-2.5 py-2 text-right font-semibold text-fg">
                              {formatMetric(row.test_f1)}
                            </td>
                            <td className="tabular px-2.5 py-2 text-right text-fg-secondary">
                              {formatMetric(row.test_precision)}
                            </td>
                            <td className="tabular px-2.5 py-2 text-right text-fg-secondary">
                              {formatMetric(row.test_recall)}
                            </td>
                            <td className="tabular px-2.5 py-2 text-right text-fg">{formatMetric(row.test_pr_auc)}</td>
                            <td className="tabular px-2.5 py-2 text-right text-fg">{formatMetric(row.test_roc_auc)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {feSummary.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <p className="eyebrow">Ringkasan Feature Engineering musiman</p>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {feSummary.map((item, idx) => (
                      <li
                        key={`${item.feature_group}-${idx}`}
                        className="rounded-md border border-line/70 bg-surface px-3 py-2 text-caption text-fg-secondary"
                      >
                        <strong className="font-semibold text-fg">{item.feature_group}:</strong> {item.description}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {limitations.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <p className="eyebrow">Batasan model</p>
                  <ul className="flex flex-col gap-1.5">
                    {limitations.map((lim, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-caption leading-relaxed text-fg-secondary">
                        <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-fg-placeholder" />
                        <span>{lim}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        </div>
      )}
    </Card>
  );
}
