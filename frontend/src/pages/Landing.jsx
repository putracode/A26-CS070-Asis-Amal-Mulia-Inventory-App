import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  Clock,
  MapPin,
  Menu,
  MessageCircle,
  Navigation,
  X,
} from "lucide-react";
import { cx } from "../lib/ui-helpers";
import PublicChatbot from "../components/PublicChatbot";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL, MAPS_EMBED, MAPS_URL, STORE, WHATSAPP_DISPLAY, waLink } from "../config/store";
import {
  faqs,
  heroPhoto,
  levels,
  photoSrc,
  sizeGuides,
  steps,
  unsplash,
  wholesaleNote,
  wholesalePhoto,
  wholesalePoints,
} from "../data/landing";

// Visual design adapted from the "Fintara" PrebuiltUI template: floating pill header,
// centered section headings with a green accent, white cards on soft blue tints, recolored to the store logo (blue, red, yellow).

const external = (href) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

const navLinks = [
  ["Katalog", "#katalog"],
  ["Panduan ukuran", "#panduan-ukuran"],
  ["Grosir sekolah", "#grosir"],
  ["Lokasi", "#lokasi"],
  ["FAQ", "#faq"],
];

const section = "mt-16 px-4 sm:mt-20 sm:px-6 lg:mt-28 lg:px-8";
const stockInquiryUrl = waLink("Halo, saya mau tanya stok seragam sekolah. Ukuran apa saja yang tersedia?");

// Every WhatsApp action: wa.me link with a message that fits where it was clicked.
// `arrow` is the template's pill with a white circle on the right.
function WaButton({ message, children, tone = "dark", arrow, className }) {
  const href = waLink(message);
  return (
    <a
      href={href}
      {...external(href)}
      className={cx(
        "group inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full text-center text-sm font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
        arrow ? "py-2.5 pl-5 pr-2.5" : "px-6 py-3",
        tone === "dark" && "bg-asis-blue text-white hover:bg-asis-blue-dark",
        tone === "light" && "bg-white text-asis-blue hover:bg-asis-blue-soft",
        className,
      )}
    >
      {!arrow && <MessageCircle size={16} aria-hidden />}
      {children}
      {arrow && (
        <span
          aria-hidden
          className={cx("grid size-6 shrink-0 place-items-center rounded-full", tone === "light" ? "bg-asis-blue text-white" : "bg-white text-asis-blue")}
        >
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      )}
    </a>
  );
}

function OutlineLink({ href, children, className }) {
  return (
    <a
      href={href}
      {...external(href)}
      className={cx(
        "group inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-zinc-200/90 bg-white/90 px-6 py-3 text-sm text-zinc-800 transition-[background-color,border-color,transform] duration-150 ease-out hover:border-asis-blue-line hover:bg-white active:scale-[0.97]",
        className,
      )}
    >
      {children}
    </a>
  );
}

function SectionIntro({ label, id, children, accent, lead, className }) {
  return (
    <div className={cx("mx-auto mb-8 flex max-w-2xl flex-col items-start sm:mb-10 sm:items-center sm:text-center lg:mb-16", className)}>
      <p data-reveal className="mb-3 text-xs font-semibold uppercase tracking-wide text-asis-blue sm:mb-5">
        {label}
      </p>
      <h2 id={id} data-reveal className="text-3xl font-medium leading-tight tracking-tight text-zinc-800 [text-wrap:balance] sm:text-4xl lg:text-5xl">
        {children} {accent && <span className="text-asis-blue">{accent}</span>}
      </h2>
      {lead && (
        <p data-reveal className="mt-3 max-w-md text-base leading-relaxed text-zinc-600 [text-wrap:pretty]">
          {lead}
        </p>
      )}
    </div>
  );
}

