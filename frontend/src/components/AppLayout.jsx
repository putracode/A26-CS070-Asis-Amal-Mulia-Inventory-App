import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { LoaderCircle, Menu, Search, X } from "lucide-react";
import SignOutDialog from "./SignOutDialog";
import NavDrawer from "./NavDrawer";
import SidebarAccount from "./SidebarAccount";
import StockNotifications from "./StockNotifications";
import { Badge } from "./ui";
import { appNav, navFor, navGroups } from "../data/nav";
import { getSessionUser, signOut } from "../lib/session";
import { STOCK_CHANGED, alertLabel, alertTone, displayName, formatNumber, productBase } from "../lib/inventory";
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
  const rootRef = useRef(null);
  const navigate = useNavigate();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    }
    function onDoc(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDoc);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDoc);
    };
  }, []);

  // Debounced Elasticsearch search; Enter still falls back to the Products table search.
  useEffect(() => {
    const term = query.trim();
    if (!term) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get("/products/search", { params: { q: term, limit: 6 } });
        if (cancelled) return;
        setResults(data.data ?? []);
        setMeta(data.meta ?? null);
        setError(false);
        setActive(0);
      } catch {
        if (cancelled) return;
        setResults([]);
        setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function reset() {
    setQuery("");
    setResults([]);
    setMeta(null);
    setOpen(false);
    setLoading(false);
    setError(false);
    setActive(0);
    ref.current?.focus();
  }

  function choose(row) {
    setOpen(false);
    setQuery("");
    setResults([]);
    setMeta(null);
    navigate(`/produk?q=${encodeURIComponent(row.sku_code)}`);
    ref.current?.blur();
  }

  function submitSearch() {
    const term = query.trim();
    setOpen(false);
    setQuery("");
    setResults([]);
    setMeta(null);
    navigate(term ? `/produk?q=${encodeURIComponent(term)}` : "/produk");
    ref.current?.blur();
  }

  function onInputChange(e) {
    const value = e.target.value;
    const term = value.trim();
    setQuery(value);
    setActive(0);
    if (!term) {
      setResults([]);
      setMeta(null);
      setOpen(false);
      setLoading(false);
      setError(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    setError(false);
  }

  function onInputKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else if (results.length) setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length) setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && results[active]) choose(results[active]);
      else submitSearch();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  const showEmpty = open && !loading && !error && query.trim() !== "" && results.length === 0;

  return (
    <div ref={rootRef} className="relative hidden min-w-0 max-w-[380px] flex-1 md:block">
      <form
        role="search"
        className="input flex h-11 min-w-0 items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submitSearch();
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
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${listId}-${results[active].id}` : undefined}
          value={query}
          placeholder="Cari produk, SKU, atau ukuran…"
          autoComplete="off"
          onChange={onInputChange}
          onFocus={() => query.trim() && setOpen(true)}
          onKeyDown={onInputKeyDown}
          className="quick-search-input min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-placeholder"
        />
        {query ? (
          <button
            type="button"
            onClick={reset}
            aria-label="Hapus pencarian"
            title="Hapus pencarian"
            className="grid size-7 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-muted hover:text-fg"
          >
            <X size={14} aria-hidden />
          </button>
        ) : (
          <kbd className="rounded-sm border border-line px-[5px] py-px font-sans text-caption text-fg-secondary">
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        )}
      </form>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+14px)] z-50 overflow-hidden rounded-xl border border-line bg-surface shadow-panel">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-subtle px-3.5 py-2.5">
            <span className="text-caption font-semibold uppercase tracking-[0.05em] text-fg-secondary">
              Hasil pencarian
            </span>
            {meta?.engine === "elasticsearch" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-brand/20 bg-brand-soft px-2 py-0.5 text-caption font-medium text-brand">
                <span aria-hidden className="size-1.5 rounded-full bg-brand" />
                Elasticsearch
              </span>
            ) : loading ? (
              <span className="text-caption text-fg-secondary">Mencari stok…</span>
            ) : meta ? (
              <span className="text-caption text-fg-secondary">Database</span>
            ) : null}
          </div>

          <div className="max-h-[min(60vh,360px)] overflow-y-auto">
            {loading ? (
              <p role="status" className="flex items-center gap-2.5 px-3.5 py-5 text-body-sm text-fg-secondary">
                <LoaderCircle size={16} aria-hidden className="shrink-0 animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
                Mencari stok…
              </p>
            ) : error ? (
              <p className="px-3.5 py-5 text-body-sm text-fg-secondary">
                Pencarian cepat belum bisa dimuat. Tekan Enter untuk mencari di halaman Produk.
              </p>
            ) : showEmpty ? (
              <p className="px-3.5 py-5 text-body-sm text-fg-secondary">
                Tidak ada produk yang cocok dengan “{query.trim()}”. Tekan Enter untuk mencari di tabel.
              </p>
            ) : (
              <ul id={listId} role="listbox" aria-label="Hasil pencarian produk" className="py-1">
                {results.map((row, index) => {
                  const tone = alertTone[row.alert_status] ?? "ok";
                  const unit = row.unit || "pcs";
                  const selected = index === active;
                  return (
                    <li
                      key={row.id}
                      id={`${listId}-${row.id}`}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActive(index)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(row)}
                      className={cx(
                        "flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors duration-150",
                        selected ? "bg-subtle" : "bg-surface",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-body-sm font-semibold text-fg">
                          {displayName(productBase(row.full_name))}
                          <span className="font-medium text-fg-secondary"> · Uk. {row.size}</span>
                        </span>
                        <span className="tabular text-caption text-fg-secondary">
                          {row.sku_code} · min {formatNumber(row.min_stock)} {unit}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={cx(
                            "tabular text-body-sm font-semibold",
                            tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-fg",
                          )}
                        >
                          {formatNumber(row.current_stock)} {unit}
                        </span>
                        <span
                          className={cx(
                            "inline-flex items-center gap-1 text-caption font-medium",
                            tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-fg-secondary",
                          )}
                        >
                          <span
                            aria-hidden
                            className={cx(
                              "size-1.5 rounded-full",
                              tone === "danger" ? "bg-danger" : tone === "warning" ? "bg-warning" : "bg-brand",
                            )}
                          />
                          {alertLabel[tone]}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {results.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-line bg-subtle px-3.5 py-2 text-caption text-fg-secondary">
              <span>↑↓ pilih · Enter buka</span>
              <span>
                {results.length} hasil{meta?.tookMs != null ? ` · ${meta.tookMs} ms` : ""}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SidebarNav({ items, collapsed }) {
  return (
    <nav aria-label="Menu utama" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
      {navGroups.map((group, groupIndex) => {
        const groupItems = items.filter((i) => i.group === group);
        if (!groupItems.length) return null;
        return (
          <section key={group} aria-label={group} className="flex flex-col gap-1">
            {!collapsed ? (
              <h2 className="eyebrow px-3 pb-1.5">{group}</h2>
            ) : (
              groupIndex > 0 && <span aria-hidden className="mx-auto mb-1.5 h-px w-8 bg-line" />
            )}
            <ul className="flex flex-col gap-0.5">
              {groupItems.map((i) => (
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
              ))}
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

  // Low-stock rows for the bell reminder, notification panel, and Produk badge.
  const [lowItems, setLowItems] = useState(null);
  const [lowError, setLowError] = useState(false);
  useEffect(() => {
    let alive = true;
    async function loadLow() {
      try {
        const { data } = await api.get("/products/low-stock");
        if (alive) {
          setLowItems(data.data ?? []);
          setLowError(false);
        }
      } catch {
        // Keep the last known reminder; the notification panel is a hint, not critical.
        if (alive) setLowError(true);
      }
    }
    loadLow();
    window.addEventListener(STOCK_CHANGED, loadLow);
    return () => {
      alive = false;
      window.removeEventListener(STOCK_CHANGED, loadLow);
    };
  }, []);

  const lowCount = lowItems ? lowItems.length : null;
  const items = navFor(user.role).map((item) =>
    item.to === "/produk" && lowCount > 0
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

  const assistantPage = pathname === "/asisten";

  return (
    <div
      className={cx(
        "flex bg-page",
        assistantPage ? "h-dvh overflow-hidden" : "min-h-screen",
        leaving && "app-leaving",
      )}
    >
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

        <SidebarNav items={items} collapsed={sidebarCollapsed} />
        <SidebarAccount user={user} collapsed={sidebarCollapsed} onSignOut={() => setSignOutOpen(true)} />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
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
              <StockNotifications items={lowItems} error={lowError} />
            </div>
          </div>
        </header>

        <main
          id="konten"
          ref={mainRef}
          tabIndex={-1}
          className={cx(
            "flex min-h-0 w-full flex-1 flex-col outline-none",
            assistantPage ? "overflow-hidden" : "gap-6 px-4 pb-[104px] pt-6 sm:px-6 lg:px-8",
          )}
        >
          <div key={pathname} className={cx("page-enter flex min-h-0 flex-1 flex-col", !assistantPage && "gap-6")}>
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
        onSignOut={() => {
          afterDrawer.current = () => setSignOutOpen(true);
          setMenuOpen(false);
        }}
      />

      <SignOutDialog open={signOutOpen} busy={signingOut} onCancel={() => setSignOutOpen(false)} onConfirm={confirmSignOut} />
    </div>
  );
}
