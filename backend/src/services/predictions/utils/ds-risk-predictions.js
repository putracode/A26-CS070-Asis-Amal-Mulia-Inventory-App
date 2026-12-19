import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HANDOFF_FILENAME = "ds_stockout_risk_predictions.json";

export const DS_RISK_RANK = {
  TINGGI: 0,
  SEDANG: 1,
  RENDAH: 2,
};

export const DS_RISK_ACTIONS = {
  TINGGI: "Prioritas jahit segera (stok tipis / peluang permintaan 4 minggu tinggi)",
  SEDANG: "Pantau & siapkan bahan jahit 4 minggu ke depan",
  RENDAH: "Stok mencukupi; belum perlu dijahit",
};

/**
 * Aturan risiko stok & prioritas jahit 4 minggu ke depan (harus identik dengan
 * data-science/analisis/model_prediksi.py).
 */
export const computeDsRiskLevel = (currentStock, minStock, demandProb4w) => {
  const stock = Number(currentStock ?? 0);
  const min = Number(minStock ?? 0);
  const p = Number(demandProb4w || 0);

  if (
    stock <= Math.floor(min / 2) ||
    (stock <= min && p >= 0.35) ||
    (p >= 0.65 && stock <= min + 2)
  ) {
    return "TINGGI";
  }
  if (stock <= min || p >= 0.4) {
    return "SEDANG";
  }
  return "RENDAH";
};

export const getDsRecommendedAction = (riskLevel) =>
  DS_RISK_ACTIONS[riskLevel] || DS_RISK_ACTIONS.RENDAH;

export const matchesSchoolLevel = (value, filter) => {
  const needle = String(filter || "").trim().toLowerCase();
  if (!needle || needle === "semua" || needle === "semua jenjang" || needle === "all") {
    return true;
  }
  return String(value || "").toLowerCase().includes(needle);
};

export const normalizeRiskFilter = (riskLevel) => {
  const normalized = String(riskLevel || "").trim().toUpperCase();
  if (!normalized || normalized === "ALL" || normalized === "SEMUA") {
    return null;
  }
  return normalized;
};

export const getDsPredictionsCandidatePaths = () => {
  const override = String(process.env.DS_RISK_PREDICTIONS_PATH || "").trim();
  if (override) {
    return [path.resolve(override)];
  }
  const fromCwd = path.resolve(process.cwd(), "../data-science/handoff", HANDOFF_FILENAME);
  const fromModule = path.resolve(__dirname, "../../../../../data-science/handoff", HANDOFF_FILENAME);
  return fromCwd === fromModule ? [fromCwd] : [fromCwd, fromModule];
};

let cachedFile = { key: null, data: null };

export const loadDsRiskPredictionsRaw = async () => {
  const candidates = getDsPredictionsCandidatePaths();
  for (const filePath of candidates) {
    let stat;
    try {
      stat = await fs.stat(filePath);
    } catch (err) {
      if (err?.code === "ENOENT") continue;
      console.error("[ds-predictions] gagal membaca metadata file:", err.message);
      continue;
    }

    const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
    if (cachedFile.key === cacheKey && cachedFile.data) {
      return cachedFile.data;
    }

    try {
      const text = await fs.readFile(filePath, "utf-8");
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.predictions)) {
        console.error("[ds-predictions] format JSON tidak valid: field predictions bukan array");
        return null;
      }
      cachedFile = { key: cacheKey, data: parsed };
      return parsed;
    } catch (err) {
      console.error("[ds-predictions] gagal mem-parse JSON prediksi:", err.message);
      return null;
    }
  }
  return null;
};

