import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Bell, Menu, Search } from "lucide-react";
import AccountMenu from "./AccountMenu";
import AiAssistant from "./AiAssistant";
import SignOutDialog from "./SignOutDialog";
import NavDrawer from "./NavDrawer";
import { Badge } from "./ui";
import { appNav, navFor } from "../data/nav";
import { getSessionUser, signOut } from "../lib/session";
import { STOCK_CHANGED } from "../lib/inventory";
import api from "../services/api";
import { cx } from "../lib/ui-helpers";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

function QuickSearch() {
  const ref = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form
      role="search"
      className="input ml-auto hidden w-[280px] shrink-0 xl:flex"
      onSubmit={(e) => {
        e.preventDefault();
        const q = ref.current.value.trim();
        navigate(q ? `/produk?q=${encodeURIComponent(q)}` : "/produk");
        ref.current.blur();
      }}
    >
      <Search size={16} aria-hidden className="shrink-0 text-fg-secondary" />
      <label htmlFor="quick-search" className="sr-only">
        Cari produk, SKU, atau ukuran
      </label>
      <input
        id="quick-search"
        ref={ref}
        type="search"
        placeholder="Cari produk, SKU, atau ukuran…"
        autoComplete="off"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.value = "";
            e.currentTarget.blur();
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-placeholder"
      />
      <kbd className="rounded-sm border border-line px-[5px] py-px font-sans text-caption text-fg-secondary">
        {isMac ? "⌘ K" : "Ctrl K"}
      </kbd>
    </form>
  );
}

