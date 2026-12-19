import { getTelegramConfig } from "../../config/telegram.js";

export class TelegramError extends Error {
  constructor(message, { status = null, retryAfter = null, permanent = false } = {}) {
    super(message);
    this.name = "TelegramError";
    this.status = status;
    this.retryAfter = retryAfter;
    this.permanent = permanent;
  }
}

const PERMANENT_HTTP_STATUSES = new Set([400, 401, 403, 404]);

/**
 * Sends plain text through the official Telegram Bot API. Never includes the
 * bot token or request URL in surfaced error messages.
 */
export async function sendTelegramMessage(text, { config = getTelegramConfig(), fetchImpl = globalThis.fetch } = {}) {
  if (!config.active) {
    throw new TelegramError("Notifikasi Telegram belum dikonfigurasi atau belum diaktifkan", { permanent: true });
  }
  const content = String(text ?? "").trim();
  if (!content) {
    throw new TelegramError("Pesan Telegram kosong", { permanent: true });
  }

  let response;
  try {
    response = await fetchImpl(`${config.apiBase}/bot${config.token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text: content,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    throw new TelegramError(timeout ? "Permintaan ke Telegram timeout" : "Tidak dapat terhubung ke Telegram");
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.ok) {
    const description =
      typeof payload?.description === "string" ? payload.description : `HTTP ${response.status}`;
    const retryAfter = Number(payload?.parameters?.retry_after) || null;
    throw new TelegramError(`Telegram menolak permintaan: ${description}`, {
      status: response.status,
      retryAfter,
      permanent: PERMANENT_HTTP_STATUSES.has(response.status),
    });
  }

  return { messageId: payload?.result?.message_id ?? null };
}
