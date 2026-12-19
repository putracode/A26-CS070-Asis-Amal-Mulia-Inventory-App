import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  BellRing,
  CheckCircle2,
  LoaderCircle,
  PackagePlus,
  ReceiptText,
  RefreshCw,
  SendHorizontal,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, PageHeader, Switch } from "../../components/ui";
import { cx } from "../../lib/ui-helpers";

const dateTimeFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function errorText(err) {
  const status = err?.response?.status;
  const message = err?.response?.data?.message;
  if (status === 403) return "Hanya pemilik toko yang dapat mengatur notifikasi Telegram.";
  if (status === 503) return message || "Notifikasi Telegram belum aktif di server.";
  if (status === 502) return err?.response?.data?.data?.reason || "Telegram belum bisa dihubungi. Coba lagi.";
  return "Permintaan belum berhasil. Periksa koneksi lalu coba lagi.";
}

function StatTile({ label, value, tone = "default" }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-subtle px-3.5 py-3">
      <span className="text-caption font-medium uppercase tracking-[0.04em] text-fg-secondary">{label}</span>
      <span
        className={cx(
          "tabular text-title font-bold",
          tone === "danger" ? "text-danger" : tone === "brand" ? "text-brand" : "text-fg",
        )}
      >
        {value}
      </span>
    </div>
  );
}

