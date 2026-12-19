import response from "../../../utils/response.js";
import {
  getTelegramStatus,
  isTelegramActive,
  sendCurrentLowStockSummary,
  sendTestTelegram,
  setTelegramAlertsEnabled,
} from "../notification-service.js";

const TELEGRAM_DISABLED_MESSAGE =
  "Notifikasi Telegram belum aktif. Atur TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID lalu set TELEGRAM_ENABLED=true.";

function safeFailureReason(error) {
  return String(error?.message || "Gagal mengirim pesan Telegram").slice(0, 300);
}

export const telegramStatus = async (_req, res) => {
  const data = await getTelegramStatus();
  return response(res, 200, "Status notifikasi Telegram berhasil diambil", data);
};

export const testTelegram = async (_req, res) => {
  if (!isTelegramActive()) return response(res, 503, TELEGRAM_DISABLED_MESSAGE, null);
  try {
    const data = await sendTestTelegram();
    return response(res, 200, "Pesan uji Telegram berhasil dikirim", data);
  } catch (error) {
    return response(res, 502, "Gagal mengirim pesan uji Telegram", {
      reason: safeFailureReason(error),
    });
  }
};

export const sendLowStockTelegram = async (_req, res) => {
  if (!isTelegramActive()) return response(res, 503, TELEGRAM_DISABLED_MESSAGE, null);
  try {
    const data = await sendCurrentLowStockSummary();
    return response(res, 200, "Ringkasan stok menipis & kritis berhasil dikirim ke Telegram", data);
  } catch (error) {
    return response(res, 502, "Gagal mengirim ringkasan stok ke Telegram", {
      reason: safeFailureReason(error),
    });
  }
};

export const updateTelegramAlerts = async (req, res) => {
  const enabled = Boolean(req.validated.enabled);
  await setTelegramAlertsEnabled(enabled, req.user?.id ?? null);
  const data = await getTelegramStatus();
  return response(
    res,
    200,
    enabled ? "Peringatan stok otomatis Telegram diaktifkan" : "Peringatan stok otomatis Telegram dinonaktifkan",
    data
  );
};
