import { nanoid } from "nanoid";
import pool from "../../config/database.js";
import { getTelegramConfig, maskChatId } from "../../config/telegram.js";
import { STOCK_STATUS_COLUMNS } from "../../utils/stock-status.js";
import { TelegramError, sendTelegramMessage } from "./telegram-client.js";
import {
  buildLowStockSummaryMessage,
  buildStockAlertMessage,
  buildTestMessage,
} from "./notification-messages.js";

const MAX_ATTEMPTS = 5;
const OUTBOX_BATCH = 10;
const WORKER_INTERVAL_MS = 10000;

let workerTimer = null;
let workerStarted = false;
let processingPromise = null;

function errorMessage(error) {
  const token = getTelegramConfig().token;
  let message = String(error?.message || "Terjadi kesalahan saat memproses notifikasi");
  if (token) message = message.split(token).join("***");
  return message.slice(0, 500);
}

export function isTelegramActive() {
  return getTelegramConfig().active;
}

export async function isTelegramAlertsEnabled() {
  try {
    const result = await pool.query("SELECT alerts_enabled FROM telegram_settings WHERE id = 1");
    return result.rows.length ? Boolean(result.rows[0].alerts_enabled) : true;
  } catch {
    return true;
  }
}

export async function setTelegramAlertsEnabled(enabled, userId = null) {
  const result = await pool.query(
    `INSERT INTO telegram_settings (id, alerts_enabled, updated_by, updated_at)
     VALUES (1, $1, $2, current_timestamp)
     ON CONFLICT (id) DO UPDATE
     SET alerts_enabled = $1, updated_by = $2, updated_at = current_timestamp
     RETURNING alerts_enabled, updated_at`,
    [Boolean(enabled), userId]
  );
  return result.rows[0];
}

export async function getTelegramStatus() {
  const cfg = getTelegramConfig();
  const outbox = { pending: 0, sending: 0, sent: 0, failed: 0 };
  let alertsEnabled = true;
  let settingsUpdatedAt = null;
  try {
    const result = await pool.query(
      "SELECT status, COUNT(*)::int AS total FROM telegram_notification_outbox GROUP BY status"
    );
    for (const row of result.rows) {
      const key = String(row.status).toLowerCase();
      if (key in outbox) outbox[key] = row.total;
    }
  } catch {
    // Status remains useful even if the outbox table cannot be read.
  }
  try {
    const setting = await pool.query("SELECT alerts_enabled, updated_at FROM telegram_settings WHERE id = 1");
    if (setting.rows.length) {
      alertsEnabled = Boolean(setting.rows[0].alerts_enabled);
      settingsUpdatedAt = setting.rows[0].updated_at;
    }
  } catch {
    // Default to enabled if the settings row cannot be read.
  }
  return {
    enabled: cfg.enabled,
    configured: cfg.configured,
    active: cfg.active,
    alertsEnabled,
    triggerActive: cfg.active && alertsEnabled,
    chatId: cfg.chatId ? maskChatId(cfg.chatId) : null,
    appUrl: cfg.appUrl,
    workerStarted,
    settingsUpdatedAt,
    outbox,
  };
}

async function enqueueOutbox({ eventKey, kind, message }) {
  const id = `ntf-${nanoid(16)}`;
  const result = await pool.query(
    `INSERT INTO telegram_notification_outbox (id, event_key, kind, message)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (event_key) DO NOTHING
     RETURNING id`,
    [id, eventKey, kind, message]
  );
  if (!result.rowCount) {
    return { queued: false, id: null, reason: "duplicate" };
  }
  if (workerStarted) {
    setImmediate(() => {
      processOutbox().catch((error) => console.warn(`[telegram] ${errorMessage(error)}`));
    });
  }
  return { queued: true, id: result.rows[0].id, reason: null };
}

/**
 * Queues one Telegram message for stock status changes. Safe to call from
 * controllers after the database transaction commits; it never throws and is a
 * no-op when Telegram is disabled or not configured.
 */
export async function queueStockAlert({ eventKey, source, reference = null, items }) {
  const urgent = (items ?? []).filter((item) => item && item.alert_status && item.alert_status !== "AMAN");
  if (!urgent.length) return { queued: false, id: null, reason: "no_changes" };

  const cfg = getTelegramConfig();
  if (!cfg.active) return { queued: false, id: null, reason: "disabled" };
  if (!(await isTelegramAlertsEnabled())) {
    return { queued: false, id: null, reason: "triggers_disabled" };
  }

  const message = buildStockAlertMessage({
    source,
    reference,
    items: urgent,
    appUrl: cfg.appUrl,
  });
  if (!message) return { queued: false, id: null, reason: "empty_message" };

  try {
    return await enqueueOutbox({
      eventKey: String(eventKey),
      kind: source === "FORECAST" ? "FORECAST_ALERT" : "STOCK_ALERT",
      message,
    });
  } catch (error) {
    console.warn(`[telegram] Gagal mengantrekan notifikasi stok: ${errorMessage(error)}`);
    return { queued: false, id: null, reason: "queue_error" };
  }
}

export async function sendTestTelegram() {
  const cfg = getTelegramConfig();
  if (!cfg.active) {
    throw new TelegramError("Notifikasi Telegram belum dikonfigurasi atau belum diaktifkan", { permanent: true });
  }
  const result = await sendTelegramMessage(buildTestMessage(), { config: cfg });
  return {
    sent: true,
    chatId: maskChatId(cfg.chatId),
    messageId: result.messageId,
    sentAt: new Date().toISOString(),
  };
}

