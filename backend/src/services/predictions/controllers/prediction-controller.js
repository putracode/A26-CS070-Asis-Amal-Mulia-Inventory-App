import PredictionRepository from "../repositories/prediction-repository.js";
import response from "../../../utils/response.js";

const getAiBaseUrl = () => (process.env.AI_SERVICE_URL || "").replace(/\/$/, "");

export const findAll = async (req, res) => {
  const { limit } = req.query;
  const forecasts = await PredictionRepository.findAllForecasts({ limit });
  return response(res, 200, "Daftar proyeksi mingguan berhasil diambil", forecasts);
};

export const generate = async (req, res) => {
  const { weeksAhead, startDate, schoolLevel, category } = req.validated;
  const aiUrl = getAiBaseUrl();

  if (!aiUrl) {
    return response(res, 503, "Layanan prediksi AI belum tersedia", null);
  }

  try {
    const { products, categoryShares } =
      await PredictionRepository.getProductsAndCategoryShares({ schoolLevel, category });

    const aiRes = await fetch(`${aiUrl}/forecast`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        weeks_ahead: weeksAhead,
        start_date: startDate || null,
        products_snapshot: products,
        category_shares: categoryShares,
      }),
    });

    if (!aiRes.ok) {
      return response(res, 503, "Layanan prediksi AI sedang tidak tersedia", null);
    }

    const aiData = await aiRes.json();
    const modelName = aiData.model_transactions || aiData.model_name || "XGBoost + Gradient Boosting";
    const saved = [];

    for (const item of aiData.forecasts || []) {
      const row = await PredictionRepository.saveForecast({
        weekStart: item.week_start,
        weekEnd: item.week_end,
        seasonPhase: item.season_phase || null,
        predictedTransactions: Math.max(0, Math.round(item.predicted_transactions ?? 0)),
        predictedRevenue: Math.max(0, Math.round(item.predicted_revenue ?? 0)),
        modelName,
        recommendation: item.recommendation || null,
      });
      saved.push(row);
    }

    const restockRecommendations = aiData.restock_recommendations || [];
    const totalRestockUnits = restockRecommendations.reduce(
      (acc, item) => acc + (Number(item.recommended_restock_qty) || 0),
      0
    );
    const totalEstimatedCost = restockRecommendations.reduce(
      (acc, item) => acc + (Number(item.estimated_cost_rp) || 0),
      0
    );

    return response(res, 201, "Prediksi & rekomendasi restock berhasil dibuat", {
      startDate: aiData.start_date,
      weeksAhead: aiData.weeks_ahead,
      summary: {
        totalPredictedTransactions: aiData.total_predicted_transactions ?? 0,
        totalPredictedRevenue: aiData.total_predicted_revenue ?? 0,
        totalSkusToRestock: restockRecommendations.length,
        totalRestockUnits,
        totalEstimatedRestockCostRp: totalEstimatedCost,
      },
      forecasts: saved,
      restockRecommendations,
    });
  } catch {
    return response(res, 503, "Layanan prediksi AI belum tersedia", null);
  }
};

export const getInsights = async (req, res) => {
  const { startDate, endDate, schoolLevel, jenjang } = req.query;
  const insights = await PredictionRepository.getDashboardInsights({
    startDate,
    endDate,
    schoolLevel: schoolLevel || jenjang,
  });
  return response(res, 200, "Insight bisnis berhasil diambil", insights);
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