export default function TelegramSettings() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [savingToggle, setSavingToggle] = useState(false);
  const [busyTest, setBusyTest] = useState(false);
  const [busySummary, setBusySummary] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const fetchStatus = useCallback(async () => {
    const { data } = await api.get("/notifications/telegram/status");
    return data.data ?? null;
  }, []);

  useEffect(() => {
    let alive = true;
    fetchStatus()
      .then((data) => {
        if (!alive) return;
        setStatus(data);
        setLoadError(false);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchStatus]);

  async function refreshStatus() {
    setLoading(true);
    setLoadError(false);
    try {
      setStatus(await fetchStatus());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  async function updateAlerts(next) {
    if (!status?.active || savingToggle) return;
    setSavingToggle(true);
    setFeedback(null);
    try {
      const { data } = await api.put("/notifications/telegram/alerts", { enabled: next });
      setStatus(data.data ?? status);
      toast.success(
        next ? "Peringatan stok otomatis Telegram diaktifkan." : "Peringatan stok otomatis Telegram dinonaktifkan.",
      );
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSavingToggle(false);
    }
  }

  async function sendTest() {
    if (busyTest) return;
    setBusyTest(true);
    setFeedback(null);
    try {
      const { data } = await api.post("/notifications/telegram/test");
      const result = data.data ?? {};
      setFeedback({ tone: "ok", text: `Pesan uji berhasil dikirim ke chat ${result.chatId || "tujuan"}.` });
      toast.success("Pesan uji Telegram terkirim.");
      setStatus(await fetchStatus());
    } catch (err) {
      setFeedback({ tone: "error", text: errorText(err) });
      toast.error("Pesan uji belum terkirim.");
    } finally {
      setBusyTest(false);
    }
  }

  async function sendSummary() {
    if (busySummary) return;
    setBusySummary(true);
    setFeedback(null);
    try {
      const { data } = await api.post("/notifications/telegram/low-stock");
      const result = data.data ?? {};
      setFeedback({
        tone: "ok",
        text: `Ringkasan terkirim: ${result.total ?? 0} ukuran (${result.critical ?? 0} kritis, ${result.warning ?? 0} menipis).`,
      });
      toast.success("Ringkasan stok Telegram terkirim.");
      setStatus(await fetchStatus());
    } catch (err) {
      setFeedback({ tone: "error", text: errorText(err) });
      toast.error("Ringkasan stok belum terkirim.");
    } finally {
      setBusySummary(false);
    }
  }

  const active = Boolean(status?.active);
  const alertsEnabled = Boolean(status?.alertsEnabled);
  const triggerActive = Boolean(status?.triggerActive);
  const outbox = status?.outbox ?? { pending: 0, sending: 0, sent: 0, failed: 0 };

  return (
    <>
      <PageHeader
        pretitle="Pengaturan · Super admin"
        title="Notifikasi Telegram"
        description="Atur peringatan stok menipis dan kritis yang dikirim otomatis ke bot Telegram toko."
      >
        <button type="button" className="btn-secondary min-h-[40px]" onClick={refreshStatus} disabled={loading}>
          <RefreshCw size={15} aria-hidden className={loading ? "animate-spin" : undefined} />
          {loading ? "Memuat…" : "Muat ulang status"}
        </button>
      </PageHeader>

      {loading && !status && (
        <Card className="flex items-center justify-center gap-2 px-5 py-12 text-body-sm text-fg-secondary">
          <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] text-brand motion-reduce:animate-none" />
          Memuat status Telegram…
        </Card>
      )}

      {loadError && !status && (
        <Card className="flex flex-col items-center gap-3 px-5 py-12 text-center">
          <TriangleAlert size={22} aria-hidden className="text-warning" />
          <p className="max-w-[46ch] text-pretty text-body leading-[1.5] text-fg">
            Status notifikasi Telegram belum bisa dimuat. Periksa koneksi ke server lalu coba lagi.
          </p>
          <button type="button" className="btn-secondary" onClick={refreshStatus}>
            <RefreshCw size={15} aria-hidden />
            Coba lagi
          </button>
        </Card>
      )}

      {status && (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Card aria-labelledby="status-telegram">
              <CardHeader id="status-telegram" title="Status integrasi">
                <Badge tone={active ? "brand" : "warning"}>{active ? "Aktif" : "Nonaktif"}</Badge>
              </CardHeader>
              <div className="flex flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className={cx(
                      "grid size-10 shrink-0 place-items-center rounded-xl",
                      active ? "bg-brand-soft text-brand" : "bg-warning-bg text-warning",
                    )}
                  >
                    <BellRing size={19} />
                  </span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-body font-semibold text-fg">
                      {active ? "Bot Telegram terhubung" : "Integrasi Telegram belum aktif"}
                    </p>
                    <p className="text-pretty text-small leading-snug text-fg-secondary">
                      {active
                        ? "Token bot dan chat tujuan sudah terbaca backend. Semua pengiriman dilakukan dari server, bukan dari browser."
                        : "Aktifkan TELEGRAM_ENABLED=true, TELEGRAM_BOT_TOKEN, dan TELEGRAM_CHAT_ID di .env backend, lalu jalankan ulang backend."}
                    </p>
                  </div>
                </div>

                <dl className="grid gap-4 rounded-xl border border-line bg-subtle p-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-caption font-medium text-fg-secondary">Chat tujuan</dt>
                    <dd className="tabular text-body-sm font-semibold text-fg">{status.chatId || "Belum diatur"}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-caption font-medium text-fg-secondary">Worker pengiriman</dt>
                    <dd className="text-body-sm font-semibold text-fg">{status.workerStarted ? "Berjalan" : "Tidak berjalan"}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-caption font-medium text-fg-secondary">Mode notifikasi</dt>
                    <dd className="text-body-sm font-semibold text-fg">
                      {triggerActive ? "Otomatis aktif" : active ? "Hanya tes manual" : "Nonaktif"}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-caption font-medium text-fg-secondary">URL tautan pesan</dt>
                    <dd className="break-all text-body-sm font-semibold text-fg">{status.appUrl || "—"}</dd>
                  </div>
                </dl>

                {!active && (
                  <p className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning-bg px-3.5 py-3 text-small text-warning">
                    <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0" />
                    <span>Kontrol peringatan otomatis dinonaktifkan sampai integrasi Telegram aktif di server.</span>
                  </p>
                )}
              </div>
            </Card>

            <Card aria-labelledby="trigger-telegram">
              <CardHeader id="trigger-telegram" title="Peringatan otomatis">
                <Badge tone={triggerActive ? "brand" : "neutral"}>{alertsEnabled ? "Aktif" : "Nonaktif"}</Badge>
              </CardHeader>
              <div className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-subtle p-4">
                  <div className="flex min-w-[15rem] flex-1 flex-col gap-1">
                    <p className="text-body font-semibold text-fg">Kirim peringatan stok otomatis</p>
                    <p className="text-pretty text-small leading-relaxed text-fg-secondary">
                      Saat nonaktif, bot berhenti mengirim peringatan otomatis baru. Tombol tes manual di bawah tetap bisa
                      dipakai untuk mengecek koneksi.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {savingToggle && (
                      <LoaderCircle
                        size={15}
                        aria-hidden
                        className="animate-[spin_800ms_linear_infinite] text-fg-secondary motion-reduce:animate-none"
                      />
                    )}
                    <Switch
                      checked={active && alertsEnabled}
                      onChange={updateAlerts}
                      label="Aktifkan peringatan stok otomatis"
                      disabled={!active || savingToggle}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <p className="eyebrow">Kapan pesan otomatis dikirim</p>
                  <ul className="flex flex-col gap-2 text-body-sm text-fg-secondary">
                    <li className="flex items-start gap-2.5">
                      <ReceiptText size={15} aria-hidden className="mt-0.5 shrink-0 text-brand" />
                      <span>Penjualan menurunkan stok ke status Menipis atau Kritis.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <PackagePlus size={15} aria-hidden className="mt-0.5 shrink-0 text-brand" />
                      <span>Pengurangan atau penyesuaian stok turun melewati batas minimum.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <TrendingUp size={15} aria-hidden className="mt-0.5 shrink-0 text-brand" />
                      <span>Prediksi baru membuat stok minimum meningkat hingga status produk memburuk.</span>
                    </li>
                  </ul>
                  <p className="rounded-lg border border-line bg-subtle px-3.5 py-2.5 text-small text-fg-secondary">
                    Hanya perubahan status yang memburuk yang dikirim. Penjualan saat status tetap sama tidak memicu pesan
                    berulang.
                  </p>
                </div>
              </div>
            </Card>

            <Card aria-labelledby="tes-telegram">
              <CardHeader id="tes-telegram" title="Tes manual" />
              <div className="flex flex-col gap-4 p-5">
                <p className="text-pretty text-body-sm leading-relaxed text-fg-secondary">
                  Kirim pesan langsung ke chat tujuan. Tombol ini tetap berfungsi meskipun peringatan otomatis sedang
                  dinonaktifkan.
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    className="btn-primary min-h-[42px] disabled:opacity-50"
                    disabled={!active || busyTest}
                    aria-busy={busyTest}
                    onClick={sendTest}
                  >
                    {busyTest ? (
                      <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
                    ) : (
                      <SendHorizontal size={15} aria-hidden />
                    )}
                    {busyTest ? "Mengirim…" : "Kirim pesan uji"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary min-h-[42px] disabled:opacity-50"
                    disabled={!active || busySummary}
                    aria-busy={busySummary}
                    onClick={sendSummary}
                  >
                    {busySummary ? (
                      <LoaderCircle size={15} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
                    ) : (
                      <BellRing size={15} aria-hidden />
                    )}
                    {busySummary ? "Mengirim…" : "Kirim ringkasan stok sekarang"}
                  </button>
                </div>
                {feedback && (
                  <p
                    role="status"
                    className={cx(
                      "flex items-start gap-2 rounded-lg border px-3.5 py-3 text-body-sm",
                      feedback.tone === "ok"
                        ? "border-brand/25 bg-brand-soft text-brand-strong"
                        : "border-danger/25 bg-danger-bg text-danger",
                    )}
                  >
                    {feedback.tone === "ok" ? (
                      <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0" />
                    ) : (
                      <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
                    )}
                    <span>{feedback.text}</span>
                  </p>
                )}
              </div>
            </Card>
          </div>

          <Card aria-labelledby="antrean-telegram" className="flex flex-col">
            <CardHeader id="antrean-telegram" title="Antrean pengiriman" />
            <div className="flex flex-col gap-4 p-5">
              <div className="grid grid-cols-2 gap-2.5">
                <StatTile label="Menunggu" value={outbox.pending ?? 0} />
                <StatTile label="Diproses" value={outbox.sending ?? 0} />
                <StatTile label="Terkirim" value={outbox.sent ?? 0} tone="brand" />
                <StatTile label="Gagal" value={outbox.failed ?? 0} tone={(outbox.failed ?? 0) > 0 ? "danger" : "default"} />
              </div>
              <p className="text-pretty text-small leading-relaxed text-fg-secondary">
                Peringatan otomatis masuk antrean ini dulu agar transaksi toko tidak ikut gagal bila Telegram sedang
                gangguan. Worker mencoba ulang pengiriman yang gagal secara otomatis.
              </p>
              {status.settingsUpdatedAt && (
                <p className="border-t border-line pt-3 text-small text-fg-secondary">
                  Pengaturan terakhir diubah:{" "}
                  <span className="font-medium text-fg">{dateTimeFmt.format(new Date(status.settingsUpdatedAt))}</span>
                </p>
              )}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
