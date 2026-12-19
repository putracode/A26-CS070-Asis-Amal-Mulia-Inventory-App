import { formatNumber } from "../lib/inventory";
import { cx } from "../lib/ui-helpers";

const normalizeStatus = (status) => {
  if (status === "KRITIS" || status === "danger") return "danger";
  if (status === "MENIPIS" || status === "warning") return "warning";
  return "ok";
};

const barTone = {
  danger: "bg-danger",
  warning: "bg-warning",
  ok: "bg-brand",
};

const valueTone = {
  danger: "text-danger",
  warning: "text-warning",
  ok: "text-fg",
};

/** Percentage of the minimum that is covered, with a small visible sliver for non-zero stock. */
function stockMeterPct(current, min) {
  const cur = Math.max(0, Number(current) || 0);
  const target = Math.max(1, Number(min) || 0);
  if (cur <= 0) return 0;
  return Math.min(100, Math.max(6, Math.round((cur / target) * 100)));
}

/**
 * Stock number, its minimum, and a compact progress bar — shared by the
 * Forecast, Stock In, product detail, and notification views so “stok per
 * ukuran” reads the same everywhere.
 */
export default function StockMeter({ current, min, status, unit = "", className }) {
  const cur = Math.max(0, Number(current) || 0);
  const target = Math.max(1, Number(min) || 0);
  const tone = normalizeStatus(status);
  const pct = stockMeterPct(cur, target);

  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <div className="tabular flex flex-wrap items-baseline gap-x-1 leading-tight">
        <span className={cx("text-body font-semibold", valueTone[tone])}>{formatNumber(cur)}</span>
        {unit && <span className="text-caption font-medium text-fg-secondary">{unit}</span>}
        <span className="text-caption text-fg-secondary">
          <span aria-hidden> / </span>min {formatNumber(target)}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <div
        role="meter"
        aria-label={`Stok ${formatNumber(cur)}${unit ? ` ${unit}` : ""}, minimum ${formatNumber(target)}${unit ? ` ${unit}` : ""}`}
        aria-valuemin={0}
        aria-valuemax={Math.max(target, cur)}
        aria-valuenow={cur}
        className="h-1.5 w-full min-w-[64px] overflow-hidden rounded-full bg-muted"
      >
        <span
          aria-hidden
          className={cx("block h-full rounded-full transition-[width] duration-300 ease-out", barTone[tone])}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
