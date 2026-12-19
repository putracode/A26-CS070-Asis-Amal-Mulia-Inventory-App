const truthy = (value) => /^(1|true|yes|on)$/i.test(String(value ?? "").trim());

const trimUrl = (value, fallback) => String(value || fallback).trim().replace(/\/+$/, "");

/**
 * Reads Telegram notification settings from the environment. The token is only
 * ever read on the backend; the API responses expose configuration status and
 * a masked chat id, never the token.
 */
export function getTelegramConfig() {
  const enabled = truthy(process.env.TELEGRAM_ENABLED);
  const token = String(process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const chatId = String(process.env.TELEGRAM_CHAT_ID ?? "").trim();
  const apiBase = trimUrl(process.env.TELEGRAM_API_BASE_URL, "https://api.telegram.org");
  const appUrl = trimUrl(process.env.PUBLIC_APP_URL, "http://localhost:5173");
  // Automated tests must never send real messages to the production/store chat.
  const testRuntime = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  return {
    enabled,
    token,
    chatId,
    apiBase,
    appUrl,
    configured: Boolean(token && chatId),
    active: Boolean(enabled && token && chatId && !testRuntime),
  };
}

/** "+123456789" -> "***6789"; short ids become "***". */
export function maskChatId(chatId) {
  const value = String(chatId ?? "").trim();
  if (!value) return null;
  if (value.length <= 4) return "***";
  return `***${value.slice(-4)}`;
}
