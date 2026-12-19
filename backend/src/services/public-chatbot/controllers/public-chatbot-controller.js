import response from "../../../utils/response.js";

const PUBLIC_CHAT_WINDOW_MS = 10 * 60 * 1000;
const PUBLIC_CHAT_MAX_REQUESTS = 20;
const publicChatHits = new Map();

function checkPublicChatRateLimit(ip) {
  const now = Date.now();
  const timestamps = (publicChatHits.get(ip) || []).filter((t) => now - t < PUBLIC_CHAT_WINDOW_MS);
  if (timestamps.length >= PUBLIC_CHAT_MAX_REQUESTS) {
    publicChatHits.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  publicChatHits.set(ip, timestamps);
  if (publicChatHits.size > 500) {
    for (const [k, v] of publicChatHits.entries()) {
      if (!v.length || now - v[v.length - 1] >= PUBLIC_CHAT_WINDOW_MS) {
        publicChatHits.delete(k);
      }
    }
  }
  return true;
}

export const askPublicChatbot = async (req, res) => {
  const clientIp =
    (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim() ||
    req.ip ||
    "unknown";

  if (!checkPublicChatRateLimit(clientIp)) {
    return response(
      res,
      429,
      "Terlalu banyak pertanyaan dalam beberapa menit terakhir. Coba lagi sebentar lagi atau hubungi WhatsApp 0812-2074-3339.",
      null
    );
  }

  const aiUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  const { question, history = [] } = req.validated;

  try {
    const aiRes = await fetch(`${aiUrl}/chatbot/public`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        question,
        history: history.slice(-6),
      }),
    });

    if (!aiRes.ok) {
      const errBody = await aiRes.json().catch(() => null);
      return response(
        res,
        503,
        errBody?.detail || "Asisten informasi toko sedang sibuk. Silakan hubungi WhatsApp 0812-2074-3339.",
        null
      );
    }

    const aiData = await aiRes.json();
    return response(res, 200, "Jawaban asisten toko berhasil diambil", {
      answer: aiData.answer,
      sources: Array.isArray(aiData.sources) ? aiData.sources : [],
      suggestions: Array.isArray(aiData.suggestions) ? aiData.suggestions : [],
      mode: aiData.mode || "rag_fallback",
      suggestWhatsapp: Boolean(aiData.suggest_whatsapp),
    });
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return response(
      res,
      503,
      isTimeout
        ? "Asisten toko membutuhkan waktu terlalu lama. Silakan coba lagi atau chat WhatsApp 0812-2074-3339."
        : "Asisten toko sedang tidak aktif. Silakan hubungi WhatsApp 0812-2074-3339.",
      null
    );
  }
};
