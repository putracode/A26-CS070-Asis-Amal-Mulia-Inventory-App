import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  Clock,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Plus,
} from "lucide-react";
import { cx } from "../lib/ui-helpers";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL, MAPS_EMBED, MAPS_URL, STORE, WHATSAPP_DISPLAY, waLink } from "../config/store";
import {
  faqs,
  heroPhoto,
  levels,
  sizeGuides,
  steps,
  unsplash,
  wholesaleNote,
  wholesalePhoto,
  wholesalePoints,
} from "../data/landing";

const external = (href) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

const navLinks = [
  ["Katalog", "#katalog"],
  ["Panduan ukuran", "#panduan-ukuran"],
  ["Grosir sekolah", "#grosir"],
  ["Lokasi", "#lokasi"],
  ["FAQ", "#faq"],
];

const pad = "px-5 sm:px-10 lg:px-20";

// Every WhatsApp action: wa.me link with a message that fits where it was clicked.
function WaButton({ message, children, tone = "dark", pill, className }) {
  const href = waLink(message);
  return (
    <a
      href={href}
      {...external(href)}
      className={cx(
        "lp-btn",
        pill && "rounded-full px-6",
        tone === "dark" && "bg-[color:var(--lp-action)] text-white hover:bg-black",
        tone === "green" && "bg-[color:var(--lp-wholesale)] text-white hover:bg-[color:var(--lp-action)]",
        tone === "light" && "bg-[color:var(--lp-dark-text)] text-[color:var(--lp-dark)] hover:bg-white",
        className,
      )}
    >
      <MessageCircle size={18} aria-hidden />
      {children}
    </a>
  );
}

