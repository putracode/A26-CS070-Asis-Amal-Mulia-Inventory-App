import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, MessageCircle, MessageSquare, RotateCcw, SendHorizontal, X } from "lucide-react";
import api from "../services/api";
import { cx } from "../lib/ui-helpers";
import { waLink } from "../config/store";

const STORAGE_KEY = "amal_mulia_public_chat_v1";
const MAX_MESSAGES = 12;
let msgSeq = 0;

function makeId(prefix) {
  msgSeq += 1;
  return `${prefix}-${msgSeq}`;
}

const QUICK_QUESTIONS = [
  "Jam buka toko?",
  "Alamat & lokasi toko?",
  "Harga seragam SD–SMA?",
  "Syarat grosir & bordir?",
];

function renderMessageContent(text) {
  const parts = String(text || "").split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, i) => {
    if (!/^https?:\/\//.test(part)) return part;
    const cleanUrl = part.replace(/[.,!?;:)]+$/, "");
    const trailing = part.slice(cleanUrl.length);
    return (
      <span key={i}>
        <a
          href={cleanUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-asis-blue underline underline-offset-2 hover:text-asis-blue-dark"
        >
          {cleanUrl}
        </a>
        {trailing}
      </span>
    );
  });
}

function loadHistory() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_MESSAGES) : [];
  } catch {
    return [];
  }
}

function saveHistory(messages) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_MESSAGES)));
  } catch {
    // Ignore storage quota issues in private browsing.
  }
}

