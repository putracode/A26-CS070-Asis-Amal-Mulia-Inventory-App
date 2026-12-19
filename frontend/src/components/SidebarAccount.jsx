import { LogOut } from "lucide-react";
import { cx } from "../lib/ui-helpers";

/**
 * Signed-in account block pinned to the bottom of the desktop sidebar.
 * Collapsed mode keeps the avatar and sign-out button reachable as icons.
 */
export default function SidebarAccount({ user, collapsed, onSignOut }) {
  if (collapsed) {
    return (
      <div className="flex shrink-0 flex-col items-center gap-1.5 border-t border-line px-2 py-3">
        <span
          title={`${user.name} · ${user.roleLabel} · ${user.email}`}
          aria-label={`Akun ${user.name} (${user.roleLabel})`}
          role="img"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-body-sm font-bold text-brand"
        >
          {user.initials}
        </span>
        <button
          type="button"
          onClick={onSignOut}
          aria-label={`Keluar dari akun ${user.name}`}
          title="Keluar dari akun"
          className="grid size-9 place-items-center rounded-lg text-fg-secondary transition-colors duration-150 hover:bg-danger-bg hover:text-danger"
        >
          <LogOut size={18} aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-line p-3">
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-subtle p-2.5">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-body-sm font-bold text-brand"
        >
          {user.initials}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5" title={user.email}>
          <span className="truncate text-body-sm font-semibold text-fg">{user.name}</span>
          <span className="truncate text-small text-fg-secondary">{user.roleLabel}</span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          aria-label={`Keluar dari akun ${user.name}`}
          title="Keluar dari akun"
          className={cx(
            "grid size-9 shrink-0 place-items-center rounded-lg text-fg-secondary transition-colors duration-150",
            "hover:bg-danger-bg hover:text-danger",
          )}
        >
          <LogOut size={17} aria-hidden />
        </button>
      </div>
      <p className="mt-2 px-1 text-caption text-fg-secondary">Toko Seragam Asis Amal Mulia Family · v1.0</p>
    </div>
  );
}