export const buildDsRiskPredictionPayload = (
  raw,
  liveProducts = [],
  { schoolLevel, riskLevel, limit, topLimit = 12, includePredictions = false, hasForecastRun = true } = {}
) => {
  if (!raw || !Array.isArray(raw.predictions)) {
    return null;
  }

  const productsBySku = new Map();
  for (const p of liveProducts || []) {
    if (p?.sku_code) {
      productsBySku.set(p.sku_code, p);
    }
  }

  const threshold = Number(raw.probability_threshold ?? 0.5);

  const enriched = raw.predictions.map((row) => {
    const live = productsBySku.get(row.sku_code);
    const currentStock =
      live && live.current_stock != null
        ? Math.max(0, Math.round(Number(live.current_stock)))
        : Math.max(0, Math.round(Number(row.current_stock ?? 0)));
    // Sebelum endpoint /predictions/generate pernah dijalankan pada DB hasil seed:ds,
    // products.min_stock masih bernilai bawaan migrasi (1). Gunakan row.min_stock dari
    // handoff DS agar tingkat risiko konsisten sejak awal seed sampai prediksi dijalankan.
    const liveMin = live && live.min_stock != null ? Math.max(0, Math.round(Number(live.min_stock))) : null;
    const useLiveMin = liveMin !== null && (hasForecastRun || liveMin !== 1 || row.min_stock == null);
    const minStock = useLiveMin
      ? liveMin
      : Math.max(0, Math.round(Number(row.min_stock ?? liveMin ?? 0)));

    const rawProb = Number(row.demand_prob_4w || 0);
    const prob = Number.isFinite(rawProb) ? Math.round(rawProb * 10000) / 10000 : 0;
    const computedRisk = computeDsRiskLevel(currentStock, minStock, prob);

    return {
      sku_code: row.sku_code,
      full_name: live?.full_name || row.full_name || row.sku_code,
      category: live?.category || row.category || "",
      school_level: live?.school_level || row.school_level || "",
      size: live?.size || row.size || "",
      unit: live?.unit || row.unit || "pcs",
      abc_class: row.abc_class ?? null,
      current_stock: currentStock,
      min_stock: minStock,
      demand_prob_4w: prob,
      predicted_high_demand_4w:
        typeof row.predicted_high_demand_4w === "boolean"
          ? row.predicted_high_demand_4w
          : prob >= threshold,
      risk_level: computedRisk,
      recommended_action: getDsRecommendedAction(computedRisk),
    };
  });

  const sortedByLevel = enriched
    .filter((row) => matchesSchoolLevel(row.school_level, schoolLevel))
    .sort(
      (a, b) =>
        (DS_RISK_RANK[a.risk_level] ?? 9) - (DS_RISK_RANK[b.risk_level] ?? 9) ||
        b.demand_prob_4w - a.demand_prob_4w ||
        String(a.sku_code).localeCompare(String(b.sku_code))
    );

  const summary_counts = {
    total_sku: sortedByLevel.length,
    high_risk_count: sortedByLevel.filter((r) => r.risk_level === "TINGGI").length,
    medium_risk_count: sortedByLevel.filter((r) => r.risk_level === "SEDANG").length,
    low_risk_count: sortedByLevel.filter((r) => r.risk_level === "RENDAH").length,
  };

  const safeTopLimit = Math.min(Math.max(Number(topLimit) || 12, 1), 100);
  const payload = {
    generated_at: raw.generated_at ?? null,
    horizon_weeks: raw.horizon_weeks ?? 4,
    period_label: raw.period_label ?? null,
    selected_model: raw.selected_model ?? null,
    probability_threshold: raw.probability_threshold ?? null,
    target_name: raw.target_name ?? null,
    target_definition: raw.target_definition ?? null,
    synthetic_notice: raw.synthetic_notice ?? null,
    metrics_holdout_2026: raw.metrics_holdout_2026 ?? null,
    feature_engineering_summary: Array.isArray(raw.feature_engineering_summary)
      ? raw.feature_engineering_summary
      : [],
    model_comparison: Array.isArray(raw.model_comparison) ? raw.model_comparison : [],
    limitations: Array.isArray(raw.limitations) ? raw.limitations : [],
    summary_counts,
    top_priority_skus: sortedByLevel.slice(0, safeTopLimit),
  };

  if (includePredictions) {
    const riskFilter = normalizeRiskFilter(riskLevel);
    const riskFiltered = riskFilter
      ? sortedByLevel.filter((row) => row.risk_level === riskFilter)
      : sortedByLevel;

    const parsedLimit = limit !== undefined && limit !== null && String(limit).trim() !== ""
      ? Number(limit)
      : null;
    const safeLimit =
      parsedLimit !== null && Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(Math.floor(parsedLimit), 500)
        : null;

    payload.predictions = safeLimit ? riskFiltered.slice(0, safeLimit) : riskFiltered;
  }

  return payload;
};