export default function PublicChatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(loadHistory);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const triggerRef = useRef(null);
  const closeRef = useRef(null);

  const closePanel = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    saveHistory(messages);
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    const initialFocus = window.matchMedia("(pointer: coarse)").matches ? closeRef : inputRef;
    initialFocus.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === "Escape") closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closePanel]);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, pending, open]);

  async function sendQuestion(rawText) {
    const question = rawText.trim();
    if (!question || pending) return;

    const historyPayload = messages
      .filter((m) => !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg = { id: makeId("u"), role: "user", content: question };
    setMessages((prev) => [...prev, userMsg].slice(-MAX_MESSAGES));
    setDraft("");
    setPending(true);

    try {
      const { data } = await api.post("/chatbot/public", {
        question,
        history: historyPayload,
      });
      const payload = data?.data ?? {};
      setMessages((prev) =>
        [
          ...prev,
          {
            id: makeId("a"),
            role: "assistant",
            content: payload.answer || "Maaf, saya belum menemukan informasi yang dimaksud.",
            suggestions: Array.isArray(payload.suggestions) ? payload.suggestions : [],
            suggestWhatsapp: Boolean(payload.suggestWhatsapp),
          },
        ].slice(-MAX_MESSAGES),
      );
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        "Asisten toko sedang tidak tersedia. Silakan hubungi WhatsApp kami langsung.";
      setMessages((prev) =>
        [
          ...prev,
          {
            id: makeId("e"),
            role: "assistant",
            content: msg,
            error: true,
            suggestWhatsapp: true,
          },
        ].slice(-MAX_MESSAGES),
      );
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendQuestion(draft);
  }

  function clearChat() {
    if (pending) return;
    setMessages([]);
    sessionStorage.removeItem(STORAGE_KEY);
    inputRef.current?.focus();
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant" && !m.error);
  const followUps = lastAssistant?.suggestions?.length ? lastAssistant.suggestions : [];

  return (
    <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-50 md:bottom-6 md:right-6">
      <section
        id="tanya-toko-panel"
        aria-label="Asisten informasi toko Asis Amal Mulia"
        data-open={open ? "true" : "false"}
        inert={!open}
        className="assistant-panel absolute bottom-[calc(100%+0.5rem)] right-0 flex h-[min(500px,calc(100dvh-6rem-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] w-[min(360px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-asis-blue-line bg-white shadow-panel"
      >
        <header className="flex items-center justify-between gap-2 bg-asis-blue px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-white/15">
              <MessageSquare size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold leading-tight text-white">Tanya Toko Amal Mulia</h2>
              <p className="text-[11px] text-white/80">Info jam buka, lokasi, harga &amp; grosir</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearChat}
                disabled={pending}
                aria-label="Mulai percakapan baru"
                title="Mulai percakapan baru"
                className="grid size-11 place-items-center rounded-lg text-white transition-colors hover:bg-white/15 disabled:opacity-50"
              >
                <RotateCcw size={15} aria-hidden />
              </button>
            )}
            <button
              type="button"
              ref={closeRef}
              onClick={closePanel}
              aria-label="Tutup asisten toko"
              className="grid size-11 place-items-center rounded-lg text-white transition-colors hover:bg-white/15"
            >
              <X size={17} aria-hidden />
            </button>
          </div>
        </header>

        <div ref={listRef} className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain bg-[#f6f9fe] p-4">
          {messages.length === 0 ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-2xl rounded-tl-sm border border-asis-blue-line/70 bg-white px-3.5 py-3 text-sm leading-relaxed text-zinc-700">
                Halo! Ada yang ingin ditanyakan seputar jam buka, lokasi ITC Kebon Kelapa, katalog harga, panduan ukuran, atau pesanan grosir sekolah?
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendQuestion(q)}
                    className="min-h-11 rounded-xl border border-asis-blue-line bg-white px-3 py-2 text-left text-sm font-medium text-asis-blue transition-colors hover:bg-asis-blue-soft"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <div key={m.id} className={cx("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
                  <div
                    className={cx(
                      "max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere]",
                      m.role === "user"
                        ? "rounded-tr-sm bg-asis-blue text-white"
                        : m.error
                          ? "rounded-tl-sm border border-red-200 bg-red-50 text-red-700"
                          : "rounded-tl-sm border border-zinc-200 bg-white text-zinc-700",
                    )}
                  >
                    {m.role === "assistant" ? renderMessageContent(m.content) : m.content}
                  </div>
                  {m.suggestWhatsapp && (
                    <a
                      href={waLink("Halo, saya mau tanya stok dan ukuran seragam.")}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-asis-blue px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-asis-blue-dark"
                    >
                      <MessageCircle size={13} aria-hidden />
                      Chat admin di WhatsApp
                    </a>
                  )}
                </div>
              ))}

              {pending && (
                <div className="flex items-center gap-2 self-start rounded-2xl rounded-tl-sm border border-zinc-200 bg-white px-3.5 py-2.5 text-xs text-zinc-500">
                  <LoaderCircle size={14} aria-hidden className="animate-spin text-asis-blue motion-reduce:animate-none" />
                  Mencari informasi toko…
                </div>
              )}

              {!pending && followUps.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {followUps.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendQuestion(q)}
                      className="min-h-11 rounded-xl border border-asis-blue-line bg-white px-3 py-2 text-left text-sm text-asis-blue hover:bg-asis-blue-soft"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-1 border-t border-zinc-200 bg-white p-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="public-chat-input" className="sr-only">
              Tulis pertanyaan seputar toko
            </label>
            <input
              ref={inputRef}
              id="public-chat-input"
              type="text"
              maxLength={300}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Tulis pertanyaan seputar toko…"
              disabled={pending}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-zinc-300 bg-slate-50 px-3 py-2 text-base text-zinc-800 transition-colors focus:border-asis-blue focus:bg-white"
            />
            <button
              type="submit"
              disabled={pending || !draft.trim()}
              aria-label="Kirim pertanyaan"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-asis-blue text-white transition-[background-color,transform] duration-150 hover:bg-asis-blue-dark active:scale-[0.96] disabled:opacity-45"
            >
              <SendHorizontal size={16} aria-hidden />
            </button>
          </div>
          {draft.length >= 240 && (
            <p className="tabular text-right text-[10px] text-zinc-400">{draft.length}/300</p>
          )}
        </form>
      </section>

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="tanya-toko-panel"
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-asis-blue px-4 text-sm font-semibold text-white shadow-fab transition-[background-color,transform] duration-150 ease-out hover:bg-asis-blue-dark active:scale-[0.96]"
      >
        {open ? <X size={18} aria-hidden /> : <MessageSquare size={18} aria-hidden />}
        <span>{open ? "Tutup" : "Tanya Toko"}</span>
      </button>
    </div>
  );
}
