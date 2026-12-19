import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Bell, Menu, MessageSquare, Search, Sparkles } from "lucide-react";
import AccountMenu from "./AccountMenu";
import AiAssistant from "./AiAssistant";
import SignOutDialog from "./SignOutDialog";
import NavDrawer from "./NavDrawer";
import { Badge } from "./ui";
import { appNav, navFor, navGroups } from "../data/nav";
import { getSessionUser, signOut } from "../lib/session";
import { STOCK_CHANGED } from "../lib/inventory";
import api from "../services/api";
import { cx } from "../lib/ui-helpers";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

function BrandMark() {
  return (
    <span aria-hidden className="inline-flex h-6 shrink-0 items-center overflow-hidden rounded-sm text-[10px] font-extrabold tracking-wider">
      <span className="bg-asis-blue px-1.5 py-0.5 text-white">ASIS</span>
      <span className="bg-asis-red px-1.5 py-0.5 text-white">AM</span>
    </span>
  );
}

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
      className="input hidden h-11 min-w-0 max-w-[380px] flex-1 items-center gap-2 md:flex"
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
        {isMac ? "⌘K" : "Ctrl K"}
      </kbd>
    </form>
  );
}

function SidebarNav({ items, collapsed, onAskAssistant }) {
  return (
    <nav aria-label="Menu utama" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
      {navGroups.map((group, groupIndex) => {
        const groupItems = items.filter((i) => i.group === group);
        if (group === "Analisis") groupItems.push({ assistant: true });
        if (!groupItems.length) return null;
        return (
          <section key={group} aria-label={group} className="flex flex-col gap-1">
            {!collapsed ? (
              <h2 className="eyebrow px-3 pb-1.5">{group}</h2>
            ) : (
              groupIndex > 0 && <span aria-hidden className="mx-auto mb-1.5 h-px w-8 bg-line" />
            )}
            <ul className="flex flex-col gap-0.5">
              {groupItems.map((i) =>
                i.assistant ? (
                  <li key="asisten">
                    <button
                      type="button"
                      onClick={onAskAssistant}
                      title={collapsed ? "Asisten AI" : "Tanya stok dan penjualan lewat obrolan."}
                      className={cx(
                        "group flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-body font-medium text-fg-secondary transition-colors duration-150 ease-out hover:bg-subtle hover:text-fg",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <MessageSquare size={19} aria-hidden className="shrink-0 text-fg-secondary group-hover:text-fg" />
                      <span className={cx("min-w-0 flex-1 truncate", collapsed && "sr-only")}>Asisten AI</span>
                    </button>
                  </li>
                ) : (
                  <li key={i.to}>
                    <NavLink
                      to={i.to}
                      title={collapsed ? i.label : i.hint}
                      className={({ isActive }) =>
                        cx(
                          "group flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-body transition-colors duration-150 ease-out",
                          isActive
                            ? "bg-brand-soft font-semibold text-brand"
                            : "font-medium text-fg-secondary hover:bg-subtle hover:text-fg",
                          collapsed && "justify-center px-0",
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <i.icon
                            size={19}
                            aria-hidden
                            className={cx("shrink-0", isActive ? "text-brand" : "text-fg-secondary group-hover:text-fg")}
                          />
                          <span className={cx("min-w-0 flex-1 truncate", collapsed && "sr-only")}>{i.label}</span>
                          {!collapsed && i.badge && (
                            <Badge tone={i.badge.tone} className="ml-auto rounded-full px-1.5 py-0 text-caption font-bold">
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("adminSidebarCollapsed") === "true";
    } catch {
      return false;
    }
  });

  function toggleSidebar() {
    setSidebarCollapsed((collapsed) => {
      const next = !collapsed;
      try {
        localStorage.setItem("adminSidebarCollapsed", String(next));
      } catch {
        // Persisting the preference is optional.
      }
      return next;
    });
  }

  // Work that needs the page to be interactive again, run once the drawer has closed.
  const afterDrawer = useRef(null);

  // The drawer only exists below lg; close it if the window grows past that.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e) => e.matches && setMenuOpen(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Sign-out flow: confirm → spinner while the session ends → page fades 200ms → /login.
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

  const askAssistant = () => window.dispatchEvent(new Event("asisten:buka"));

  return (
    <div className={cx("flex min-h-screen bg-page", leaving && "app-leaving")}>
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-brand px-3 py-2 text-body font-semibold text-fg-on-brand focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Lewati ke konten
      </a>

      <aside
        className={cx(
          "sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 ease-out lg:flex",
          sidebarCollapsed ? "w-[76px]" : "w-[264px]",
        )}
      >
        <Link
          to="/dasbor"
          aria-label="Amal Mulia — ke dasbor"
          className={cx(
            "flex h-[68px] shrink-0 items-center gap-2.5 px-5 text-title-sm font-bold tracking-[-0.019em] text-fg transition-colors hover:text-brand",
            sidebarCollapsed && "justify-center px-0",
          )}
        >
          <BrandMark />
          {!sidebarCollapsed && <span className="truncate">Amal Mulia</span>}
        </Link>

        <SidebarNav items={items} collapsed={sidebarCollapsed} onAskAssistant={askAssistant} />

        <div
          className={cx(
            "shrink-0 border-t border-line px-5 py-3 text-small text-fg-secondary",
            sidebarCollapsed && "px-0 text-center font-mono text-caption",
          )}
        >
          {sidebarCollapsed ? "v1.0" : "Toko Seragam Asis Amal Mulia Family · v1.0"}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
          <div className="flex h-[68px] items-center gap-2 px-4 sm:gap-3 sm:px-6">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Buka menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="laci-menu"
              className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg lg:hidden"
            >
              <Menu size={19} aria-hidden />
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
              aria-pressed={sidebarCollapsed}
              title={sidebarCollapsed ? "Lebarkan sidebar" : "Ciutkan sidebar"}
              className="hidden size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg lg:grid"
            >
              <Menu size={19} aria-hidden />
            </button>

            <Link
              to="/dasbor"
              aria-label="Amal Mulia — ke dasbor"
              className="inline-flex items-center gap-2 rounded-md text-title-sm font-bold tracking-[-0.019em] text-fg transition-colors hover:text-brand lg:hidden"
            >
              <BrandMark />
              <span className="hidden sm:inline">Amal Mulia</span>
            </Link>

            <QuickSearch />

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link
                to="/produk"
                aria-label="Cari produk"
                title="Cari produk, SKU, atau ukuran"
                className="grid size-10 place-items-center rounded-lg border border-line bg-surface text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg md:hidden"
              >
                <Search size={19} aria-hidden />
              </Link>
              <button
                type="button"
                onClick={askAssistant}
                aria-label="Buka Asisten AI"
                title="Tanya Asisten AI"
                className="grid size-10 place-items-center rounded-lg border border-line bg-surface text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg lg:hidden"
              >
                <Sparkles size={19} aria-hidden />
              </button>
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
                className="relative grid size-10 place-items-center rounded-lg border border-line bg-surface text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg"
              >
                <Bell size={19} aria-hidden />
                {lowCount > 0 && (
                  <span
                    aria-hidden
                    className="tabular absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-fg-on-brand ring-2 ring-surface"
                  >
                    {lowCount > 99 ? "99+" : lowCount}
                  </span>
                )}
              </Link>
              <AccountMenu user={user} onSignOut={() => setSignOutOpen(true)} />
            </div>
          </div>
        </header>

        <main
          id="konten"
          ref={mainRef}
          tabIndex={-1}
          className="flex w-full flex-1 flex-col gap-6 px-4 pb-[104px] pt-6 outline-none sm:px-6 lg:px-8"
        >
          <div key={pathname} className="page-enter flex flex-col gap-6">
            <Outlet />
          </div>
        </main>
      </div>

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
          afterDrawer.current = askAssistant;
          setMenuOpen(false);
        }}
        onSignOut={() => {
          afterDrawer.current = () => setSignOutOpen(true);
          setMenuOpen(false);
        }}
      />

      <SignOutDialog open={signOutOpen} busy={signingOut} onCancel={() => setSignOutOpen(false)} onConfirm={confirmSignOut} />

      <AiAssistant key={pathname} />
    </div>
  );
}