// Roving-tabindex tablist: arrows, Home and End move between tabs. Styled as the
// template's segmented pill switch.
function Tabs({ items, value, onChange, label, idPrefix }) {
  const refs = useRef([]);
  const index = items.findIndex((t) => t.id === value);
  const move = (next) => {
    const i = (next + items.length) % items.length;
    onChange(items[i].id);
    refs.current[i]?.focus();
  };
  const onKeyDown = (e) => {
    const keys = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: items.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    move(keys[e.key]);
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex max-w-full flex-wrap justify-center gap-1 rounded-3xl border border-zinc-200 bg-white p-1 sm:rounded-full">
      {items.map((t, i) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => (refs.current[i] = el)}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={on}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cx(
              "min-h-11 rounded-full px-3 py-2 text-sm font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] sm:px-4",
              on ? "bg-gradient-to-r from-asis-blue-deep to-asis-blue text-white" : "text-zinc-500 hover:text-zinc-900",
            )}
          >
            {t.tab}
          </button>
        );
      })}
    </div>
  );
}

// The store logo drawn in HTML: blue "ASIS" block, red "AMAL MULIA" block, yellow bar below.
function Logo({ className }) {
  return (
    <span className={cx("inline-flex flex-col", className)}>
      <span className="flex items-stretch text-white">
        <span className="bg-asis-blue px-2 py-1 text-base font-bold leading-none tracking-wide">ASIS</span>
        <span className="flex items-center bg-asis-red px-2 py-1 text-[11px] font-bold uppercase leading-none tracking-wide">Amal Mulia</span>
      </span>
      <span aria-hidden className="h-[3px] bg-asis-yellow" />
    </span>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const navRef = useRef(null);
  const toggleRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event) => {
      if (!navRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [open]);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)] sm:px-4 sm:pt-4">
      <nav
        ref={navRef}
        aria-label="Navigasi utama"
        onKeyDown={(event) => {
          if (!open || event.key !== "Escape") return;
          setOpen(false);
          toggleRef.current?.focus();
        }}
        className="pointer-events-auto relative mx-auto flex max-w-5xl items-center justify-between gap-1 border-b border-zinc-200 bg-white px-2 py-2 min-[400px]:px-4 sm:gap-4 sm:rounded-full sm:border sm:border-black/5 sm:bg-white/95 sm:py-2.5 sm:pl-5 sm:pr-3 sm:backdrop-blur-md md:pl-6"
      >
        <Link to="/" aria-label="Asis Amal Mulia Family, beranda" className="inline-flex min-h-11 shrink-0 items-center">
          <Logo />
        </Link>
        <ul className="hidden items-center gap-6 text-sm font-medium text-zinc-700 lg:flex">
          {navLinks.map(([label, href]) => (
            <li key={href}>
              <a href={href} className="whitespace-nowrap transition-colors hover:text-zinc-500">
                {label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1 sm:gap-2">
          <a
            href={stockInquiryUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden min-h-11 items-center gap-2 rounded-lg bg-emerald-800 px-4 py-1.5 text-white hover:bg-emerald-900 md:inline-flex"
          >
            <MessageCircle size={18} aria-hidden />
            <span className="flex flex-col items-start">
              <span className="text-xs leading-tight">WhatsApp</span>
              <span className="whitespace-nowrap text-sm font-semibold leading-tight">Tanya stok &amp; ukuran</span>
            </span>
          </a>
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls={open ? "menu-mobile" : undefined}
            aria-label={open ? "Tutup menu" : "Buka menu"}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-zinc-200 px-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 lg:hidden"
          >
            {open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
            Menu
          </button>
        </div>
        {open && (
          <div id="menu-mobile" className="appear absolute inset-x-0 top-[calc(100%+0.5rem)] max-h-[calc(100dvh-11rem)] overflow-y-auto overscroll-contain rounded-2xl border border-black/5 bg-white p-3 shadow-xl lg:hidden">
            <ul className="flex flex-col gap-1">
              {navLinks.map(([label, href]) => (
                <li key={href}>
                  <a
                    href={href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative w-full overflow-hidden bg-[#f6f9fe] bg-[radial-gradient(ellipse_120%_80%_at_50%_-20%,#ffffff_35%,#e8f0fb_70%,#d2e1f6_100%)] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8 lg:pt-44"
    >
      <img
        src="/images/ornaments/hero-stitch-ornament.webp"
        alt=""
        aria-hidden="true"
        className="ornament-float pointer-events-none absolute right-0 top-20 hidden w-28 select-none opacity-40 md:block lg:right-8 lg:top-28 lg:w-44"
      />
      <img
        src="/images/ornaments/hero-stitch-ornament.webp"
        alt=""
        aria-hidden="true"
        className="ornament-float-delayed pointer-events-none absolute left-10 top-52 hidden w-36 -scale-x-100 -rotate-12 select-none opacity-40 lg:block xl:left-20"
      />

      <div className="relative z-10 mx-auto max-w-5xl sm:text-center">
        <h1 id="hero-title" className="enter mx-auto max-w-3xl text-[clamp(2rem,8vw,2.5rem)] font-semibold leading-tight tracking-tight text-zinc-900 [text-wrap:balance] md:text-5xl lg:text-[56px]">
          Seragam sekolah lengkap, <span className="bg-[linear-gradient(transparent_82%,theme(colors.asis.yellow)_82%)] text-asis-blue">dari SD sampai SMA.</span>
        </h1>
        <p className="enter enter-2 mx-auto mt-3 max-w-xl text-base leading-relaxed text-zinc-700 [text-wrap:pretty]">
          Eceran dan grosir, termasuk pramuka dan atribut. Datang ke toko di ITC Kebon Kelapa atau pesan lewat WhatsApp.
        </p>
        <div className="enter enter-3 mt-6 flex flex-col items-center justify-center gap-2 sm:mt-8 sm:flex-row sm:gap-4">
          <a href="#katalog" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-asis-blue px-6 text-sm font-semibold text-white hover:bg-asis-blue-dark sm:w-fit sm:rounded-full">
            Lihat katalog dan harga
            <ArrowRight size={16} aria-hidden />
          </a>
          <OutlineLink href={MAPS_URL} className="w-full max-sm:min-h-12 max-sm:rounded-lg sm:w-fit">
            Lihat lokasi toko
            <ArrowUpRight size={16} aria-hidden />
          </OutlineLink>
        </div>
      </div>
      <div className="enter enter-3 relative mx-auto mt-8 max-w-6xl sm:mt-12 md:mt-16">
        <div className="relative aspect-[4/3] overflow-hidden rounded-t-3xl border-x border-t border-zinc-200 bg-zinc-50 sm:aspect-[16/9] lg:aspect-[2/1]">
          {/* The group stands from ~29% to ~85% of the square photo; keep headroom above the tallest heads. */}
          <img
            src={photoSrc(heroPhoto, 1600, 900)}
            alt={heroPhoto.alt}
            className="absolute inset-0 size-full object-cover object-[50%_70%] sm:object-[50%_54%] lg:object-[50%_52%]"
            fetchPriority="high"
          />
          {/* Fade into the section below, like the template's dashboard preview. */}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white to-transparent" />
        </div>
      </div>
    </section>
  );
}

// One section for one decision: the level photos are the tabs, the panel below
// shows what that level's package holds and what it costs.
function Catalog({ level, setLevel }) {
  const refs = useRef([]);
  const l = levels.find((x) => x.id === level);
  const index = levels.indexOf(l);
  const [amount, unit] = l.price.split(" / ");

  const onKeyDown = (e) => {
    const keys = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: levels.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const i = (keys[e.key] + levels.length) % levels.length;
    setLevel(levels[i].id);
    refs.current[i]?.focus();
    refs.current[i]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <section id="katalog" aria-labelledby="katalog-title" className={section}>
      <SectionIntro label="Katalog" id="katalog-title" accent="dan harga" lead="Pilih jenjang untuk melihat isi paket dan harganya.">
        Isi paket
      </SectionIntro>

      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div
          role="tablist"
          aria-label="Jenjang seragam"
          onKeyDown={onKeyDown}
          className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0 lg:gap-5"
        >
          {levels.map((x, i) => {
            const on = x.id === level;
            return (
              <button
                key={x.id}
                ref={(el) => (refs.current[i] = el)}
                type="button"
                role="tab"
                id={`katalog-tab-${x.id}`}
                aria-selected={on}
                aria-controls="katalog-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => setLevel(x.id)}
                data-reveal
                style={{ "--reveal-delay": `${i * 45}ms` }}
                className={cx(
                  "group flex w-[44vw] max-w-[200px] shrink-0 snap-start flex-col gap-3 rounded-2xl border bg-white p-2 text-left transition-[border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98] md:w-auto md:max-w-none",
                  on ? "border-asis-blue shadow-sm ring-4 ring-asis-blue-soft" : "border-zinc-100 hover:shadow-sm",
                )}
              >
                <span className="relative block aspect-square overflow-hidden rounded-xl bg-asis-blue-soft">
                  <img
                    src={photoSrc(x.photo, 440, 440)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover transition-[scale] duration-300 ease-out motion-safe:group-hover:scale-[1.03]"
                  />
                </span>
                <span className="flex items-center gap-2 px-1.5 pb-1.5">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: x.color }} />
                  <span className={cx("text-sm leading-tight", on ? "font-semibold text-zinc-900" : "font-medium text-zinc-500 group-hover:text-zinc-800")}>{x.title}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div
          key={l.id}
          id="katalog-panel"
          role="tabpanel"
          aria-labelledby={`katalog-tab-${l.id}`}
          className="appear grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
        >
          <div className="flex flex-col gap-6 rounded-2xl border border-asis-blue-deep bg-gradient-to-br from-asis-blue-deep to-asis-blue p-6 text-white lg:p-8">
            <h3 className="text-sm font-medium text-white/80">{l.title}</h3>
            <p className="flex flex-col gap-1">
              <span className="text-xs text-white/70">Mulai</span>
              <span className="tabular flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="whitespace-nowrap text-3xl font-semibold leading-none tracking-tight lg:text-5xl">{amount}</span>
                {unit && <span className="text-sm text-white/80">/ {unit}</span>}
              </span>
            </p>
            <p className="flex items-center gap-2 text-sm text-white/80">
              <Check size={16} aria-hidden className="shrink-0 text-asis-yellow" />
              {l.wholesale ?? wholesaleNote}
            </p>
            <WaButton arrow tone="light" message={`Halo, saya mau tanya ${l.title}. Ukuran: `} className="mt-auto self-start">
              Pesan {l.title.charAt(0).toLowerCase() + l.title.slice(1)}
            </WaButton>
          </div>
          <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8">
            <p className="text-sm font-medium text-zinc-700">{l.packageLabel ?? "Isi paket"}</p>
            <dl className="mt-2 flex flex-col">
              {l.package.map(([k, v]) => (
                <div key={k} className="flex flex-col gap-0.5 border-b border-zinc-100 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <dt className="flex items-center gap-2 text-sm text-zinc-500">
                    <Check size={16} aria-hidden className="shrink-0 text-asis-blue" />
                    {k}
                  </dt>
                  <dd className="pl-6 text-sm font-medium text-zinc-800 sm:pl-0 sm:text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

function SizeGuide() {
  const [id, setId] = useState("sd");
  const g = sizeGuides.find((x) => x.id === id);
  return (
    <section id="panduan-ukuran" aria-labelledby="ukuran-title" className={section}>
      <SectionIntro
        label="Panduan ukuran"
        id="ukuran-title"
        accent="tinggi badan anak."
        lead="Seragam pramuka memakai nomor yang sama. Belum yakin? Kirim tinggi badan dan ukuran seragam lama lewat WhatsApp, kami bantu pilihkan."
      >
        Cari ukuran dari
      </SectionIntro>
      <div className="relative mx-auto flex max-w-3xl min-w-0 flex-col items-center gap-6" data-reveal>
        <Tabs items={sizeGuides} value={id} onChange={setId} label="Tabel ukuran" idPrefix="ukuran" />
        <div className="relative w-full">
          <img
            src="/images/ornaments/spot-measuring-tape.webp"
            alt=""
            aria-hidden="true"
            loading="lazy"
            data-reveal="spot"
            style={{ "--reveal-delay": "140ms" }}
            className="pointer-events-none absolute -right-8 -top-16 z-10 hidden w-24 rotate-6 select-none lg:block"
          />
          <div id="ukuran-panel" role="tabpanel" aria-labelledby={`ukuran-tab-${g.id}`} className="w-full overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
          <table className="w-full text-left">
            <caption className="sr-only">{g.caption}</caption>
            <thead className="bg-zinc-50">
              <tr>
                {g.columns.map((c) => (
                  <th key={c} scope="col" className="px-2 py-3 text-xs font-medium uppercase tracking-wide text-zinc-500 sm:px-6">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular">
              {g.rows.map((row) => (
                <tr key={row[0]} className="border-t border-zinc-100 transition-colors hover:bg-asis-blue-soft/60">
                  {row.map((cell, j) =>
                    j === 0 ? (
                      <th key={j} scope="row" className="px-2 py-3.5 text-sm font-semibold text-zinc-800 sm:px-6">
                        {cell}
                      </th>
                    ) : (
                      <td key={j} className="px-2 py-3.5 text-sm text-zinc-600 sm:px-6">
                        {cell}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
        <WaButton arrow message={`Halo, saya mau tanya ukuran ${g.title.toLowerCase()}. Tinggi badan anak:  cm`}>
          Tanya ukuran
        </WaButton>
      </div>
    </section>
  );
}

function Wholesale() {
  return (
    <section id="grosir" aria-labelledby="grosir-title" className={section}>
      <div className="mx-auto grid max-w-6xl overflow-hidden rounded-3xl border border-asis-red-dark bg-gradient-to-br from-asis-red-dark to-asis-red lg:grid-cols-2">
        <img
          src={unsplash(wholesalePhoto.id, 1200, 760)}
          alt={wholesalePhoto.alt}
          loading="lazy"
          className="aspect-[600/377] size-full object-cover lg:aspect-auto"
          data-reveal
        />
        <div className="relative flex flex-col items-start gap-6 p-6 sm:p-10 lg:p-14" data-reveal>
          <div
            aria-hidden="true"
            data-reveal="spot"
            style={{ "--reveal-delay": "160ms" }}
            className="pointer-events-none absolute bottom-5 right-5 hidden rotate-3 select-none rounded-2xl bg-white p-2.5 shadow-lg ring-1 ring-black/5 md:block lg:bottom-7 lg:right-8"
          >
            <img
              src="/images/ornaments/spot-wholesale-stack.webp"
              alt=""
              loading="lazy"
              className="w-24 lg:w-28"
            />
          </div>
          <p className="inline-flex items-center rounded-full bg-white px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-asis-red-dark">Grosir sekolah</p>
          <h2 id="grosir-title" className="text-3xl font-medium leading-tight tracking-tight text-white [text-wrap:balance] md:text-4xl">
            Harga khusus untuk <span className="bg-[linear-gradient(transparent_86%,theme(colors.asis.yellow)_86%)]">pesanan sekolah.</span>
          </h2>
          <ul className="flex flex-col gap-4">
            {wholesalePoints.map((p) => (
              <li key={p} className="flex items-center gap-2 text-sm text-white">
                <Check size={16} aria-hidden className="shrink-0 text-white" />
                {p}
              </li>
            ))}
          </ul>
          <WaButton arrow tone="light" message="Halo, saya dari sekolah [nama sekolah], mau pesan seragam grosir. Daftar ukuran dan jumlah: ">
            Kirim daftar ukuran
          </WaButton>
        </div>
      </div>
    </section>
  );
}

function HowToOrder() {
  return (
    <section id="cara-pesan" aria-labelledby="cara-title" className={section}>
      <SectionIntro label="Cara pesan" id="cara-title" accent="Tanpa perlu datang dulu." lead="Kirim pesan, kami balas dengan stok dan total harga.">
        Pesan dalam tiga langkah.
      </SectionIntro>
      <div className="relative mx-auto max-w-5xl">
        <div aria-hidden className="pointer-events-none absolute left-[16.66%] right-[16.66%] top-5 hidden border-t border-dashed border-asis-blue-line md:block" />
        <ol className="grid grid-cols-1 gap-12 md:grid-cols-3 md:gap-14 lg:gap-16">
          {steps.map(([title, desc], i) => (
            <li key={title} data-reveal style={{ "--reveal-delay": `${i * 80}ms` }} className="group flex flex-col items-center text-center">
              <span
                aria-hidden
                className="tabular relative z-10 mb-5 grid size-10 place-items-center rounded-full bg-asis-blue-soft text-sm font-semibold text-asis-blue ring-8 ring-white transition-transform duration-300 motion-safe:group-hover:scale-110"
              >
                {i + 1}
              </span>
              <h3 className="mb-2.5 text-base font-medium tracking-tight text-zinc-800">
                <span className="sr-only">Langkah {i + 1}: </span>
                {title}
              </h3>
              <p className="max-w-[280px] text-sm leading-relaxed text-zinc-500 [text-wrap:pretty]">{desc}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-12 flex justify-center">
        <WaButton message="Halo, saya mau pesan seragam.">Mulai chat</WaButton>
      </div>
    </section>
  );
}

function AboutLocation() {
  return (
    <section id="lokasi" aria-labelledby="lokasi-title" className={section}>
      <SectionIntro
        label="Lokasi"
        id="lokasi-title"
        accent="semua jenjang."
        lead="Seragam SD sampai SMA/SMK, pramuka, dan atribut ada di sini. Cukup sekali datang, kami bantu pilih ukurannya."
      >
        Satu toko untuk
      </SectionIntro>
      <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-cols-[380px_1fr]">
        <div className="flex flex-col gap-6 rounded-2xl border border-zinc-100 bg-white p-6 sm:p-8" data-reveal>
          <dl className="flex flex-col gap-5">
            {[
              [MapPin, "Alamat", STORE.address],
              [Clock, "Jam buka", `${STORE.hours} · ${STORE.hoursNote}`],
            ].map(([Icon, k, v]) => (
              <div key={k} className="flex gap-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-asis-blue-soft text-asis-blue">
                  <Icon size={18} />
                </span>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-sm font-medium text-zinc-600">{k}</dt>
                  <dd className="text-sm text-zinc-800">{v}</dd>
                </div>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex flex-wrap gap-3">
            <OutlineLink href={MAPS_URL}>
              <Navigation size={16} aria-hidden />
              Petunjuk arah
            </OutlineLink>
            <WaButton message="Halo, saya mau tanya lokasi toko.">Chat WhatsApp</WaButton>
          </div>
        </div>
        <div className="relative min-h-64 sm:min-h-80 lg:min-h-[480px]" data-reveal>
          <img
            src="/images/ornaments/mascot-peeking.webp"
            alt=""
            aria-hidden="true"
            loading="lazy"
            data-reveal="peek"
            style={{ "--reveal-delay": "180ms" }}
            className="pointer-events-none absolute bottom-[calc(100%-4px)] right-8 z-20 hidden w-28 select-none md:block"
          />
          <div className="relative size-full overflow-hidden rounded-2xl border border-zinc-200 bg-asis-blue-soft">
            <iframe title="Peta lokasi toko Amal Mulia di ITC Kebon Kelapa, Bandung" src={MAPS_EMBED} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="absolute inset-0 size-full border-0" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" aria-labelledby="faq-title" className={section}>
      <SectionIntro label="FAQ" id="faq-title" accent="sering masuk">
        Pertanyaan yang
      </SectionIntro>
      <ul className="mx-auto flex max-w-2xl flex-col gap-3.5" data-reveal>
        {faqs.map(([q, a], i) => {
          const isOpen = open === i;
          return (
            <li key={q}>
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className={cx(
                    "flex w-full items-center justify-between gap-4 rounded-lg border p-4 text-left text-sm font-medium text-zinc-700 transition-colors",
                    isOpen ? "border-zinc-200" : "border-zinc-100 hover:border-zinc-200",
                  )}
                >
                  {q}
                  <ChevronDown size={18} aria-hidden className={cx("shrink-0 text-zinc-400 transition-transform duration-300", isOpen && "rotate-180")} />
                </button>
              </h3>
              <div id={`faq-${i}`} className="disclosure" data-open={isOpen} inert={!isOpen}>
                <div>
                  <p className="px-4 pb-1 pt-3 text-sm leading-relaxed text-zinc-500 [text-wrap:pretty]">{a}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Cta() {
  return (
    <section aria-labelledby="cta-title" className={cx(section, "overflow-x-clip")}>
      <div className="relative mx-auto w-full max-w-6xl border-y border-dashed border-zinc-200 px-4 sm:px-14">
        <img
          src="/images/ornaments/spot-tailor-tools.webp"
          alt=""
          aria-hidden="true"
          loading="lazy"
          data-reveal="spot"
          style={{ "--reveal-delay": "140ms" }}
          className="pointer-events-none absolute -top-12 right-8 z-20 hidden w-28 -rotate-6 select-none md:block lg:right-14 lg:w-32"
        />
        <img
          src="/images/ornaments/hero-stitch-ornament.webp"
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="pointer-events-none absolute -bottom-6 left-2 z-0 hidden w-32 rotate-12 select-none opacity-35 lg:block"
        />
        <div className="relative z-10 -my-8 flex w-full flex-col items-center justify-between gap-8 border-x border-dashed border-zinc-200 bg-slate-50/50 px-4 py-14 text-center sm:-my-10 sm:px-8 sm:py-20 md:flex-row md:px-12 md:text-left">
          <div data-reveal className="flex flex-col items-center md:items-start">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-zinc-100 bg-white px-3 py-1 text-xs font-medium text-zinc-500">
              <Clock size={14} aria-hidden className="text-asis-blue" />
              {STORE.hours}
            </p>
            <h2 id="cta-title" className="max-w-lg text-3xl font-medium leading-tight tracking-tight text-zinc-800 [text-wrap:balance] md:text-4xl">
              Siapkan seragam sebelum <span className="text-asis-blue">antrean tahun ajaran baru.</span>
            </h2>
          </div>
          <div data-reveal className="flex shrink-0 flex-col items-center gap-3 md:items-end">
            <WaButton arrow message="Halo, saya mau pesan seragam untuk tahun ajaran baru.">
              Pesan lewat WhatsApp
            </WaButton>
            <span className="text-sm text-zinc-600">Dibalas di jam buka toko</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer({ onPick }) {
  const linkCls = "inline-flex min-h-11 items-center text-sm text-zinc-600 transition-colors hover:text-zinc-900 sm:min-h-0";
  const headCls = "mb-4 text-xs font-medium uppercase text-zinc-800";
  return (
    <footer id="kontak" className="mt-16 w-full bg-slate-50/50 px-4 pb-4 pt-12 sm:px-6 md:pb-24 lg:mt-28 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col justify-between gap-12 lg:flex-row lg:gap-16">
          <div className="flex max-w-sm flex-col items-start">
            <Link to="/" aria-label="Asis Amal Mulia Family, beranda" className="mb-4">
              <Logo />
            </Link>
            <p className="text-xs leading-relaxed text-zinc-500">
              Seragam SD sampai SMA/SMK, pramuka, dan atribut sekolah. Eceran maupun grosir, di ITC Kebon Kelapa, Bandung.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 [overflow-wrap:anywhere] sm:grid-cols-4 sm:gap-6 lg:gap-8">
            <nav aria-labelledby="f-katalog">
              <p id="f-katalog" className={headCls}>
                Katalog
              </p>
              <ul className="space-y-3">
                {levels.map((l) => (
                  <li key={l.id}>
                    <a href="#katalog" onClick={() => onPick(l.id)} className={linkCls}>
                      {l.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-labelledby="f-bantuan">
              <p id="f-bantuan" className={headCls}>
                Bantuan
              </p>
              <ul className="space-y-3">
                {[
                  ["Panduan ukuran", "#panduan-ukuran"],
                  ["Cara pesan", "#cara-pesan"],
                  ["Tukar ukuran", "#faq"],
                  ["FAQ", "#faq"],
                ].map(([t, h]) => (
                  <li key={t}>
                    <a href={h} className={linkCls}>
                      {t}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <address className="not-italic">
              <p className={headCls}>Toko</p>
              <ul className="space-y-3">
                <li className="text-xs leading-relaxed text-zinc-500">{STORE.address}</li>
                <li className="text-xs text-zinc-500">{STORE.hours}</li>
                <li>
                  <a href={waLink()} {...external(waLink())} className={cx(linkCls, "tabular")}>
                    WhatsApp {WHATSAPP_DISPLAY}
                  </a>
                </li>
              </ul>
            </address>
            <div>
              <p className={headCls}>Ikuti kami</p>
              <ul className="space-y-3">
                {[
                  [Camera, `@${INSTAGRAM_HANDLE}`, INSTAGRAM_URL],
                  [MessageCircle, "WhatsApp", waLink()],
                ].map(([Icon, t, h]) => (
                  <li key={t}>
                    <a href={h} {...external(h)} className={cx(linkCls, "inline-flex items-center gap-2")}>
                      <Icon size={14} aria-hidden className="text-asis-blue" />
                      {t}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="mt-12 flex flex-col items-center justify-between gap-2 border-t border-zinc-100 pt-4 text-xs text-zinc-500 sm:flex-row">
          <p>© 2026 Amal Mulia Family. Semua hak dilindungi.</p>
          <Link to="/login" className="transition-colors hover:text-zinc-800">
            Masuk staf
          </Link>
        </div>
      </div>
    </footer>
  );
}

export default function Landing() {
  const [level, setLevel] = useState("smp");

  useEffect(() => {
    document.title = "Amal Mulia · Seragam sekolah lengkap";
  }, []);

  // Reveal each [data-reveal] block once as it scrolls into view. The hidden
  // state only exists under prefers-reduced-motion: no-preference (index.css).
  useEffect(() => {
    const els = document.querySelectorAll("[data-reveal]");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-revealed", "");
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="landing bg-white pb-[calc(5rem+env(safe-area-inset-bottom))] font-sans text-zinc-800 antialiased md:pb-0">
      <a href="#konten" className="sr-only z-[60] rounded-full bg-asis-blue px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3">
        Lewati ke konten
      </a>
      <Header />

      <main id="konten">
        <Hero />
        <Catalog level={level} setLevel={setLevel} />
        <SizeGuide />
        <Wholesale />
        <HowToOrder />
        <AboutLocation />
        <Faq />
        <Cta />
      </main>

      <Footer onPick={setLevel} />

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-end gap-2 md:inset-x-auto md:bottom-6 md:right-6">
        <PublicChatbot />
        <a
          href={stockInquiryUrl}
          target="_blank"
          rel="noreferrer"
          className="group pointer-events-auto flex w-full items-center justify-between gap-2 border-t border-zinc-200 bg-white py-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-zinc-900 focus-visible:outline-offset-[-3px] md:hidden"
        >
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold">Tanya stok &amp; ukuran</span>
            <span className="text-xs text-zinc-600">Dibalas saat toko buka</span>
          </span>
          <span className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-emerald-800 px-3 text-sm font-semibold text-white group-hover:bg-emerald-900">
            <MessageCircle size={16} aria-hidden />
            WhatsApp
          </span>
        </a>
      </div>
    </div>
  );
}
