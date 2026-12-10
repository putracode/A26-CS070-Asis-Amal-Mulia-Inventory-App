import { CircleAlert, Lightbulb, LoaderCircle, Sparkles, TrendingUp, TriangleAlert } from "lucide-react";
import { Card, CardHeader } from "./ui";
import { cx } from "../lib/ui-helpers";

/**
 * Tampilan hasil AI Smart Insight (POST /insight/summary lewat GET /insights?withSmartInsight=true).
 * Kontrak lengkap: docs/api-contract.md bagian Smart Insight.
 */

// Ikon per tingkat kepentingan; info memakai lampu (penjelasan biasa).
const severityIcon = {
  danger: { icon: CircleAlert, className: "text-danger", label: "Mendesak: " },
  warning: { icon: TriangleAlert, className: "text-warning", label: "Perhatikan: " },
  success: { icon: TrendingUp, className: "text-brand", label: "Kabar baik: " },
  info: { icon: Lightbulb, className: "text-brand", label: "" },
};

/**
 * Penjelasan grafik dalam kata-kata: semua insight dari section grafik itu (sudah diurutkan
 * dari yang paling penting oleh AI service). Tidak tampil bila tidak ada insight.
 */
export function InsightCaption({ insight, section, limit = 3 }) {
  const names = Array.isArray(section) ? section : [section];
  // Satu kalimat per aturan: mis. hanya stok kritis yang paling parah, bukan tiga baris stok kritis.
  const seen = new Set();
  const items = names
    .flatMap((name) => insight?.sections?.[name]?.insights ?? [])
    .filter((ins) => !seen.has(ins.rule) && seen.add(ins.rule))
    .slice(0, limit);
  if (!items.length) return null;
  return (
    <ul aria-label="Penjelasan grafik" className="mt-auto flex flex-col gap-2 border-t border-line px-5 py-3">
      {items.map((ins) => {
        const s = severityIcon[ins.severity] ?? severityIcon.info;
        const Icon = s.icon;
        return (
          <li key={ins.id} className="flex gap-2 text-small leading-normal text-fg-secondary [text-wrap:pretty]">
            <Icon size={15} aria-hidden className={cx("mt-0.5 shrink-0", s.className)} />
            <span>
              {s.label && <span className="sr-only">{s.label}</span>}
              {ins.message}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Panel ringkasan: satu paragraf yang merangkum semua grafik. */
export function SmartInsightPanel({ insight, error, loading, onRewrite, rewriting = false }) {
  const byAi = insight?.summary?.mode === "llm";
  return (
    <Card aria-labelledby="ringkasan-insight" className="flex flex-col">
      <CardHeader id="ringkasan-insight" title="Ringkasan insight">
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-small text-fg-secondary">{byAi ? "Ditulis ulang oleh AI" : "Otomatis dari data"}</span>
          {insight && onRewrite && !byAi && (
            <button type="button" className="btn-secondary py-1.5 text-small" onClick={onRewrite} disabled={rewriting}>
              {rewriting ? (
                <LoaderCircle size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Sparkles size={14} aria-hidden className="text-brand" />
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
      ) : (
        <p
          aria-live="polite"
          className={cx(
            "max-w-[90ch] px-5 py-4 text-body leading-relaxed text-fg [text-wrap:pretty] transition-opacity",
            rewriting && "opacity-50",
          )}
        >
          {insight.summary.text}
        </p>
      )}
    </Card>
  );
}
