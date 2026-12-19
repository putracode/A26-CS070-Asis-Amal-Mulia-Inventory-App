import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { ChevronRight, LogOut, MessageSquare, X } from "lucide-react";
import { Badge } from "./ui";
import { navGroups } from "../data/nav";
import api from "../services/api";
import { cx } from "../lib/ui-helpers";
import { compactRupiah, formatNumber, isoDate } from "../lib/inventory";

const CLOSE_MS = 200;

/**
 * Mobile navigation drawer (design "Mobile · Variasi Navigasi", variant E).
 * A modal <dialog>: the browser traps focus, makes the page inert, handles
 * Escape and returns focus to the menu button on close.
 */
export default function NavDrawer({ id, open, onClose, onClosed, user, items, onAskAssistant, onSignOut }) {
  const ref = useRef(null);
  const [today, setToday] = useState(null);

  // Penjualan hari ini dari backend, diambil ulang setiap kali laci dibuka.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const day = isoDate(0);
    api
      .get("/transactions", { params: { startDate: day, endDate: day, limit: 1 } })
      .then(({ data }) => alive && setToday(data.meta ?? null))
      .catch(() => alive && setToday(null));
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (open) {
      delete dialog.dataset.closing;
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) return;
    // Play the exit, then close for real.
    dialog.dataset.closing = "";
    const t = setTimeout(() => {
      dialog.close();
      delete dialog.dataset.closing;
      onClosed?.();
    }, CLOSE_MS);
    return () => clearTimeout(t);
    // onClosed is read when the timer fires; re-running on its identity would restart the exit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const item = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body";
  const iconTile = "grid size-9 shrink-0 place-items-center rounded-lg";

  return (
    <dialog
      id={id}
      ref={ref}
      aria-label="Menu"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Only the backdrop reports the dialog itself as the target.
      onClick={(e) => e.target === ref.current && onClose()}
      className="drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(316px,calc(100vw-3rem))] max-w-none border-0 bg-surface p-0 text-fg shadow-panel"
    >
      <div className="flex h-full flex-col gap-[18px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div className="flex items-center gap-3 pl-1">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-small font-bold text-brand">
            {user.initials}
          </span>
          <p className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-title-sm font-bold">{user.name}</span>
            <span className="text-small text-fg-secondary">{user.roleLabel} · Amal Mulia</span>
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu"
            className="grid size-[34px] shrink-0 place-items-center rounded-lg bg-muted text-fg transition-colors duration-150 hover:bg-brand-soft hover:text-brand"
          >
            <X size={17} aria-hidden />
          </button>
        </div>

        <Link
          to="/penjualan"
          onClick={onClose}
          className="on-dark flex items-center gap-3 rounded-xl bg-brand-strong p-3.5 transition-colors duration-150 hover:bg-brand"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="flex items-center gap-1.5 text-small font-semibold text-brand-accent">
              <span aria-hidden className="size-[7px] rounded-full bg-brand-accent" />
              Penjualan hari ini
            </span>
            <span className="tabular text-title font-bold text-fg-on-brand">
              {today ? `${formatNumber(today.total ?? 0)} nota · ${compactRupiah(Number(today.totalRevenue) || 0)}` : "—"}
            </span>
            <span className="sr-only">Lihat penjualan hari ini</span>
          </span>
          <ChevronRight size={18} aria-hidden className="shrink-0 text-brand-tint" />
        </Link>

        <nav aria-label="Menu utama" className="-mx-1 flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain px-1">
          {navGroups.map((group) => {
            const groupItems = items.filter((i) => i.group === group);
            if (group === "Analisis") groupItems.push({ assistant: true });
            if (!groupItems.length) return null;
            return (
              <section key={group} aria-labelledby={`laci-${group}`} className="flex flex-col gap-1.5">
                <h2 id={`laci-${group}`} className="eyebrow px-0.5 pb-1">
                  {group}
                </h2>
                <ul className="flex flex-col gap-0.5">
                  {groupItems.map((i) =>
                    i.assistant ? (
                      <li key="asisten">
                        <button type="button" onClick={onAskAssistant} className={cx(item, "row-hover font-medium")}>
                          <span aria-hidden className={cx(iconTile, "bg-subtle text-fg-secondary")}>
                            <MessageSquare size={18} />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="text-body-sm font-semibold">Asisten AI</span>
                            <span className="text-small leading-snug text-fg-secondary">Tanya stok lewat obrolan.</span>
                          </span>
                        </button>
                      </li>
                    ) : (
                      <li key={i.to}>
                        <NavLink
                          to={i.to}
                          onClick={onClose}
                          title={i.hint}
                          className={({ isActive }) => cx(item, isActive ? "bg-brand-soft font-bold text-brand" : "row-hover font-medium")}
                        >
                          {({ isActive }) => (
                            <>
                              <span aria-hidden className={cx(iconTile, isActive ? "bg-brand text-fg-on-brand" : "bg-subtle text-fg-secondary")}>
                                <i.icon size={18} />
                              </span>
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate text-body-sm font-semibold">{i.drawerLabel ?? i.label}</span>
                                {i.hint && (
                                  <span className={cx("text-small leading-snug", isActive ? "text-brand-strong" : "text-fg-secondary")}>
                                    {i.hint}
                                  </span>
                                )}
                              </span>
                              {i.badge && (
                                <Badge tone={i.badge.tone}>
                                  <span aria-hidden>{i.badge.text}</span>
                                  <span className="sr-only">{i.badge.srText}</span>
                                </Badge>
                              )}
                            </>
                          )}
                        </NavLink>
                      </li>
                    ),
                  )}
                </ul>
              </section>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 border-t border-line pt-3">
          <button type="button" onClick={onSignOut} className={cx(item, "row-hover flex-1 font-semibold text-danger")}>
            <span aria-hidden className={cx(iconTile, "bg-danger-bg text-danger")}>
              <LogOut size={18} />
            </span>
            <span className="min-w-0 flex-1 text-body-sm">Keluar</span>
          </button>
          <span className="pr-1 text-small text-fg-secondary">v1.0</span>
        </div>
      </div>
    </dialog>
  );
}
