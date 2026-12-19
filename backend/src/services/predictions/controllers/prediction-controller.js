import PredictionRepository from "../repositories/prediction-repository.js";
import { queueStockAlert } from "../../notifications/notification-service.js";
import response from "../../../utils/response.js";

const getAiBaseUrl = () => (process.env.AI_SERVICE_URL || "").replace(/\/$/, "");

export const findAll = async (req, res) => {
  const { limit } = req.query;
  const forecasts = await PredictionRepository.findAllForecasts({ limit });
  return response(res, 200, "Daftar prediksi mingguan berhasil diambil", forecasts);
};

const formatRun = ({ run, forecasts, recommendations }, { schoolLevel, category } = {}) => {
  const matches = (value, needle) =>
    !needle || String(value || "").toLowerCase().includes(String(needle).toLowerCase());
  const filtered = recommendations.filter(
    (r) => matches(r.school_level, schoolLevel) && matches(r.category, category)
  );
  const toOrder = filtered.filter((r) => r.recommended_order_qty > 0);
  return {
    runId: run.id,
    generatedAt: run.generated_at,
    startDate: run.start_date,
    weeksAhead: forecasts.length,
    dataUntil: run.data_until,
    models: run.models,
    summary: {
      totalPredictedUnits: forecasts.reduce((s, f) => s + Number(f.predicted_units || 0), 0),
      totalPredictedTransactions: forecasts.reduce((s, f) => s + Number(f.predicted_transactions || 0), 0),
      totalPredictedRevenue: forecasts.reduce((s, f) => s + Number(f.predicted_revenue || 0), 0),
      totalSkusToRestock: toOrder.length,
      totalRestockUnits: toOrder.reduce((s, r) => s + r.recommended_order_qty, 0),
      kritisCount: filtered.filter((r) => r.status === "KRITIS").length,
      menipisCount: filtered.filter((r) => r.status === "MENIPIS").length,
    },
    forecasts,
    stockRecommendations: filtered,
  };
};

export const findLatest = async (req, res) => {
  const { schoolLevel, category } = req.query;
  const data = await PredictionRepository.findRun(null);
  if (!data) {
    return response(res, 200, "Belum ada hasil prediksi", null);
  }
  return response(res, 200, "Hasil prediksi terakhir berhasil diambil", formatRun(data, { schoolLevel, category }));
};

export const generate = async (req, res) => {
  const { weeksAhead, startDate, schoolLevel, category } = req.validated;
  const aiUrl = getAiBaseUrl();

  if (!aiUrl) {
    return response(res, 503, "Layanan prediksi AI belum tersedia", null);
  }

  // Semua produk & histori selalu dikirim: porsi tiap SKU dihitung terhadap seluruh katalog.
  const { products, weeklyHistory, skuWeeklySales } = await PredictionRepository.getForecastInputs();
  if (!weeklyHistory.length) {
    return response(res, 422, "Belum ada histori transaksi untuk dijadikan dasar prediksi", null);
  }

  let aiRes;
  try {
    aiRes = await fetch(`${aiUrl}/forecast`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(120000),
      body: JSON.stringify({
        weeks_ahead: weeksAhead,
        start_date: startDate || null,
        products,
        weekly_history: weeklyHistory,
        sku_weekly_sales: skuWeeklySales,
      }),
    });
  } catch {
    return response(res, 503, "Layanan prediksi AI belum aktif atau tidak dapat dijangkau", null);
  }

  if (!aiRes.ok) {
    const errBody = await aiRes.json().catch(() => null);
    const status = aiRes.status === 422 ? 422 : 503;
    return response(res, status, errBody?.detail || "Layanan prediksi AI sedang tidak tersedia", null);
  }

  const result = await aiRes.json();
  const { runId, stockChanges = [] } = await PredictionRepository.saveRun({ userId: req.user?.id, result });
  if (stockChanges.length) {
    await queueStockAlert({
      eventKey: `forecast:${runId}`,
      source: "FORECAST",
      reference: runId,
      items: stockChanges,
    });
  }
  const saved = await PredictionRepository.findRun(runId);
  return response(
    res,
    201,
    "Prediksi & stok minimum per SKU berhasil dihitung",
    formatRun(saved, { schoolLevel, category })
  );
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const parseDay = (s) => Date.parse(`${s}T00:00:00Z`);
const formatDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Panggil AI Smart Insight. Tidak pernah melempar error: bila AI gagal, grafik tetap tampil
 * dengan smartInsight = null dan alasan di smartInsightError.
 */
