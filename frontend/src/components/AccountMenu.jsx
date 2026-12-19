import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, LogOut, Users } from "lucide-react";
import { roleShort } from "../lib/session";
import { cx } from "../lib/ui-helpers";

const timeFmt = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" });

/**
 * Account chip + menu (design "Animasi · Keluar Akun", frames 1–4).
 * Menu enters 180ms (opacity, scale 0.96 → 1, y −6 → 0) from the top-right
 * corner and leaves in 120ms. Reduced motion keeps the fade only.
 */
export default function AccountMenu({ user, onSignOut }) {
  const [open, setOpen] = useState(false);
  const chipRef = useRef(null);
  const panelRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector('[role="menuitem"]')?.focus();
    function onDoc(e) {
      if (!panelRef.current?.contains(e.target) && !chipRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);

  function close() {
    setOpen(false);
    chipRef.current?.focus();
  }

  function onKey(e) {
    const items = [...panelRef.current.querySelectorAll('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") close();
    else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      items[(i + step + items.length) % items.length]?.focus();
    }
  }

  const item = "row-hover flex w-full items-center gap-2.5 rounded-md px-2.5 py-[9px] text-left text-body-sm";
  const since = user.signedInAt ? timeFmt.format(new Date(user.signedInAt)) : null;

  return (
    <div className="relative">
      <button
        ref={chipRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Menu akun ${user.name} (${user.roleLabel})`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={cx(
          "chip-hover flex items-center gap-2.5 rounded-md py-1 pl-1.5 pr-2 text-left transition-colors duration-[120ms] ease-out",
          open && "bg-muted",
        )}
      >
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-sm bg-brand-soft text-small font-bold text-brand">
          {user.initials}
        </span>
        <span className="hidden flex-col sm:flex">
          <span className="text-body-sm font-semibold text-fg">{user.name}</span>
          <span className="text-small text-fg-secondary">{user.roleLabel}</span>
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={cx(
            "hidden shrink-0 text-fg-secondary transition-transform duration-[180ms] ease-out sm:block",
            open && "rotate-180",
          )}
        />
      </button>

      <div
        ref={panelRef}
        onKeyDown={onKey}
        inert={!open}
        className={cx(
          "absolute right-0 top-[calc(100%+8px)] z-40 w-72 origin-top-right rounded-lg border border-line bg-surface p-1.5 shadow-panel",
          // visibility flips at once on open (so focus can land) and waits for the fade on close.
          open
            ? "visible translate-y-0 scale-100 opacity-100 transition-[opacity,transform] duration-[180ms] ease-out"
            : "invisible opacity-0 transition-[opacity,transform,visibility] duration-[120ms] ease-out motion-safe:-translate-y-1.5 motion-safe:scale-[0.96]",
        )}
      >
        <div className="flex items-center gap-3 border-b border-line p-2.5">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-body-sm font-bold text-brand">
            {user.initials}
          </span>
          <p className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-body font-semibold text-fg">{user.name}</span>
            <span className="truncate text-small text-fg-secondary" title={user.email}>
              {roleShort[user.role] ?? user.roleLabel} · {user.email}
            </span>
          </p>
        </div>
        {since && (
          <p className="flex items-center gap-2 px-2.5 py-2 text-small text-fg-secondary">
            <span aria-hidden className="size-[7px] rounded-full bg-brand-mid" />
            Masuk sejak {since}
          </p>
        )}

        <div id={menuId} role="menu" aria-label="Menu akun" className="flex flex-col gap-0.5">
          {user.role === "owner" && (
            <>
              <Link role="menuitem" to="/pengguna" onClick={() => setOpen(false)} className={cx(item, "font-medium text-fg")}>
                <Users size={17} aria-hidden className="shrink-0 text-fg-secondary" />
                Kelola pengguna
              </Link>
              <div role="separator" className="my-1 h-px bg-line" />
            </>
          )}
          <button
            role="menuitem"
            type="button"
            aria-keyshortcuts="Control+Q"
            onClick={() => {
              setOpen(false);
              // The dialog returns focus to whatever had it before: make that the chip.
              chipRef.current?.focus();
              onSignOut();
            }}
            className={cx(item, "danger-hover font-semibold text-danger")}
          >
            <LogOut size={17} aria-hidden className="shrink-0" />
            <span className="flex-1">Keluar</span>
            <kbd className="font-sans text-caption font-normal text-fg-placeholder">Ctrl Q</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