async function fetchCurrentLowStockItems() {
  const result = await pool.query(
    `SELECT id, sku_code, full_name, size, unit, current_stock, min_stock, order_up_to,
            ${STOCK_STATUS_COLUMNS}
     FROM products
     WHERE current_stock <= min_stock
     ORDER BY (current_stock <= (min_stock / 2)) DESC, current_stock ASC, sku_code ASC
     LIMIT 500`
  );
  return result.rows;
}

export async function sendCurrentLowStockSummary() {
  const cfg = getTelegramConfig();
  if (!cfg.active) {
    throw new TelegramError("Notifikasi Telegram belum dikonfigurasi atau belum diaktifkan", { permanent: true });
  }
  const items = await fetchCurrentLowStockItems();
  const message = buildLowStockSummaryMessage({ items, appUrl: cfg.appUrl });
  const result = await sendTelegramMessage(message, { config: cfg });
  return {
    sent: true,
    chatId: maskChatId(cfg.chatId),
    total: items.length,
    critical: items.filter((item) => item.alert_status === "KRITIS").length,
    warning: items.filter((item) => item.alert_status === "MENIPIS").length,
    messageId: result.messageId,
    sentAt: new Date().toISOString(),
  };
}

async function claimPending(limit = OUTBOX_BATCH) {
  const result = await pool.query(
    `WITH next AS (
       SELECT id
       FROM telegram_notification_outbox
       WHERE status = 'PENDING' AND next_attempt_at <= current_timestamp
       ORDER BY created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT $1
     )
     UPDATE telegram_notification_outbox o
     SET status = 'SENDING', updated_at = current_timestamp
     FROM next
     WHERE o.id = next.id
     RETURNING o.id, o.event_key, o.kind, o.message, o.attempts`,
    [limit]
  );
  return result.rows;
}

async function recoverStaleSending() {
  await pool.query(
    `UPDATE telegram_notification_outbox
     SET status = 'PENDING', updated_at = current_timestamp
     WHERE status = 'SENDING' AND updated_at < current_timestamp - interval '5 minutes'`
  );
}

async function deliverOutboxRow(row) {
  const attempts = Number(row.attempts || 0) + 1;
  try {
    await sendTelegramMessage(row.message);
    await pool.query(
      `UPDATE telegram_notification_outbox
       SET status = 'SENT', attempts = $1, last_error = NULL,
           sent_at = current_timestamp, updated_at = current_timestamp
       WHERE id = $2`,
      [attempts, row.id]
    );
    console.log(`[telegram] Notifikasi terkirim: ${row.event_key}`);
    return true;
  } catch (error) {
    const permanent = Boolean(error?.permanent);
    const failed = permanent || attempts >= MAX_ATTEMPTS;
    const retryAfter = Number(error?.retryAfter) || 0;
    const delaySeconds =
      retryAfter > 0 ? Math.min(3600, Math.max(1, retryAfter)) : Math.min(3600, 30 * 2 ** (attempts - 1));
    const lastError = errorMessage(error);
    await pool.query(
      `UPDATE telegram_notification_outbox
       SET status = $1, attempts = $2, last_error = $3,
           next_attempt_at = current_timestamp + ($4 * interval '1 second'),
           updated_at = current_timestamp
       WHERE id = $5`,
      [failed ? "FAILED" : "PENDING", attempts, lastError, delaySeconds, row.id]
    );
    console.warn(
      `[telegram] Gagal mengirim notifikasi ${row.event_key} (${failed ? "FAILED" : "akan dicoba lagi"}): ${lastError}`
    );
    return false;
  }
}

/** Processes pending outbox rows. Safe to call concurrently in one process. */
export function processOutbox() {
  if (processingPromise) return processingPromise;
  processingPromise = (async () => {
    let processed = 0;
    try {
      await recoverStaleSending();
      for (let batch = 0; batch < 5; batch += 1) {
        const rows = await claimPending();
        if (!rows.length) break;
        processed += rows.length;
        for (const row of rows) {
          await deliverOutboxRow(row);
        }
      }
      return { processed };
    } catch (error) {
      console.warn(`[telegram] Gagal memproses antrean notifikasi: ${errorMessage(error)}`);
      return { processed, error: errorMessage(error) };
    } finally {
      processingPromise = null;
    }
  })();
  return processingPromise;
}

/** Starts the background outbox worker in the backend process. */
export function startNotificationWorker() {
  if (workerTimer) return;
  const cfg = getTelegramConfig();
  if (!cfg.active) {
    console.log(
      "[telegram] Notifikasi Telegram nonaktif (set TELEGRAM_ENABLED=true, TELEGRAM_BOT_TOKEN, dan TELEGRAM_CHAT_ID untuk mengaktifkan)."
    );
    return;
  }
  workerStarted = true;
  workerTimer = setInterval(() => {
    processOutbox().catch((error) => console.warn(`[telegram] ${errorMessage(error)}`));
  }, WORKER_INTERVAL_MS);
  if (typeof workerTimer.unref === "function") workerTimer.unref();
  processOutbox().catch((error) => console.warn(`[telegram] ${errorMessage(error)}`));
  console.log(`[telegram] Worker notifikasi aktif (chat ${maskChatId(cfg.chatId)}).`);
}

export function stopNotificationWorker() {
  clearInterval(workerTimer);
  workerTimer = null;
  workerStarted = false;
}
