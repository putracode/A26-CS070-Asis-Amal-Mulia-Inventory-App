import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Bell, CheckCircle2, LoaderCircle, PackagePlus, TriangleAlert } from "lucide-react";
import { Badge } from "./ui";
import { alertTone, displayName, formatNumber, productBase } from "../lib/inventory";
import { cx } from "../lib/ui-helpers";

const severity = { KRITIS: 0, MENIPIS: 1 };

/**
 * Bell button + stock reminder popover. Lists the most urgent low-stock sizes
 * (critical first, then lowest stock) and links to the full list / stock-in form.
 */
export default function StockNotifications({ items, error }) {
  const location = useLocation();
  const [openKey, setOpenKey] = useState(null);
  // Tying the open panel to the history entry closes it automatically on navigation.
  const open = openKey !== null && openKey === location.key;
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();

  const setOpen = useCallback(
    (next) => {
      const value = typeof next === "function" ? next(open) : next;
      setOpenKey(value ? location.key : null);
    },
    [open, location.key],
  );

  const ready = Array.isArray(items);
  const count = ready ? items.length : null;
  const critical = ready ? items.filter((p) => p.alert_status === "KRITIS").length : 0;
  const warning = ready ? items.filter((p) => p.alert_status === "MENIPIS").length : 0;
  const urgent = ready
    ? [...items]
        .sort(
          (a, b) =>
            (severity[a.alert_status] ?? 2) - (severity[b.alert_status] ?? 2) ||
            (Number(a.current_stock) || 0) - (Number(b.current_stock) || 0) ||
            String(a.sku_code).localeCompare(String(b.sku_code)),
        )
        .slice(0, 5)
    : [];
  const remaining = ready ? Math.max(0, count - urgent.length) : 0;

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector("a, button")?.focus();
    function onDoc(e) {
      if (!panelRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open, setOpen]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  const label = !ready
    ? error
      ? "Notifikasi stok: data belum bisa dimuat"
      : "Notifikasi stok"
    : count > 0
      ? `Notifikasi stok: ${count} ukuran perlu dipesan`
      : "Notifikasi stok: semua stok aman";

  const reminder =
    critical > 0
      ? `${formatNumber(critical)} ukuran kritis${warning > 0 ? ` dan ${formatNumber(warning)} menipis` : ""}. Stok kritis berada di ≤ ½ batas minimum — prioritaskan restock atau catat stok masuk.`
      : `${formatNumber(warning)} ukuran sudah mencapai batas minimum. Siapkan restock sebelum stok habis.`;

  return (
    <div className="relative" onKeyDown={(e) => e.key === "Escape" && open && (e.preventDefault(), close())}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        title="Notifikasi stok menipis"
        className={cx(
          "relative grid size-10 place-items-center rounded-lg border border-line bg-surface text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg",
          open && "bg-subtle text-fg",
        )}
      >
        <Bell size={19} aria-hidden />
        {count > 0 && (
          <span
            aria-hidden
            className="tabular absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-fg-on-brand ring-2 ring-surface"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      <div
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-label="Notifikasi stok"
        inert={!open}
        className={cx(
          "absolute right-0 top-[calc(100%+14px)] z-50 w-[min(380px,calc(100vw-2rem))] origin-top-right overflow-hidden rounded-xl border border-line bg-surface shadow-panel",
          open
            ? "visible translate-y-0 scale-100 opacity-100 transition-[opacity,transform] duration-[180ms] ease-out"
            : "invisible opacity-0 transition-[opacity,transform,visibility] duration-[120ms] ease-out motion-safe:-translate-y-1.5 motion-safe:scale-[0.96]",
        )}
      >
        <div className="flex items-start gap-3 border-b border-line px-4 py-3.5">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
            <Bell size={17} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-body font-semibold text-fg">Notifikasi stok</h2>
              {ready && critical > 0 && (
                <Badge tone="danger" className="tabular">
                  {formatNumber(critical)} kritis
                </Badge>
              )}
              {ready && critical === 0 && count > 0 && (
                <Badge tone="warning" className="tabular">
                  {formatNumber(count)} menipis
                </Badge>
              )}
              {ready && count === 0 && <Badge tone="brand">Aman</Badge>}
            </div>
            <p className="text-small text-fg-secondary">
              {!ready
                ? error
                  ? "Data stok belum bisa dimuat."
                  : "Memeriksa stok menipis…"
                : count > 0
                  ? `${formatNumber(count)} ukuran perlu dipesan · pengingat restock`
                  : "Tidak ada ukuran yang mencapai batas minimum"}
            </p>
          </div>
        </div>

        <div className="max-h-[min(56vh,420px)] overflow-y-auto overscroll-contain">
          {!ready && !error && (
            <p role="status" className="flex items-center gap-2.5 px-4 py-6 text-body-sm text-fg-secondary">
              <LoaderCircle size={16} aria-hidden className="shrink-0 animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
              Memuat pengingat stok…
            </p>
          )}

          {!ready && error && (
            <p className="px-4 py-6 text-body-sm text-fg-secondary">
              Daftar stok menipis belum bisa dimuat. Muat ulang halaman atau buka menu Produk & Stok.
            </p>
          )}

          {ready && count === 0 && (
            <div className="flex items-start gap-3 px-4 py-6">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                <CheckCircle2 size={18} />
              </span>
              <div className="flex flex-col gap-0.5">
                <p className="text-body-sm font-semibold text-fg">Semua stok aman</p>
                <p className="text-small text-fg-secondary">
                  Semua ukuran berada di atas stok minimum. Tidak ada yang perlu dipesan sekarang.
                </p>
              </div>
            </div>
          )}

          {ready && count > 0 && (
            <>
              <div className="px-4 pt-3.5">
                <div
                  className={cx(
                    "flex items-start gap-2.5 rounded-lg p-3 text-small",
                    critical > 0 ? "bg-danger-bg text-danger" : "bg-warning-bg text-warning",
                  )}
                >
                  <TriangleAlert size={16} aria-hidden className="mt-px shrink-0" />
                  <p className="min-w-0 flex-1 font-medium">{reminder}</p>
                </div>
              </div>

              <p className="eyebrow px-4 pb-1 pt-3.5">Paling mendesak</p>
              <ul aria-label="Ukuran yang perlu dipesan" className="pb-1">
                {urgent.map((item, i) => {
                  const isCritical = item.alert_status === "KRITIS";
                  const unit = item.unit || "pcs";
                  return (
                    <li key={item.id} className={cx(i > 0 && "border-t border-line")}>
                      <Link
                        to={`/produk?q=${encodeURIComponent(item.sku_code)}`}
                        onClick={() => setOpen(false)}
                        className="row-hover flex items-start gap-3 px-4 py-3"
                      >
                        <span
                          aria-hidden
                          className={cx(
                            "mt-0.5 grid size-9 shrink-0 place-items-center rounded-full",
                            isCritical ? "bg-danger-bg text-danger" : "bg-warning-bg text-warning",
                          )}
                        >
                          <TriangleAlert size={16} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-body-sm font-semibold text-fg">
                            {displayName(productBase(item.full_name))}
                          </span>
                          <span className="text-small text-fg-secondary">
                            Uk. {item.size} · {item.sku_code} · min {formatNumber(item.min_stock)} {unit}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <Badge tone={alertTone[item.alert_status] ?? "neutral"} className="tabular">
                            Sisa {formatNumber(item.current_stock)} {unit}
                          </Badge>
                          <span
                            className={cx(
                              "text-caption font-semibold",
                              isCritical ? "text-danger" : "text-warning",
                            )}
                          >
                            {isCritical ? "Kritis" : "Menipis"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {remaining > 0 && (
                <p className="border-t border-line px-4 py-2 text-small text-fg-secondary">
                  +{formatNumber(remaining)} ukuran lainnya perlu dipesan
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line bg-subtle px-4 py-3">
          {ready && count > 0 ? (
            <Link
              to="/produk?stok=menipis"
              onClick={() => setOpen(false)}
              className="link-hover inline-flex items-center gap-1 text-body-sm font-semibold text-brand"
            >
              Lihat semua ({formatNumber(count)})
              <ArrowRight size={14} aria-hidden />
            </Link>
          ) : (
            <Link
              to="/produk"
              onClick={() => setOpen(false)}
              className="link-hover inline-flex items-center gap-1 text-body-sm font-semibold text-brand"
            >
              Buka Produk &amp; Stok
              <ArrowRight size={14} aria-hidden />
            </Link>
          )}
          <Link
            to="/stok-masuk"
            onClick={() => setOpen(false)}
            className="link-hover inline-flex items-center gap-1.5 text-small font-medium text-fg-secondary hover:text-fg"
          >
            <PackagePlus size={15} aria-hidden />
            Catat stok masuk
          </Link>
        </div>
      </div>
    </div>
  );
}