const fetchSmartInsight = async ({ startDate, endDate, schoolLevel, narrativeMode }) => {
  const aiUrl = getAiBaseUrl();
  if (!aiUrl) return { smartInsight: null, smartInsightError: "AI_SERVICE_URL belum dikonfigurasi" };

  const end = ISO_DATE.test(endDate || "") ? endDate : todayLocal();
  const start = ISO_DATE.test(startDate || "") ? startDate : formatDay(parseDay(end) - 29 * DAY_MS);
  const length = parseDay(end) - parseDay(start);
  const prevEnd = formatDay(parseDay(start) - DAY_MS);
  const prevStart = formatDay(parseDay(prevEnd) - length);

  let inputs;
  try {
    inputs = await PredictionRepository.getSmartInsightInputs({ start, end, prevStart, prevEnd, schoolLevel });
  } catch (err) {
    console.error("[smart-insight] gagal menyiapkan data:", err.message);
    return { smartInsight: null, smartInsightError: "Data untuk Smart Insight gagal disiapkan" };
  }

  try {
    const aiRes = await fetch(`${aiUrl}/insight/summary`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(narrativeMode === "llm" ? 30000 : 8000),
      body: JSON.stringify({
        as_of: end,
        period: { start, end },
        compare_period: { start: prevStart, end: prevEnd },
        filters: { school_level: schoolLevel || null, category: null },
        ...inputs,
        options: { narrative_mode: narrativeMode === "llm" ? "llm" : "template" },
      }),
    });
    if (!aiRes.ok) {
      const errBody = await aiRes.json().catch(() => null);
      const detail = typeof errBody?.detail === "string" ? errBody.detail : `status ${aiRes.status}`;
      return { smartInsight: null, smartInsightError: `Smart Insight gagal: ${detail}` };
    }
    return { smartInsight: await aiRes.json(), smartInsightError: null };
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    if (!isTimeout) console.error("[smart-insight] AI service:", err.message);
    return {
      smartInsight: null,
      smartInsightError: isTimeout ? "Smart Insight terlalu lama merespons" : "Layanan AI tidak dapat dijangkau",
    };
  }
};

export const getInsights = async (req, res) => {
  const { startDate, endDate, schoolLevel, jenjang, withSmartInsight, narrativeMode } = req.query;
  const level = schoolLevel || jenjang;
  const [insights, dsModelPrediction, smart] = await Promise.all([
    PredictionRepository.getDashboardInsights({ startDate, endDate, schoolLevel: level }),
    PredictionRepository.getDsRiskPredictions({ schoolLevel: level, topLimit: 12 }),
    withSmartInsight === "true"
      ? fetchSmartInsight({ startDate, endDate, schoolLevel: level, narrativeMode })
      : Promise.resolve(null),
  ]);
  return response(res, 200, "Insight bisnis berhasil diambil", {
    ...insights,
    dsModelPrediction,
    ...(smart || {}),
  });
};

export const getDsPredictions = async (req, res) => {
  const { schoolLevel, jenjang, riskLevel, limit } = req.query;
  const level = schoolLevel || jenjang;
  const data = await PredictionRepository.getDsRiskPredictions({
    schoolLevel: level,
    riskLevel,
    limit,
    topLimit: 12,
    includePredictions: true,
  });
  if (!data) {
    return response(res, 200, "Hasil prediksi model Data Science belum tersedia", null);
  }
  return response(res, 200, "Hasil prediksi risiko stok model Data Science berhasil diambil", data);
};

export const checkChatbotHealth = async (_req, res) => {
  const aiUrl = getAiBaseUrl();

  if (!aiUrl) {
    return response(res, 200, "Status layanan asisten AI berhasil diperiksa", {
      online: false,
      reason: "AI_SERVICE_URL belum dikonfigurasi",
    });
  }

  try {
    const aiRes = await fetch(`${aiUrl}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(3000),
    });

    if (!aiRes.ok) {
      return response(res, 200, "Status layanan asisten AI berhasil diperiksa", {
        online: false,
        reason: `AI service mengembalikan status ${aiRes.status}`,
      });
    }

    const aiData = await aiRes.json().catch(() => ({}));
    return response(res, 200, "Status layanan asisten AI berhasil diperiksa", {
      online: aiData?.status === "ok",
      service: aiData?.service || "asis-amal-mulia-unified-ai",
      modules: aiData?.modules || ["chatbot"],
    });
  } catch {
    return response(res, 200, "Status layanan asisten AI berhasil diperiksa", {
      online: false,
      reason: "Layanan AI tidak dapat dijangkau",
    });
  }
};

export const askChatbot = async (req, res) => {
  const { question, sessionId, messages = [] } = req.validated;
  const aiUrl = getAiBaseUrl();

  if (!aiUrl) {
    return response(res, 503, "Layanan asisten AI belum dikonfigurasi", null);
  }

  try {
    const stockContext = await PredictionRepository.getStockContext();
    const recentHistory = messages.slice(-18).map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));

    const aiRes = await fetch(`${aiUrl}/chatbot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        question,
        messages: recentHistory.length ? recentHistory : undefined,
        session_id: sessionId || `session-${req.user.id}`,
        user_id: req.user.id,
        stock_context: stockContext,
        auth_token: req.headers.authorization || null,
      }),
    });

    if (!aiRes.ok) {
      const errBody = await aiRes.json().catch(() => null);
      return response(
        res,
        503,
        errBody?.detail || "Layanan asisten AI sedang tidak tersedia",
        null
      );
    }

    const aiData = await aiRes.json();
    return response(res, 200, "Jawaban asisten AI berhasil diambil", {
      answer: aiData.answer,
      sessionId: aiData.session_id,
      session_id: aiData.session_id,
      sources: Array.isArray(aiData.sources) ? aiData.sources : [],
      highlights: Array.isArray(aiData.highlights) ? aiData.highlights : [],
      suggestions: Array.isArray(aiData.suggestions) ? aiData.suggestions : [],
    });
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return response(
      res,
      503,
      isTimeout
        ? "Permintaan ke asisten AI terlalu lama. Coba kirim ulang pertanyaan yang lebih singkat"
        : "Layanan asisten AI belum aktif atau tidak dapat dijangkau",
      null
    );
  }
};
