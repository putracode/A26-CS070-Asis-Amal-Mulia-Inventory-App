import { useState } from "react";
import { ChevronDown, CircleAlert, LoaderCircle, RefreshCw, TrendingUp, TriangleAlert } from "lucide-react";
import { Card, CardHeader } from "./ui";
import { cx } from "../lib/ui-helpers";

const severityMeta = {
  danger: { icon: CircleAlert, dot: "bg-danger", text: "text-danger", label: "Mendesak: " },
  warning: { icon: TriangleAlert, dot: "bg-warning", text: "text-warning", label: "Perhatikan: " },
  success: { icon: TrendingUp, dot: "bg-brand", text: "text-brand", label: "Kabar baik: " },
  info: { icon: null, dot: "bg-brand-accent", text: "text-brand", label: "" },
};

function splitSummaryPoints(raw = "") {
  const cleaned = String(raw).trim();
  if (!cleaned) return [];

  const byNewline = cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
  if (byNewline.length > 1) return byNewline;

  const placeholder = cleaned.replace(/\b(Rp|Uk|No|dr|dst|dll|s\.d)\./gi, "$1§DOT§");
  return placeholder
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .map((s) => s.replace(/§DOT§/g, ".").trim())
    .filter(Boolean);
}

export function InsightCaption({ insight, section, limit = 3 }) {
  const [expanded, setExpanded] = useState(false);
  const names = Array.isArray(section) ? section : [section];

  const seen = new Set();
  const items = names
    .flatMap((name) => insight?.sections?.[name]?.insights ?? [])
    .filter((ins) => !seen.has(ins.rule) && seen.add(ins.rule))
    .slice(0, limit);

  if (!items.length) return null;

  const primary = items[0];
  const rest = items.slice(1);
  const primaryMeta = severityMeta[primary.severity] ?? severityMeta.info;
  const PrimaryIcon = primaryMeta.icon;

  return (
    <div aria-label="Penjelasan grafik" className="mt-auto border-t border-line bg-subtle/50 px-5 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 flex-1 items-start gap-2 text-small leading-relaxed text-fg-secondary [text-wrap:pretty]">
          {PrimaryIcon ? (
            <PrimaryIcon size={14} aria-hidden className={cx("mt-0.5 shrink-0", primaryMeta.text)} />
          ) : (
            <span aria-hidden className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", primaryMeta.dot)} />
          )}
          <span>
            {primaryMeta.label && <span className="sr-only">{primaryMeta.label}</span>}
            {primary.message}
          </span>
        </p>

        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-caption font-semibold text-brand transition-colors duration-150 hover:bg-brand-soft"
          >
            <span>{expanded ? "Tutup" : `+${rest.length} catatan`}</span>
            <ChevronDown
              size={13}
              aria-hidden
              className={cx("transition-transform duration-150 motion-reduce:transition-none", expanded && "rotate-180")}
            />
          </button>
        )}
      </div>

      {expanded && rest.length > 0 && (
        <ul className="mt-2.5 flex flex-col gap-2 border-t border-line/70 pt-2.5">
          {rest.map((ins) => {
            const meta = severityMeta[ins.severity] ?? severityMeta.info;
            const Icon = meta.icon;
            return (
              <li key={ins.id} className="flex items-start gap-2 text-small leading-relaxed text-fg-secondary [text-wrap:pretty]">
                {Icon ? (
                  <Icon size={14} aria-hidden className={cx("mt-0.5 shrink-0", meta.text)} />
                ) : (
                  <span aria-hidden className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", meta.dot)} />
                )}
                <span>
                  {meta.label && <span className="sr-only">{meta.label}</span>}
                  {ins.message}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SmartInsightPanel({ insight, error, loading, onRewrite, rewriting = false }) {
  const [showAll, setShowAll] = useState(false);
  const byAi = insight?.summary?.mode === "llm";
  const points = insight?.summary?.text ? splitSummaryPoints(insight.summary.text) : [];
  const visiblePoints = showAll ? points : points.slice(0, 3);
  const hiddenCount = Math.max(0, points.length - 3);

  return (
    <Card aria-labelledby="ringkasan-insight" className="flex flex-col">
      <CardHeader id="ringkasan-insight" title="Ringkasan insight">
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-small text-fg-secondary">{byAi ? "Ditulis ulang oleh AI" : "Otomatis dari data"}</span>
          {insight && onRewrite && !byAi && (
            <button
              type="button"
              className="btn-secondary min-h-[38px] py-1.5 text-small sm:min-h-0"
              onClick={onRewrite}
              disabled={rewriting}
            >
              {rewriting ? (
                <LoaderCircle size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />
              ) : (
                <RefreshCw size={14} aria-hidden className="text-brand" />
              )}
              {rewriting ? "Menulis ulang…" : "Tulis ulang dengan AI"}
            </button>
          )}
        </span>
      </CardHeader>

      {loading ? (
        <p role="status" className="px-5 py-4 text-body-sm text-fg-secondary">
          Menyusun insight…
        </p>
      ) : !insight ? (
        <p className="flex items-center gap-2 px-5 py-4 text-body-sm text-fg-secondary">
          <TriangleAlert size={15} aria-hidden className="shrink-0 text-warning" />
          Insight otomatis belum tersedia{error ? ` (${error})` : ""}. Grafik di bawah tetap bisa dipakai.
        </p>
      ) : points.length <= 1 ? (
        <p
          aria-live="polite"
          className={cx(
            "max-w-[68ch] px-5 py-4 text-body leading-relaxed text-fg [text-wrap:pretty] transition-opacity",
            rewriting && "opacity-50",
          )}
        >
          {points[0] ?? insight.summary.text}
        </p>
      ) : (
        <div
          aria-live="polite"
          className={cx("flex flex-col gap-3 px-5 py-4 transition-opacity", rewriting && "opacity-50")}
        >
          <p className="max-w-[68ch] text-body font-medium leading-relaxed text-fg [text-wrap:pretty]">
            {visiblePoints[0]}
          </p>

          <ul className="flex max-w-[68ch] flex-col gap-2">
            {visiblePoints.slice(1).map((pt, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-body-sm leading-relaxed text-fg-secondary [text-wrap:pretty]">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>

          {hiddenCount > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                aria-expanded={showAll}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-small font-semibold text-brand transition-colors duration-150 hover:bg-brand-soft"
              >
                <span>{showAll ? "Ringkas tampilan" : `Lihat ${hiddenCount} poin lainnya`}</span>
                <ChevronDown
                  size={14}
                  aria-hidden
                  className={cx("transition-transform duration-150 motion-reduce:transition-none", showAll && "rotate-180")}
                />
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