// Roving-tabindex tablist: arrows, Home and End move between tabs.
function Tabs({ items, value, onChange, label, idPrefix, variant }) {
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
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex flex-wrap gap-2">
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
            style={variant === "level" && on ? { backgroundColor: t.color, borderColor: t.color } : undefined}
            className={cx(
              "rounded-full px-3.5 py-[7px] t-label transition-colors duration-150",
              variant === "level"
                ? on
                  ? "border text-white"
                  : "border border-[color:var(--lp-border)] bg-[color:var(--lp-surface)] text-[color:var(--lp-ink-secondary)] hover:text-[color:var(--lp-ink)]"
                : on
                  ? "bg-[color:var(--lp-action)] text-white"
                  : "bg-[color:var(--lp-chip)] text-[color:var(--lp-ink-secondary)] hover:text-[color:var(--lp-ink)]",
            )}
          >
            {t.tab}
          </button>
        );
      })}
    </div>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="grid lg:grid-cols-[minmax(0,520px)_1fr] lg:items-center lg:gap-20 lg:pl-20">
      <div className="flex flex-col gap-8 px-5 py-14 sm:px-10 lg:px-0 lg:py-16">
        <h1 id="hero-title" className="enter max-w-[520px] t-display text-[color:var(--lp-ink)]">
          Seragam sekolah lengkap, dari SD sampai SMA.
        </h1>
        <p className="enter enter-2 max-w-[480px] t-body-lg text-[color:var(--lp-ink-secondary)] [text-wrap:pretty]">
          Eceran dan grosir, termasuk pramuka dan atribut. Datang ke toko di ITC Kebon Kelapa atau pesan lewat WhatsApp.
        </p>
        <div className="enter enter-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <WaButton message="Halo, saya mau tanya stok seragam sekolah." className="w-full sm:w-fit">Pesan lewat WhatsApp</WaButton>
          <a href={MAPS_URL} {...external(MAPS_URL)} className="lp-btn w-full border border-[color:var(--lp-ink)] text-[color:var(--lp-ink)] hover:bg-[color:var(--lp-surface)] sm:w-fit">
            Lihat lokasi toko
            <ArrowUpRight size={16} aria-hidden />
          </a>
        </div>
      </div>
      <div className="relative aspect-[4/3] sm:aspect-[16/9] lg:aspect-auto lg:h-[520px]">
        <img
          src={unsplash(heroPhoto.id, 1200, 1280)}
          srcSet={[640, 960, 1200].map((w) => `${unsplash(heroPhoto.id, w, Math.round((w * 16) / 15))} ${w}w`).join(", ")}
          sizes="(min-width: 1024px) 60vw, 100vw"
          alt={heroPhoto.alt}
          className="absolute inset-0 size-full object-cover"
          fetchPriority="high"
        />
        <div className="absolute bottom-6 left-5 flex flex-col items-start gap-2 sm:left-8 lg:bottom-8">
          <p className="bg-white px-2.5 py-1.5 text-base font-bold leading-snug text-[color:var(--lp-ink)]">Siap untuk tahun ajaran baru</p>
          <p className="bg-white px-2.5 py-1 t-small text-[color:var(--lp-ink-secondary)]">SD · SMP · SMA/SMK · Pramuka</p>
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
  const ink = (x) => (x.id === "sma" ? "var(--level-sma-ink)" : x.color);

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
    <section id="katalog" aria-labelledby="katalog-title" className={cx("flex flex-col gap-8 py-20 lg:gap-10 lg:py-[120px]", pad)}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <h2 id="katalog-title" className="t-h2 text-[color:var(--lp-ink)]">
          Isi paket dan harga
        </h2>
        <p className="t-body-lg text-[color:var(--lp-ink-secondary)] lg:max-w-[440px]">Pilih jenjang untuk melihat isi paket dan harganya.</p>
      </div>

      <div
        role="tablist"
        aria-label="Jenjang seragam"
        onKeyDown={onKeyDown}
        className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 sm:scroll-px-10 pb-1 pt-1 [scrollbar-width:none] sm:-mx-10 sm:px-10 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-4 lg:overflow-visible lg:px-0"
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
              className="group flex w-[40vw] max-w-[220px] shrink-0 snap-start flex-col gap-3 rounded-[16px] text-left sm:w-[200px] lg:w-auto lg:max-w-none"
            >
              <span
                className={cx(
                  "relative block aspect-[4/5] overflow-hidden rounded-[16px] outline outline-[3px] outline-offset-2 transition-[outline-color] duration-150",
                  on ? "" : "outline-transparent",
                )}
                style={{ backgroundColor: x.tint, outlineColor: on ? x.color : undefined }}
              >
                <img
                  src={unsplash(x.photo.id, 440, 550)}
                  alt=""
                  loading="lazy"
                  className={cx(
                    "size-full object-cover transition-[scale] duration-300 ease-out motion-safe:group-hover:scale-[1.03]",
                                      )}
                />
              </span>
              <span className="flex items-center gap-2 px-1">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: x.color }} />
                <span className={cx("text-base leading-tight", on ? "font-bold text-[color:var(--lp-ink)]" : "font-medium text-[color:var(--lp-ink-secondary)] group-hover:text-[color:var(--lp-ink)]")}>
                  {x.title}
                </span>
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
        className="appear grid overflow-hidden rounded-[20px] border border-[color:var(--lp-border)] bg-[color:var(--lp-surface)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
      >
        <div className="flex flex-col gap-6 p-6 sm:p-10" style={{ backgroundColor: l.tint }}>
          <h3 className="t-h3" style={{ color: ink(l) }}>
            {l.title}
          </h3>
          <p className="flex flex-col gap-1">
            <span className="t-small text-[color:var(--lp-ink-secondary)]">Mulai</span>
            <span className="tabular text-[2.5rem] font-extrabold leading-none tracking-[-0.02em] text-[color:var(--lp-ink)] sm:text-[3rem]">
              {amount}
              {unit && <span className="ml-2 text-lg font-medium tracking-normal text-[color:var(--lp-ink-secondary)]">/ {unit}</span>}
            </span>
          </p>
          <p className="flex items-center gap-2 t-body text-[color:var(--lp-ink-secondary)]">
            <Check size={16} aria-hidden className="shrink-0 text-[color:var(--lp-wholesale)]" />
            {l.wholesale ?? wholesaleNote}
          </p>
          <WaButton pill message={`Halo, saya mau tanya ${l.title}. Ukuran: `} className="mt-auto w-full sm:w-fit">
            Pesan {l.title.charAt(0).toLowerCase() + l.title.slice(1)}
          </WaButton>
        </div>
        <div className="flex flex-col gap-2 p-6 sm:p-10">
          <p className="t-label text-[color:var(--lp-ink)]">{l.packageLabel ?? "Isi paket"}</p>
          <dl className="flex flex-col">
            {l.package.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 border-b border-[color:var(--lp-border-soft)] py-4 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <dt className="t-body text-[color:var(--lp-ink-secondary)]">{k}</dt>
                <dd className="t-body font-semibold text-[color:var(--lp-ink)] sm:text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

function SizeGuide() {
  const [id, setId] = useState("sd");
  const g = sizeGuides.find((x) => x.id === id);
  return (
    <section id="panduan-ukuran" aria-labelledby="ukuran-title" className={cx("grid gap-12 py-20 lg:grid-cols-[360px_1fr] lg:gap-24 lg:py-[120px]", pad)}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <h2 id="ukuran-title" className="t-h2 text-[color:var(--lp-ink)] [text-wrap:balance]">
            Cari ukuran dari tinggi badan anak.
          </h2>
          <p className="t-body-lg text-[color:var(--lp-ink-secondary)] [text-wrap:pretty]">
            Seragam pramuka memakai nomor yang sama. Belum yakin? Kirim tinggi badan dan ukuran seragam lama lewat WhatsApp, kami bantu pilihkan.
          </p>
        </div>
        <WaButton message={`Halo, saya mau tanya ukuran ${g.title.toLowerCase()}. Tinggi badan anak:  cm`}>Tanya ukuran</WaButton>
      </div>
      <div className="flex min-w-0 flex-col gap-4" data-reveal>
        <Tabs items={sizeGuides} value={id} onChange={setId} label="Tabel ukuran" idPrefix="ukuran" variant="level" />
        <div id="ukuran-panel" role="tabpanel" aria-labelledby={`ukuran-tab-${g.id}`} className="overflow-x-auto rounded-xl border border-[color:var(--lp-border)] bg-[color:var(--lp-surface)]">
          <table className="w-full text-left">
            <caption className="sr-only">{g.caption}</caption>
            <thead className="bg-[color:var(--lp-muted)]">
              <tr>
                {g.columns.map((c) => (
                  <th key={c} scope="col" className="px-3 py-3 t-label text-[color:var(--lp-ink-secondary)] sm:px-5">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular">
              {g.rows.map((row, i) => (
                <tr key={row[0]} className={cx("border-t border-[color:var(--lp-border-soft)]", i % 2 === 1 && "bg-[color:var(--lp-row-alt)]")}>
                  {row.map((cell, j) =>
                    j === 0 ? (
                      <th key={j} scope="row" className="whitespace-nowrap px-3 py-3.5 t-body font-semibold text-[color:var(--lp-ink)] sm:px-5">
                        {cell}
                      </th>
                    ) : (
                      <td key={j} className="whitespace-nowrap px-3 py-3.5 t-body text-[color:var(--lp-ink)] sm:px-5">
                        {cell}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {g.columns.length > 3 && (
          <p className="inline-flex items-center gap-1.5 t-small text-[color:var(--lp-ink-muted)] sm:hidden">
            Geser tabel ke samping untuk melihat semua kolom
            <ArrowRight size={14} aria-hidden />
          </p>
        )}
      </div>
    </section>
  );
}

function Wholesale() {
  return (
    <section id="grosir" aria-labelledby="grosir-title" className={cx("flex flex-col gap-6 bg-[color:var(--lp-wholesale)] py-14 lg:flex-row lg:py-20", pad)}>
      <img
        src={unsplash(wholesalePhoto.id, 1200, 760)}
        alt={wholesalePhoto.alt}
        loading="lazy"
        className="aspect-[600/377] w-full rounded-[14px] object-cover lg:w-[600px] lg:shrink-0"
        data-reveal
      />
      <div className="flex flex-1 flex-col gap-5 rounded-[14px] bg-[color:var(--lp-surface)] p-6 sm:p-8" data-reveal>
        <h2 id="grosir-title" className="t-h2 text-[color:var(--lp-ink)] [text-wrap:balance]">
          Harga khusus untuk pesanan sekolah.
        </h2>
        <ul className="flex flex-col gap-2">
          {wholesalePoints.map((p) => (
            <li key={p} className="flex items-center gap-2 t-body text-[color:var(--lp-ink-secondary)]">
              <Check size={16} aria-hidden className="shrink-0 text-[color:var(--lp-wholesale)]" />
              {p}
            </li>
          ))}
        </ul>
        <WaButton tone="green" message="Halo, saya dari sekolah [nama sekolah], mau pesan seragam grosir. Daftar ukuran dan jumlah: ">
          Kirim daftar ukuran
        </WaButton>
      </div>
    </section>
  );
}

function HowToOrder() {
  return (
    <section id="cara-pesan" aria-labelledby="cara-title" className={cx("grid gap-12 pb-10 pt-20 lg:grid-cols-[600px_1fr] lg:pb-16 lg:pt-32", pad)}>
      <div className="flex flex-col gap-5 lg:pr-20">
        <h2 id="cara-title" className="t-h2 text-[color:var(--lp-ink)]">
          Pesan dalam tiga langkah.
          <span className="block text-[color:var(--lp-ink-muted)]">Tanpa perlu datang dulu.</span>
        </h2>
        <p className="t-body-lg text-[color:var(--lp-ink-secondary)]">Kirim pesan, kami balas dengan stok dan total harga.</p>
        <WaButton message="Halo, saya mau pesan seragam.">Mulai chat</WaButton>
      </div>
      <ol className="flex max-w-[520px] flex-col">
        {steps.map(([title, desc], i) => {
          const last = i === steps.length - 1;
          return (
            <li key={title} className="grid grid-cols-[14px_1fr] gap-7" data-reveal style={{ "--reveal-delay": `${i * 80}ms` }}>
              <div aria-hidden className="flex flex-col items-center">
                <span className={cx("h-7 w-0.5", i === 0 ? "bg-transparent" : "bg-[color:var(--lp-step)]")} />
                <span className={cx("size-3.5 shrink-0 rounded-full border-2 border-[color:var(--lp-step)]", last ? "bg-[color:var(--lp-surface)]" : "bg-[color:var(--lp-step)]")} />
                {!last && <span className={cx("w-0.5 flex-1", i === 0 ? "bg-[color:var(--lp-step)]" : "bg-[color:var(--lp-border)]")} />}
              </div>
              <div className={cx("pb-10", last && "pb-0")}>
                <div className="flex flex-col gap-1.5 rounded-[14px] border border-[color:var(--lp-border)] bg-[color:var(--lp-surface)] px-6 py-[22px]">
                  <p className="tabular t-label text-[color:var(--lp-step)]">Langkah {i + 1}</p>
                  <h3 className="t-h3 text-[color:var(--lp-ink)]">{title}</h3>
                  <p className="t-body text-[color:var(--lp-ink-secondary)] [text-wrap:pretty]">{desc}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function AboutLocation() {
  return (
    <section id="lokasi" aria-labelledby="lokasi-title" className={cx("grid gap-12 py-10 lg:grid-cols-[440px_1fr] lg:gap-20 lg:py-16", pad)}>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <h2 id="lokasi-title" className="t-h2 text-[color:var(--lp-ink)] [text-wrap:balance]">
            Satu toko untuk semua jenjang.
          </h2>
          <p className="t-body-lg text-[color:var(--lp-ink-secondary)] [text-wrap:pretty]">
            Seragam SD sampai SMA/SMK, pramuka, dan atribut ada di sini. Cukup sekali datang, kami bantu pilih ukurannya.
          </p>
        </div>

        <dl className="flex flex-col gap-5">
          {[
            [MapPin, "Alamat", STORE.address],
            [Clock, "Jam buka", `${STORE.hours} · ${STORE.hoursNote}`],
          ].map(([Icon, k, v]) => (
            <div key={k} className="flex gap-3">
              <Icon size={20} aria-hidden className="mt-0.5 shrink-0 text-[color:var(--lp-ink-secondary)]" />
              <div className="flex flex-col gap-0.5">
                <dt className="t-small text-[color:var(--lp-ink-muted)]">{k}</dt>
                <dd className="t-body text-[color:var(--lp-ink)]">{v}</dd>
              </div>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-3">
          <a href={MAPS_URL} {...external(MAPS_URL)} className="lp-btn border border-[color:var(--lp-ink)] text-[color:var(--lp-ink)] hover:bg-[color:var(--lp-surface)]">
            <Navigation size={18} aria-hidden />
            Petunjuk arah
          </a>
          <WaButton message="Halo, saya mau tanya lokasi toko.">Chat WhatsApp</WaButton>
        </div>
      </div>
      <div className="relative min-h-[360px] overflow-hidden rounded-2xl border border-[color:var(--lp-border)] bg-[color:var(--lp-map-bg)] lg:min-h-[589px]" data-reveal>
        <iframe title="Peta lokasi toko Amal Mulia di ITC Kebon Kelapa, Bandung" src={MAPS_EMBED} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="absolute inset-0 size-full border-0" />
      </div>
    </section>
  );
}

function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" aria-labelledby="faq-title" className={cx("grid gap-10 pb-20 pt-10 lg:grid-cols-[360px_1fr] lg:gap-24 lg:pb-32 lg:pt-16", pad)}>
      <div className="flex flex-col gap-3">
        <h2 id="faq-title" className="t-h2 text-[color:var(--lp-ink)] [text-wrap:balance]">
          Pertanyaan yang sering masuk
        </h2>
      </div>
      <ul className="border-t border-[color:var(--lp-border)]" data-reveal>
        {faqs.map(([q, a], i) => {
          const isOpen = open === i;
          return (
            <li key={q} className="border-b border-[color:var(--lp-border)]">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center justify-between gap-4 py-[26px] text-left t-h3 text-[color:var(--lp-ink)]"
                >
                  {q}
                  {isOpen ? <Minus size={20} aria-hidden className="shrink-0 text-[color:var(--lp-ink-secondary)]" /> : <Plus size={20} aria-hidden className="shrink-0 text-[color:var(--lp-ink-secondary)]" />}
                </button>
              </h3>
              <div id={`faq-${i}`} className={cx("disclosure", isOpen && "-mt-4")} data-open={isOpen} inert={!isOpen}>
                <div>
                  <p className="pb-[26px] t-body text-[color:var(--lp-ink-secondary)] [text-wrap:pretty]">{a}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Footer({ onPick }) {
  const linkCls = "-my-[5px] py-[5px] t-small text-[color:var(--lp-dark-link)] hover:text-white";
  return (
    <footer id="kontak" className="on-dark bg-[color:var(--lp-dark)]">
      <div className="grid grid-cols-2 gap-10 px-5 pb-14 pt-16 sm:px-10 md:grid-cols-4 lg:gap-12 lg:px-[120px]">
        <nav aria-labelledby="f-katalog" className="flex flex-col gap-2.5">
          <p id="f-katalog" className="t-label text-white">Katalog</p>
          {levels.map((l) => (
            <a key={l.id} href="#katalog" onClick={() => onPick(l.id)} className={linkCls}>
              {l.title}
            </a>
          ))}
        </nav>
        <nav aria-labelledby="f-bantuan" className="flex flex-col gap-2.5">
          <p id="f-bantuan" className="t-label text-white">Bantuan</p>
          {[
            ["Panduan ukuran", "#panduan-ukuran"],
            ["Cara pesan", "#cara-pesan"],
            ["Tukar ukuran", "#faq"],
            ["FAQ", "#faq"],
          ].map(([t, h]) => (
            <a key={t} href={h} className={linkCls}>
              {t}
            </a>
          ))}
        </nav>
        <address className="flex flex-col gap-2.5 not-italic">
          <p className="t-label text-white">Toko</p>
          <p className={linkCls}>{STORE.address}</p>
          <p className={linkCls}>{STORE.hours}</p>
          <a href={waLink()} {...external(waLink())} className={cx(linkCls, "tabular")}>
            WhatsApp {WHATSAPP_DISPLAY}
          </a>
        </address>
        <div className="flex flex-col gap-3">
          <p className="t-label text-white">Ikuti kami</p>
          {[
            [Camera, `@${INSTAGRAM_HANDLE}`, INSTAGRAM_URL],
            [MessageCircle, "WhatsApp", waLink()],
          ].map(([Icon, t, h]) => (
            <a key={t} href={h} {...external(h)} className={cx(linkCls, "inline-flex items-center gap-2")}>
              <Icon size={16} aria-hidden className="text-white" />
              {t}
            </a>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-[color:var(--lp-dark-border)] px-5 py-[18px] t-small">
        <span className="t-h3 text-white">Amal Mulia</span>
        <span aria-hidden className="text-[color:var(--lp-dark-sep)]">|</span>
        <Link to="/login" className="text-[color:var(--lp-dark-link)] hover:text-white">
          Masuk staf
        </Link>
        <span aria-hidden className="text-[color:var(--lp-dark-sep)]">|</span>
        <span className="text-[color:var(--lp-dark-faint)]">© 2026 Amal Mulia Family</span>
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
    <div className="landing pb-20 md:pb-0">
      <a href="#konten" className="sr-only z-50 rounded-md bg-[color:var(--lp-action)] px-3 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3">
        Lewati ke konten
      </a>
      <header className={cx("flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-5 lg:py-6", pad)}>
        <Link to="/" className="text-[1.25rem] font-extrabold leading-tight text-[color:var(--lp-ink)]">
          Amal Mulia
        </Link>
        <nav aria-label="Menu" className="order-last -mx-5 w-[calc(100%+2.5rem)] overflow-x-auto px-5 [scrollbar-width:none] lg:order-none lg:mx-0 lg:w-auto lg:px-0">
          <ul className="flex gap-6 lg:gap-7">
            {navLinks.map(([label, href]) => (
              <li key={href}>
                <a href={href} className="link-hover -my-3 inline-block whitespace-nowrap py-3 text-base font-medium text-[color:var(--lp-ink-secondary)] hover:text-[color:var(--lp-ink)]">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <WaButton message="Halo, saya mau tanya seragam sekolah." className="hidden px-4 py-2.5 md:inline-flex">
          Chat WhatsApp
        </WaButton>
      </header>

      <main id="konten">
        <Hero />
        <Catalog level={level} setLevel={setLevel} />
        <SizeGuide />
        <Wholesale />
        <HowToOrder />
        <AboutLocation />
        <Faq />
        <section aria-labelledby="cta-title" className={cx("on-dark flex flex-col items-center gap-6 bg-[color:var(--lp-dark)] py-16 text-center lg:py-24", pad)}>
          <h2 id="cta-title" className="max-w-[760px] t-h2 text-[color:var(--lp-dark-text)] [text-wrap:balance]">
            Siapkan seragam sebelum antrean tahun ajaran baru.
          </h2>
          <WaButton tone="light" message="Halo, saya mau pesan seragam untuk tahun ajaran baru.">
            Pesan lewat WhatsApp
          </WaButton>
        </section>
      </main>

      <Footer onPick={setLevel} />

      {/* Mobile: WhatsApp stays one tap away. */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-[color:var(--lp-border)] bg-[color:var(--lp-surface)] px-5 py-3 md:hidden">
        <p className="flex flex-1 flex-col leading-tight">
          <span className="text-base font-semibold text-[color:var(--lp-ink)]">Tanya stok dan ukuran</span>
          <span className="t-small text-[color:var(--lp-ink-muted)]">Dibalas di jam buka toko</span>
        </p>
        <WaButton message="Halo, saya mau tanya stok dan ukuran seragam." className="px-4 py-3">
          WhatsApp
        </WaButton>
      </div>
    </div>
  );
}