export default function AppLayout() {
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  const firstRender = useRef(true);
  const navigate = useNavigate();
  // RequireAuth guarantees a session here.
  const [user] = useState(getSessionUser);
  const { state } = useLocation();

  useEffect(() => {
    if (state?.denied) toast("Menu Pengguna hanya untuk pemilik toko.", { id: "denied" });
  }, [state]);
  // Sizes at or below their minimum stock, for the bell and the Produk badge.
  const [lowCount, setLowCount] = useState(null);
  useEffect(() => {
    let alive = true;
    async function loadLow() {
      try {
        const { data } = await api.get("/products/low-stock");
        if (alive) setLowCount((data.data ?? []).length);
      } catch {
        // Leave the last known count; the badge is a hint, not critical.
      }
    }
    loadLow();
    window.addEventListener(STOCK_CHANGED, loadLow);
    return () => {
      alive = false;
      window.removeEventListener(STOCK_CHANGED, loadLow);
    };
  }, []);
  const items = navFor(user.role).map((item) =>
    item.to === "/produk" && lowCount
      ? { ...item, badge: { text: String(lowCount), tone: "danger", srText: `${lowCount} ukuran stok menipis` } }
      : item,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  // Work that needs the page to be interactive again, run once the drawer has closed.
  const afterDrawer = useRef(null);

  // The drawer only exists below lg; close it if the window grows past that.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e) => e.matches && setMenuOpen(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Sign-out flow (design "Animasi · Keluar Akun"): confirm → spinner while the
  // session ends → page fades 200ms → /login, where a toast confirms it.
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function confirmSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    await signOut();
    setSignOutOpen(false);
    setLeaving(true);
    setTimeout(() => navigate("/login", { replace: true, state: { signedOut: user.name } }), 200);
  }

  // Ctrl+Q opens the sign-out dialog from anywhere in the app.
  useEffect(() => {
    function onKey(e) {
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "q") {
        e.preventDefault();
        setSignOutOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const page = appNav.find((n) => pathname.startsWith(n.to));
    document.title = `${page?.title ?? "Amal Mulia"} · Amal Mulia`;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    // While the drawer is open the page is inert, so focus moves after it closes.
    if (document.querySelector("#laci-menu[open]")) afterDrawer.current = () => mainRef.current?.focus();
    else mainRef.current?.focus();
  }, [pathname]);

  return (
    <div className={cx("flex min-h-screen flex-col bg-page", leaving && "app-leaving")}>
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-brand px-3 py-2 text-body font-semibold text-fg-on-brand focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Lewati ke konten
      </a>

      <header className="sticky top-0 z-30">
        <div className="flex h-[60px] items-center gap-3 border-b border-line bg-surface px-4 sm:gap-[18px] sm:px-8">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Buka menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-controls="laci-menu"
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-fg transition-colors duration-150 hover:bg-subtle lg:hidden"
          >
            <Menu size={19} aria-hidden />
          </button>
          <Link to="/dasbor" className="inline-flex items-center gap-2.5 rounded-md py-1 text-title-sm font-bold tracking-[-0.019em] text-fg transition-colors hover:text-brand">
            <span aria-hidden className="inline-flex h-6 items-center overflow-hidden rounded-sm text-[10px] font-extrabold tracking-wider">
              <span className="bg-asis-blue px-1.5 py-0.5 text-white">ASIS</span>
              <span className="bg-asis-red px-1.5 py-0.5 text-white">AM</span>
            </span>
            <span>Amal Mulia</span>
          </Link>
          <div className="ml-auto flex items-center gap-1.5">
            <Link
              to="/produk"
              aria-label="Cari produk"
              title="Cari produk, SKU, atau ukuran"
              className="grid size-10 place-items-center rounded-lg text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg xl:hidden"
            >
              <Search size={19} aria-hidden />
            </Link>
            <Link
              to="/produk?stok=menipis"
              aria-label={
                lowCount
                  ? `Notifikasi: ${lowCount} ukuran stok menipis. Buka daftar produk yang perlu dipesan.`
                  : lowCount === 0
                    ? "Notifikasi: tidak ada stok menipis"
                    : "Notifikasi stok"
              }
              title={lowCount ? `${lowCount} ukuran perlu dipesan` : "Tidak ada stok menipis"}
              className="relative grid size-10 place-items-center rounded-lg text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg"
            >
              <Bell size={19} aria-hidden />
              {lowCount > 0 && (
                <span
                  aria-hidden
                  className="tabular absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-fg-on-brand ring-2 ring-surface"
                >
                  {lowCount > 99 ? "99+" : lowCount}
                </span>
              )}
            </Link>
          </div>
          <div className="hidden border-l border-line pl-2.5 lg:block">
            <AccountMenu user={user} onSignOut={() => setSignOutOpen(true)} />
          </div>
        </div>

        <nav aria-label="Menu utama" className="hidden h-[56px] items-center gap-0.5 border-b border-line bg-surface px-4 sm:px-6 lg:flex">
          <ul className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
            {items.map(({ to, label, icon: Icon, hint, group, badge }, idx) => {
              const showDivider = idx > 0 && group !== items[idx - 1].group;
              return (
                <li key={to} className="flex shrink-0 items-center">
                  {showDivider && <span aria-hidden className="mx-1 h-5 w-px bg-line" />}
                  <NavLink
                    to={to}
                    title={hint}
                    className={({ isActive }) =>
                      cx(
                        "flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-body transition-colors duration-150 ease-out",
                        isActive
                          ? "bg-brand-soft font-semibold text-brand"
                          : "font-medium text-fg-secondary hover:bg-subtle hover:text-fg",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={17} aria-hidden className={isActive ? "text-brand" : undefined} />
                        <span>{label}</span>
                        {badge && (
                          <Badge tone={badge.tone} className="rounded-full px-1.5 py-0 text-caption font-bold">
                            <span aria-hidden>{badge.text}</span>
                            <span className="sr-only">{badge.srText}</span>
                          </Badge>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
          <QuickSearch />
        </nav>
      </header>

      <main
        id="konten"
        ref={mainRef}
        tabIndex={-1}
        className="flex w-full flex-1 flex-col gap-5 px-4 pb-[104px] pt-7 outline-none sm:px-8"
      >
        <div key={pathname} className="page-enter flex flex-col gap-5">
          <Outlet />
        </div>
      </main>

      <NavDrawer
        id="laci-menu"
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onClosed={() => {
          afterDrawer.current?.();
          afterDrawer.current = null;
        }}
        user={user}
        items={items}
        onAskAssistant={() => {
          afterDrawer.current = () => window.dispatchEvent(new Event("asisten:buka"));
          setMenuOpen(false);
        }}
        onSignOut={() => {
          afterDrawer.current = () => setSignOutOpen(true);
          setMenuOpen(false);
        }}
      />

      <SignOutDialog open={signOutOpen} busy={signingOut} onCancel={() => setSignOutOpen(false)} onConfirm={confirmSignOut} />

      <AiAssistant />
    </div>
  );
}
