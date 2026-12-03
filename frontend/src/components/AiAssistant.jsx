import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowUp,
  ArrowUpRight,
  CircleCheck,
  LoaderCircle,
  Minus,
  RotateCcw,
  Sparkles,
  Square,
  TriangleAlert,
  WifiOff,
  X,
} from "lucide-react";
import api from "../services/api";
import { alertLabel, alertTone, displayName, productBase } from "../lib/inventory";
import { getSessionUser } from "../lib/session";
import { cx } from "../lib/ui-helpers";

const STARTER_PROMPTS = [
  "Produk apa saja yang stoknya kritis?",
  "Ringkasan penjualan dan produk terlaris",
  "Cek stok rok SMP ukuran L",
  "Rekomendasi restock prioritas",
];

const MAX_STORED_MESSAGES = 40;

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
});

function formatTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return timeFormatter.format(date);
}

function makeSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `web-${crypto.randomUUID()}`;
  }
  return `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

let msgSeq = 0;
function makeMessageId(prefix) {
  msgSeq += 1;
  return `${prefix}-${Date.now()}-${msgSeq}`;
}

function nowIso() {
  return new Date().toISOString();
}

function loadStoredChat(storageKey) {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.messages)) return null;
    return {
      sessionId: typeof parsed.sessionId === "string" && parsed.sessionId ? parsed.sessionId : makeSessionId(),
      messages: parsed.messages.slice(-MAX_STORED_MESSAGES),
    };
  } catch {
    return null;
  }
}

function saveStoredChat(storageKey, sessionId, messages) {
  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        sessionId,
        messages: messages.slice(-MAX_STORED_MESSAGES),
      }),
    );
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

function renderInline(text) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-fg">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="tabular rounded-sm bg-muted px-1 py-0.5 font-mono text-small text-fg"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function FormattedAnswer({ text, isError }) {
  const blocks = useMemo(() => {
    const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const result = [];
    let currentList = null;

    function flushList() {
      if (currentList) {
        result.push(currentList);
        currentList = null;
      }
    }

    for (const rawLine of lines) {
      const indent = rawLine.match(/^(\s*)/)?.[1].length ?? 0;
      const line = rawLine.trim();
      if (!line) {
        flushList();
        continue;
      }

      const ulMatch = line.match(/^[-*•]\s+(.*)$/);
      if (ulMatch) {
        if (!currentList || currentList.type !== "ul") {
          flushList();
          currentList = { type: "ul", items: [] };
        }
        currentList.items.push({ text: ulMatch[1], nested: indent >= 2 });
        continue;
      }

      const olMatch = line.match(/^\d+[.)]\s+(.*)$/);
      if (olMatch) {
        if (!currentList || currentList.type !== "ol") {
          flushList();
          currentList = { type: "ol", items: [] };
        }
        currentList.items.push({ text: olMatch[1], nested: indent >= 2 });
        continue;
      }

      flushList();
      const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
      if (headingMatch) {
        result.push({ type: "heading", text: headingMatch[1] });
      } else {
        result.push({ type: "p", text: line });
      }
    }

    flushList();
    return result;
  }, [text]);

  const textClass = isError ? "text-danger" : "text-fg";

  return (
    <div className="flex flex-col gap-2 text-start text-body-sm leading-[1.5] break-words">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <p key={index} className={cx("font-semibold text-pretty", textClass)}>
              {renderInline(block.text)}
            </p>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={index} className={cx("flex list-disc flex-col gap-1 ps-4", textClass)}>
              {block.items.map((item, idx) => (
                <li
                  key={idx}
                  className={cx(
                    "text-pretty",
                    item.nested && "ms-3 list-[circle] text-fg-secondary",
                  )}
                >
                  {renderInline(item.text)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol key={index} className={cx("flex list-decimal flex-col gap-1 ps-4", textClass)}>
              {block.items.map((item, idx) => (
                <li key={idx} className={cx("text-pretty", item.nested && "ms-3")}>
                  {renderInline(item.text)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={index} className={cx("text-pretty", textClass)}>
            {renderInline(block.text)}
          </p>
        );
      })}
    </div>
  );
}

const highlightToneStyles = {
  danger: {
    box: "border-danger bg-surface text-danger",
    Icon: TriangleAlert,
  },
  warning: {
    box: "border-warning/25 bg-warning-bg text-warning",
    Icon: TriangleAlert,
  },
  ok: {
    box: "border-brand-tint bg-brand-soft text-brand",
    Icon: CircleCheck,
  },
};

function HighlightCard({ item, onNavigate }) {
  const tone = alertTone[item.alert_status] ?? "ok";
  const label = alertLabel[tone] ?? "Aman";
  const style = highlightToneStyles[tone] ?? highlightToneStyles.ok;
  const StatusIcon = style.Icon;
  const cleanName = displayName(productBase(item.name || item.sku_code));
  const titleWithSize = item.size ? `${cleanName} · Uk. ${item.size}` : cleanName;

  return (
    <div className={cx("flex items-center gap-2.5 rounded-md border px-2.5 py-2", style.box)}>
      <StatusIcon size={15} aria-hidden className="shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
        <span className="break-words text-small font-semibold leading-[1.35]">
          {titleWithSize}
        </span>
        <span className="tabular text-caption">
          {label}
          {item.min_stock_threshold != null ? ` · Min ${item.min_stock_threshold} ${item.unit || "pcs"}` : ""}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="tabular whitespace-nowrap text-body-sm font-bold">
          {item.current_stock} {item.unit || "pcs"}
        </span>
        <Link
          to={`/produk?q=${encodeURIComponent(item.sku_code)}`}
          onClick={onNavigate}
          aria-label={`Lihat ${titleWithSize} di halaman Produk`}
          className="link-hover grid size-8 place-items-center rounded-sm text-current"
        >
          <ArrowUpRight size={15} aria-hidden />
        </Link>
      </div>
    </div>
  );
}

export default function AiAssistant() {
  const user = useMemo(() => getSessionUser(), []);
  const storageKey = `amalmulia.assistant.${user?.id ?? "guest"}`;

  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState(() => loadStoredChat(storageKey)?.sessionId ?? makeSessionId());
  const [messages, setMessages] = useState(() => loadStoredChat(storageKey)?.messages ?? []);
  const [draft, setDraft] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [pending, setPending] = useState(false);
  const [serviceState, setServiceState] = useState("idle");
  const [announcement, setAnnouncement] = useState("");
  // Icon cross-fade only after the first toggle, so nothing animates on page load.
  const [toggled, setToggled] = useState(false);

  const fabRef = useRef(null);
  const inputRef = useRef(null);
  const logRef = useRef(null);
  const abortRef = useRef(null);
  const titleId = useId();
  const descId = useId();
  const panelId = useId();
  const inputId = `${titleId}-question`;
  const errorId = `${titleId}-error`;

  useEffect(() => {
    saveStoredChat(storageKey, sessionId, messages);
  }, [storageKey, sessionId, messages]);

  const checkHealth = useCallback(async () => {
    setServiceState("checking");
    try {
      const { data } = await api.get("/chatbot/health", { timeout: 5000 });
      const online = Boolean(data?.data?.online);
      setServiceState(online ? "online" : "offline");
    } catch {
      setServiceState("offline");
    }
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    setToggled(true);
    if (serviceState === "idle" || serviceState === "offline") {
      checkHealth();
    }
  }, [serviceState, checkHealth]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
  }, [open]);

  // The mobile drawer's "Asisten AI" item opens the panel through this event.
  useEffect(() => {
    window.addEventListener("asisten:buka", openPanel);
    return () => window.removeEventListener("asisten:buka", openPanel);
  }, [openPanel]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, pending, open]);

  function close() {
    setOpen(false);
    setToggled(true);
    fabRef.current?.focus();
  }

  function cancelPending() {
    if (!abortRef.current) return;
    abortRef.current.abort();
    abortRef.current = null;
    setPending(false);
    setAnnouncement("Permintaan ke asisten dibatalkan.");
  }

  function resetConversation() {
    if (pending || !messages.length) return;
    const previous = { sessionId, messages };
    const nextSession = makeSessionId();
    setSessionId(nextSession);
    setMessages([]);
    setFieldError("");
    setAnnouncement("Percakapan baru dimulai.");
    inputRef.current?.focus();

    toast(
      (t) => (
        <div className="flex items-center gap-3">
          <span className="text-body-sm text-fg">Percakapan direset.</span>
          <button
            type="button"
            onClick={() => {
              setSessionId(previous.sessionId);
              setMessages(previous.messages);
              setAnnouncement("Percakapan sebelumnya dipulihkan.");
              toast.dismiss(t.id);
            }}
            className="link-hover text-body-sm font-semibold text-brand"
          >
            Urungkan
          </button>
        </div>
      ),
      { id: "assistant-reset", duration: 5000 },
    );
  }

  async function ask(question) {
    const q = question.trim();
    if (pending) return;
    if (!q) {
      setFieldError("Tulis pertanyaan terlebih dahulu, misalnya soal stok atau penjualan.");
      inputRef.current?.focus();
      return;
    }

    setFieldError("");
    setDraft("");

    const historyPayload = messages
      .filter((m) => !m.error && m.text)
      .slice(-18)
      .map((m) => ({
        role: m.from === "user" ? "user" : "assistant",
        content: m.text,
      }));

    const userMsg = {
      id: makeMessageId("u"),
      from: "user",
      text: q,
      createdAt: nowIso(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setPending(true);
    setAnnouncement("Asisten sedang memeriksa data toko.");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const { data } = await api.post(
        "/chatbot",
        {
          question: q,
          sessionId,
          messages: historyPayload,
        },
        { signal: controller.signal },
      );

      const payload = data?.data ?? {};
      const answer = payload.answer?.trim() || "Belum ada jawaban dari asisten. Coba kirim ulang pertanyaan.";
      const sources = Array.isArray(payload.sources) ? payload.sources : [];
      const highlights = Array.isArray(payload.highlights) ? payload.highlights : [];
      const suggestions = Array.isArray(payload.suggestions) ? payload.suggestions : [];

      setServiceState("online");
      setMessages((prev) => [
        ...prev,
        {
          id: makeMessageId("a"),
          from: "ai",
          text: answer,
          sources,
          highlights,
          suggestions,
          createdAt: nowIso(),
        },
      ]);
      setAnnouncement("Jawaban asisten tersedia.");
    } catch (err) {
      if (err?.code === "ERR_CANCELED" || err?.name === "CanceledError" || err?.name === "AbortError") {
        setMessages((prev) => [
          ...prev,
          {
            id: makeMessageId("c"),
            from: "ai",
            error: true,
            retryQuestion: q,
            text: "Permintaan dihentikan. Kirim ulang jika masih ingin mengecek pertanyaan ini.",
            createdAt: nowIso(),
          },
        ]);
        return;
      }

      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;
      if (status === 503 || !err?.response) {
        setServiceState("offline");
      }

      const errorText = serverMsg
        ? `${serverMsg}. Periksa layanan AI lalu coba kirim ulang.`
        : "Asisten belum bisa dihubungi. Periksa koneksi server backend dan layanan AI, lalu kirim ulang.";

      setMessages((prev) => [
        ...prev,
        {
          id: makeMessageId("e"),
          from: "ai",
          error: true,
          retryQuestion: q,
          text: errorText,
          createdAt: nowIso(),
        },
      ]);
      setAnnouncement("Gagal menghubungi asisten. Tombol kirim ulang tersedia.");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setPending(false);
    }
  }

  const lastAiMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].from === "ai" && !messages[i].error) return messages[i];
    }
    return null;
  }, [messages]);

  const followUpSuggestions = lastAiMessage?.suggestions?.length ? lastAiMessage.suggestions : [];

  const statusMeta =
    serviceState === "offline"
      ? {
          text: "Layanan AI belum aktif",
          dotClass: "bg-warning-bg",
          offline: true,
        }
      : serviceState === "checking"
        ? {
            text: "Memeriksa koneksi…",
            dotClass: "bg-brand-tint",
            offline: false,
          }
        : {
            text: "Terhubung ke data stok",
            dotClass: "bg-brand-accent",
            offline: false,
          };

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <section
        id={panelId}
        role="dialog"
        aria-labelledby={titleId}
        aria-describedby={descId}
        aria-hidden={!open}
        inert={!open}
        data-open={open ? "true" : "false"}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
        className="assistant-panel fixed inset-x-4 bottom-24 z-40 flex max-h-[min(600px,calc(100dvh-7.5rem))] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-panel sm:inset-x-auto sm:end-8 sm:w-[400px]"
      >
        <header className="on-dark flex items-center gap-3 bg-brand-strong px-4 py-3.5">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[0.12]">
            <Sparkles size={17} strokeWidth={1.75} className="text-fg-on-brand" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
            <h2 id={titleId} className="text-title-sm font-semibold text-fg-on-brand">
              Asisten AI
            </h2>
            <p className="flex items-center gap-1.5 text-small text-brand-tint">
              {statusMeta.offline ? (
                <WifiOff size={13} aria-hidden className="shrink-0 text-warning-bg" />
              ) : (
                <span aria-hidden className={cx("size-1.5 shrink-0 rounded-full", statusMeta.dotClass)} />
              )}
              <span>{statusMeta.text}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={resetConversation}
                disabled={pending}
                aria-label="Mulai percakapan baru"
                title="Percakapan baru"
                className="on-dark-hover grid size-10 place-items-center rounded-md text-brand-tint transition-colors duration-150 ease-out disabled:opacity-40"
              >
                <RotateCcw size={16} strokeWidth={1.75} aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={close}
              aria-label="Kecilkan asisten"
              title="Kecilkan"
              className="on-dark-hover grid size-10 place-items-center rounded-md text-brand-tint transition-colors duration-150 ease-out"
            >
              <Minus size={18} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </header>

        <div
          ref={logRef}
          tabIndex={0}
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          aria-busy={pending}
          aria-label="Riwayat percakapan asisten"
          className="flex min-h-[240px] flex-1 flex-col gap-4 overflow-y-auto overscroll-contain bg-subtle p-4"
        >
          {serviceState === "offline" && (
            <div
              role="alert"
              className="appear flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning-bg p-3 text-start text-warning"
            >
              <WifiOff size={16} aria-hidden className="mt-0.5 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <p className="text-small font-semibold">Layanan asisten AI belum aktif</p>
                <p className="text-small leading-[1.45]">
                  Jalankan server AI di port 8000, lalu periksa ulang agar asisten dapat membaca stok terbaru.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={checkHealth}
                    className="link-hover text-small font-semibold underline-offset-2"
                  >
                    Periksa ulang koneksi
                  </button>
                </div>
              </div>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col justify-end gap-4">
              <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-3.5 text-start">
                <p className="text-body font-semibold text-fg">Tanya stok dan penjualan toko</p>
                <p className="text-pretty text-body-sm leading-[1.5] text-fg-secondary">
                  Asisten membaca katalog 401 SKU, produk kritis, transaksi penjualan, dan prediksi mingguan secara langsung.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <p className="eyebrow">Mulai cepat</p>
                <div className="flex flex-wrap gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={pending}
                      onClick={() => ask(prompt)}
                      className="assistant-chip"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) =>
                m.from === "user" ? (
                  <div key={m.id} className="appear flex flex-col items-end gap-1 ps-10">
                    <p className="max-w-full break-words rounded-[14px_14px_4px_14px] bg-brand px-3.5 py-2.5 text-start text-body-sm leading-[1.5] text-fg-on-brand text-pretty">
                      {m.text}
                    </p>
                    {m.createdAt && (
                      <span className="tabular text-caption text-fg-secondary">
                        {formatTime(m.createdAt)}
                      </span>
                    )}
                  </div>
                ) : (
                  <div key={m.id} className="appear flex flex-col gap-1.5 pe-6">
                    <div
                      className={cx(
                        "flex flex-col gap-2.5 rounded-[14px_14px_14px_4px] border bg-surface p-3",
                        m.error ? "border-danger" : "border-line",
                      )}
                    >
                      {m.error && (
                        <p className="flex items-center gap-1.5 text-small font-semibold text-danger">
                          <TriangleAlert size={14} aria-hidden className="shrink-0" />
                          Gagal memproses pertanyaan
                        </p>
                      )}
                      <FormattedAnswer text={m.text} isError={m.error} />

                      {!m.error && Array.isArray(m.highlights) && m.highlights.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          {m.highlights.map((item) => (
                            <HighlightCard
                              key={item.sku_code}
                              item={item}
                              onNavigate={() => setOpen(false)}
                            />
                          ))}
                        </div>
                      )}

                      {m.error && m.retryQuestion && (
                        <div>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => ask(m.retryQuestion)}
                            className="btn-secondary min-h-[34px] gap-1.5 px-3 py-1.5 text-small"
                          >
                            <RotateCcw size={13} aria-hidden />
                            Coba kirim ulang
                          </button>
                        </div>
                      )}
                    </div>

                    {(m.sources?.length > 0 || m.createdAt) && (
                      <p className="tabular text-start text-caption text-fg-secondary">
                        {m.sources?.length > 0 ? `Sumber: ${m.sources.join(", ")}` : "Asisten AI"}
                        {m.createdAt ? ` · ${formatTime(m.createdAt)}` : ""}
                      </p>
                    )}
                  </div>
                ),
              )}

              {pending && (
                <div className="appear flex items-center gap-2 pe-8">
                  <div className="flex items-center gap-2 rounded-[14px_14px_14px_4px] border border-line bg-surface px-3.5 py-2.5 text-body-sm text-fg-secondary">
                    <LoaderCircle size={15} aria-hidden className="shrink-0 animate-spin text-brand" />
                    <span>Mengecek data toko…</span>
                  </div>
                </div>
              )}

              {!pending && followUpSuggestions.length > 0 && (
                <div className="appear flex flex-wrap gap-2 pt-1">
                  {followUpSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => ask(s)}
                      className="assistant-chip"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-1.5 border-t border-line bg-surface px-3 pb-3 pt-2.5">
          <form
            noValidate
            className="assistant-composer"
            onSubmit={(e) => {
              e.preventDefault();
              if (pending) return cancelPending();
              ask(draft);
            }}
          >
            <label htmlFor={inputId} className="sr-only">
              Pertanyaan untuk asisten AI
            </label>
            <input
              id={inputId}
              name="question"
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (fieldError) setFieldError("");
              }}
              placeholder="Mis. Stok rok biru SMP ukuran L?"
              autoComplete="off"
              enterKeyHint="send"
              aria-invalid={fieldError ? "true" : undefined}
              aria-describedby={fieldError ? errorId : descId}
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-base text-fg outline-none placeholder:text-fg-placeholder sm:text-body"
            />
            {pending ? (
              <button
                type="button"
                onClick={cancelPending}
                aria-label="Hentikan permintaan"
                className="btn-secondary size-9 shrink-0 rounded-sm p-0 text-fg"
              >
                <Square size={14} fill="currentColor" aria-hidden className="icon-in" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="Kirim pertanyaan"
                className="btn-primary size-9 shrink-0 rounded-sm p-0"
              >
                <ArrowUp size={16} strokeWidth={2} aria-hidden />
              </button>
            )}
          </form>

          {fieldError ? (
            <p id={errorId} className="text-start text-small font-medium text-danger">
              {fieldError}
            </p>
          ) : (
            <p id={descId} className="text-start text-caption text-fg-secondary">
              Menggunakan data stok, penjualan, dan insight toko terkini.
            </p>
          )}
        </div>
      </section>

      <button
        ref={fabRef}
        type="button"
        onClick={() => {
          if (open) return close();
          openPanel();
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Tutup asisten AI" : undefined}
        className={cx(
          "btn on-dark fab-hover fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] end-4 z-40 rounded-full border border-transparent bg-brand-strong text-fg-on-brand shadow-fab sm:bottom-8 sm:end-8",
          open ? "size-[52px] p-0" : "gap-2.5 py-2.5 pe-5 ps-2.5",
        )}
      >
        {open ? (
          <X size={21} strokeWidth={2} aria-hidden className={cx(toggled && "icon-in")} />
        ) : (
          <>
            <span
              aria-hidden
              className={cx(
                "grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.12]",
                toggled && "icon-in",
              )}
            >
              <Sparkles size={17} strokeWidth={1.75} />
            </span>
            <span className={cx(toggled && "appear")}>Tanya Asisten AI</span>
          </>
        )}
      </button>
    </>
  );
}
