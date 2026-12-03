import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowRight, ArrowUpRight, Users } from "lucide-react";
import { cx } from "../lib/ui-helpers";

const env = import.meta.env;
const waLink = env.VITE_WHATSAPP_NUMBER ? `https://wa.me/${env.VITE_WHATSAPP_NUMBER}` : "#kontak";
const shopeeLink = env.VITE_SHOPEE_URL || "#kontak";
const instagramLink = env.VITE_INSTAGRAM_URL || "#kontak";
const external = (href) => (href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {});

const navLinks = [
  ["Katalog", "#katalog"],
  ["Cara pesan", "#cara-pesan"],
  ["Grosir sekolah", "#grosir"],
  ["FAQ", "#faq"],
];

const tickers = ["Seragam SD", "Seragam SMP", "Seragam SMA/SMK", "Pramuka", "Atribut & aksesoris", "Grosir sekolah"];

const photos = [
  ["/images/seragam-sd.png", "Kemeja putih dan rok merah seragam SD terlipat di rak toko"],
  ["/images/seragam-smp.png", "Deretan kemeja putih dan celana biru seragam SMP tergantung"],
  ["/images/seragam-sma.png", "Kemeja putih seragam SMA dengan badge sekolah di gantungan"],
  ["/images/pramuka.png", "Seragam pramuka cokelat lengkap dengan hasduk merah putih"],
  ["/images/atribut.png", "Atribut sekolah: dasi, topi merah, ikat pinggang dan badge"],
];

const catalog = [
  {
    id: "sd",
    title: "Seragam SD",
    photo: "/images/katalog-sd.png",
    alt: "Rak toko penuh kemeja putih dan rok merah seragam SD",
    desc: "Kemeja putih lengan pendek dan panjang, celana dan rok merah, plus topi, dasi, dan sabuk. Tersedia eceran maupun paket untuk sekolah.",
    sizes: "6 · 7 · 8 · 9 · 10 · 11 · 12 · 13",
    price: "mulai Rp 75.000 / potong",
  },
  {
    id: "smp",
    title: "Seragam SMP",
    photo: "/images/seragam-smp.png",
    alt: "Deretan kemeja putih dan celana biru seragam SMP",
    desc: "Kemeja putih, celana dan rok biru, plus dasi dan topi. Tersedia eceran maupun paket untuk sekolah.",
    sizes: "S · M · L · XL",
    price: "mulai Rp 95.000 / potong",
  },
  {
    id: "sma",
    title: "Seragam SMA/SMK",
    photo: "/images/seragam-sma.png",
    alt: "Kemeja putih seragam SMA dengan badge sekolah",
    desc: "Kemeja putih, celana dan rok abu-abu, plus dasi dan atribut. Tersedia eceran maupun paket untuk sekolah.",
    sizes: "S · M · L · XL",
    price: "mulai Rp 105.000 / potong",
  },
  {
    id: "pramuka",
    title: "Pramuka",
    photo: "/images/pramuka.png",
    alt: "Seragam pramuka cokelat dengan hasduk merah putih",
    desc: "Set pramuka siaga dan penggalang, lengkap dengan hasduk, ring, dan topi.",
    sizes: "10 · 12 · S · M",
    price: "mulai Rp 165.000 / set",
  },
  {
    id: "atribut",
    title: "Atribut & aksesoris",
    photo: "/images/atribut.png",
    alt: "Dasi, topi, ikat pinggang dan badge sekolah",
    desc: "Dasi, topi, sabuk, badge, dan kaus kaki untuk semua jenjang.",
    sizes: "All size",
    price: "mulai Rp 12.000 / potong",
  },
  {
    id: "grosir",
    title: "Pesanan grosir sekolah",
    photo: "/images/seragam-sd.png",
    alt: "Tumpukan seragam terlipat siap dikirim ke sekolah",
    desc: "Kirim daftar jumlah per ukuran, kami siapkan semuanya untuk satu sekolah sebelum tahun ajaran baru.",
    sizes: "Semua jenjang dan ukuran",
    price: "harga khusus ≥ 20 stel",
  },
];

const steps = [
  ["01.", "Kirim jenjang & ukuran", "Lewat WhatsApp atau datang ke toko. Sebutkan jenjang, jenis seragam, ukuran, dan jumlahnya."],
  ["02.", "Kami konfirmasi ukuran & harga", "Kami kabari ukuran yang tersedia dan total harganya. Kalau ada yang sedang kosong, kami beri tahu kapan barangnya datang."],
  ["03.", "Ambil atau kirim", "Ambil di toko, kirim via kurir, atau checkout di Shopee. Pesanan sekolah bisa dijadwalkan sebelum tahun ajaran baru."],
];

// Q2 is the design's answer; the rest point to WhatsApp until the owner confirms the policy text.
const faqs = [
  ["Bagaimana cara tahu ukuran yang pas untuk anak?", "Datang ke toko untuk mencoba langsung, atau kirim tinggi badan dan ukuran seragam lama anak lewat WhatsApp. Kami bantu pilihkan ukurannya."],
  ["Apakah bisa pesan grosir untuk satu sekolah?", "Bisa. Kirim daftar jumlah per ukuran lewat WhatsApp, kami siapkan semuanya dan berikan harga grosir untuk pembelian 20 stel ke atas."],
  ["Berapa lama pesanan grosir bisa siap?", "Tergantung jumlah dan ukuran yang dipesan. Kirim daftar pesanan lewat WhatsApp, kami kabari perkiraan tanggal siapnya."],
  ["Apakah barang di Shopee sama dengan di toko?", "Ya, kami menjual produk yang sama. Bila ukuran yang dicari tidak muncul di Shopee, tanyakan stoknya lewat WhatsApp."],
  ["Bisa tukar ukuran kalau tidak pas?", "Tanyakan syarat penukaran lewat WhatsApp sebelum membeli, dan simpan nota pembeliannya."],
  ["Apakah melayani bordir nama atau logo sekolah?", "Kirim contoh logo atau nama yang ingin dibordir lewat WhatsApp, kami kabari harga dan waktunya."],
];

function SectionLabel({ children, dark, as: Tag = "p", id }) {
  return (
    <Tag
      id={id}
      className={cx("mk-label flex items-center gap-2.5 border-b pb-4 font-medium", dark ? "border-mk-dark-border text-mk-dark-text" : "border-mk-border text-mk-ink")}
    >
      <span aria-hidden className={cx("size-[7px] rounded-full", dark ? "bg-mk-bg" : "bg-mk-dark")} />
      {children}
    </Tag>
  );
}

function ArrowButton({ href, children, size = "sm", tone = "dark", className }) {
  const big = size === "lg";
  const xl = size === "xl";
  return (
    <a
      href={href}
      {...external(href)}
      className={cx(
        "btn inline-flex w-fit items-center rounded-xs font-medium",
        tone === "dark" ? "bg-mk-dark text-mk-dark-text" : "bg-mk-bg text-mk-ink",
        xl ? "gap-[22px] py-3 pl-[26px] pr-3 text-mk-lead" : big ? "gap-[18px] py-2.5 pl-[22px] pr-2.5 text-mk-body" : "gap-3.5 py-[7px] pl-4 pr-[7px] text-mk-small",
        className,
      )}
    >
      {children}
      <span
        aria-hidden
        className={cx(
          "grid place-items-center rounded-xs",
          tone === "dark" ? "bg-mk-bg text-mk-ink" : "bg-mk-dark text-mk-dark-text",
          xl ? "size-12" : big ? "size-10" : "size-[30px]",
        )}
      >
        <ArrowRight size={xl ? 24 : big ? 20 : 16} />
      </span>
    </a>
  );
}

function Catalog() {
  const [open, setOpen] = useState("sd");
  useEffect(() => {
    const syncHash = () => {
      const id = window.location.hash.replace("#", "");
      if (catalog.some((c) => c.id === id)) setOpen(id);
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  return (
    <section id="katalog" aria-labelledby="katalog-title" className="px-6 py-24 sm:px-18 lg:py-35">
      <SectionLabel as="h2" id="katalog-title">
        Katalog
      </SectionLabel>
      <ul data-reveal>
        {catalog.map((c) => {
          const isOpen = open === c.id;
          return (
            <li key={c.id} id={c.id} className="border-b border-mk-border">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`panel-${c.id}`}
                  onClick={() => setOpen(isOpen ? null : c.id)}
                  className={cx("flex w-full items-center gap-4 text-left", isOpen ? "pb-7 pt-10" : "py-8")}
                >
                  <span
                    className={cx(
                      "flex-1",
                      isOpen
                        ? "text-[clamp(1.75rem,4vw,2.5rem)] font-semibold leading-[1.2] tracking-[-0.03em] text-mk-ink"
                        : "text-[clamp(1.5rem,3vw,2rem)] font-medium leading-[1.2] tracking-[-0.025em] text-mk-ink-soft",
                    )}
                  >
                    {c.title}
                  </span>
                  <ArrowDown
                    size={28}
                    aria-hidden
                    className={cx("shrink-0 transition-transform duration-300 ease-in-out", isOpen ? "rotate-180 text-mk-ink" : "text-mk-ink-soft")}
                  />
                </button>
              </h3>
              <div id={`panel-${c.id}`} className="disclosure" data-open={isOpen} inert={!isOpen}>
                <div>
                <div className="flex flex-col gap-8 pb-10 lg:flex-row lg:gap-12">
                  <img
                    src={c.photo}
                    alt={c.alt}
                    loading="lazy"
                    className="aspect-[820/500] w-full rounded-xs object-cover outline outline-1 -outline-offset-1 outline-black/10 lg:w-[820px] lg:shrink-0"
                  />
                  <div className="flex flex-1 flex-col gap-7">
                    <p className="text-mk-lead text-mk-ink [text-wrap:pretty]">{c.desc}</p>
                    <dl className="flex flex-col gap-7">
                      {[
                        ["Ukuran", c.sizes],
                        ["Harga", c.price],
                        ["Grosir", "harga khusus ≥ 20 stel"],
                      ].map(([k, v]) => (
                        <div key={k} className="flex flex-col gap-1.5 border-b border-mk-border pb-4">
                          <dt className="mk-label text-mk-ink-secondary">{k}</dt>
                          <dd className="text-mk-lead font-medium text-mk-ink">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <ArrowButton href={waLink}>
                      Pesan<span className="sr-only"> {c.title} lewat WhatsApp</span>
                    </ArrowButton>
                  </div>
                </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Faq() {
  const [open, setOpen] = useState(1);
  return (
    <section id="faq" aria-labelledby="faq-title" className="flex flex-col gap-14 px-6 py-24 sm:px-18 lg:py-35">
      <SectionLabel>FAQ</SectionLabel>
      <h2 id="faq-title" data-reveal className="max-w-[820px] text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-mk-ink [text-wrap:balance]">
        Yang sering ditanyakan sebelum membeli.
      </h2>
      <div data-reveal className="flex flex-col gap-16 lg:flex-row lg:gap-24">
        <ul className="flex-1">
          {faqs.map(([q, a], i) => {
            const isOpen = open === i;
            return (
              <li key={q} className="border-b border-mk-border">
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center gap-6 py-6 text-left text-mk-lead font-medium text-mk-ink"
                  >
                    <span className="flex-1">{q}</span>
                    {/* Plus whose vertical bar turns flat into a minus. */}
                    <span aria-hidden className="relative size-[22px] shrink-0 text-mk-ink-secondary">
                      <span className="absolute inset-x-[5px] top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-current" />
                      <span
                        className={cx(
                          "absolute inset-y-[5px] left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-current transition-transform duration-300 ease-in-out",
                          isOpen && "rotate-90",
                        )}
                      />
                    </span>
                  </button>
                </h3>
                <div id={`faq-${i}`} className={cx("disclosure", isOpen && "-mt-2")} data-open={isOpen} inert={!isOpen}>
                  <div>
                    <p className="max-w-[640px] pb-6 text-mk-body text-mk-ink-secondary [text-wrap:pretty]">{a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <aside aria-label="Tips ukuran" className="flex flex-col gap-6 lg:w-[340px] lg:shrink-0">
          <SectionLabel>Tips ukuran</SectionLabel>
          <blockquote className="text-mk-body text-mk-ink [text-wrap:pretty]">
            “Untuk SD, banyak orang tua memilih satu ukuran di atas ukuran sekarang. Anak tumbuh cepat, dan seragam dipakai sepanjang tahun ajaran.”
          </blockquote>
          <p className="flex items-center gap-3">
            <span aria-hidden className="grid size-11 place-items-center rounded-full bg-mk-dark text-mk-small font-semibold text-mk-dark-text">
              IA
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-mk-body font-semibold text-mk-ink">Ibu Asis</span>
              <span className="mk-label text-mk-ink-secondary">Pemilik toko</span>
            </span>
          </p>
        </aside>
      </div>
    </section>
  );
}

export default function Landing() {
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
    <div className="bg-mk-bg font-sans text-mk-ink">
      <a href="#konten" className="sr-only z-50 rounded-xs bg-mk-dark px-3 py-2 text-mk-dark-text focus:not-sr-only focus:fixed focus:left-4 focus:top-3">
        Lewati ke konten
      </a>
      <header className="flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-[26px] sm:px-18">
        <Link to="/" className="flex-1 text-mk-lead font-bold tracking-[-0.038em] text-mk-ink">
          AMAL MULIA
        </Link>
        <nav aria-label="Menu" className="order-last w-full overflow-x-auto md:order-none md:w-auto">
          <ul className="flex gap-6 md:gap-8">
            {navLinks.map(([label, href]) => (
              <li key={href}>
                <a href={href} className="link-hover whitespace-nowrap text-mk-small font-medium text-mk-ink">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <ArrowButton href={waLink}>Chat WhatsApp</ArrowButton>
      </header>

      <main id="konten">
        <section aria-labelledby="hero-title" className="flex flex-col [container-type:inline-size] gap-9 px-6 pb-24 pt-20 sm:px-18 lg:pt-[120px]">
          <h1
            id="hero-title"
            className="enter text-[clamp(3rem,calc(100cqw/11.75),7rem)] font-semibold leading-none tracking-[-0.04em] text-mk-ink"
          >
            Seragam sekolah lengkap,
            <br className="hidden lg:block" /> ukuran pas, <span className="text-mk-ink-muted">siap dipakai.</span>
          </h1>
          <p className="enter enter-2 max-w-[660px] text-mk-lead text-mk-ink [text-wrap:pretty]">
            Seragam SD, SMP, SMA/SMK, pramuka, dan atribut sekolah, eceran maupun grosir. Datang ke toko, pesan lewat WhatsApp, atau belanja di Shopee.
          </p>
          <div className="enter enter-3 flex flex-wrap items-center gap-5">
            <ArrowButton href={waLink} size="lg">
              Pesan via WhatsApp
            </ArrowButton>
            <a
              href={shopeeLink}
              {...external(shopeeLink)}
              className="inline-flex items-center gap-2 border-b border-mk-ink pb-0.5 text-mk-body font-medium text-mk-ink"
            >
              Lihat toko Shopee
              <ArrowUpRight size={16} aria-hidden />
            </a>
          </div>
        </section>

        <ul aria-label="Kategori" className="flex gap-x-12 overflow-x-auto border-y border-mk-border px-6 py-[22px] [scrollbar-width:none] sm:px-18 xl:justify-between">
          {tickers.map((t) => (
            <li key={t} className="mk-label flex shrink-0 items-center gap-2.5 font-medium text-mk-ink">
              <span aria-hidden className="size-[7px] rounded-full bg-mk-dark" />
              {t}
            </li>
          ))}
        </ul>

        <ul
          aria-label="Foto produk"
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain py-3 [scrollbar-width:none]"
        >
          {photos.map(([src, alt], i) => (
            <li key={src} data-reveal style={{ "--reveal-delay": `${i * 60}ms` }} className="h-[356px] w-[78vw] shrink-0 snap-start sm:w-[45vw] lg:w-auto lg:flex-1">
              <img
                src={src}
                alt={alt}
                loading="lazy"
                className="size-full rounded-xs object-cover outline outline-1 -outline-offset-1 outline-black/10"
              />
            </li>
          ))}
        </ul>

        <section aria-labelledby="kenapa" className="on-dark bg-mk-dark px-6 py-24 sm:px-18 lg:py-35">
          <div data-reveal className="flex flex-col gap-16 lg:flex-row lg:gap-24">
            <div className="flex flex-1 flex-col gap-10">
              <SectionLabel as="h2" id="kenapa" dark>
                Kenapa Amal Mulia
              </SectionLabel>
              <p className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-medium leading-[1.2] tracking-[-0.025em] text-mk-dark-text [text-wrap:pretty]">
                Belanja seragam menjelang tahun ajaran baru sering melelahkan: antre panjang, ukuran anak tidak ada, lalu harus mencari ke toko lain.
              </p>
              <p className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-medium leading-[1.2] tracking-[-0.025em] text-mk-dark-muted [text-wrap:pretty]">
                Di sini cukup sekali datang atau sekali kirim pesan. Semua jenjang dan ukuran ada di satu tempat, dan kami bantu pilihkan ukuran yang pas.
              </p>
              <ArrowDown size={56} strokeWidth={1.5} aria-hidden className="text-mk-dark-muted" />
            </div>
            <div className="flex flex-col gap-7 lg:w-[340px] lg:shrink-0">
              <SectionLabel dark>Tentang toko</SectionLabel>
              <div className="flex flex-col gap-2.5 border-b border-mk-dark-border pb-7">
                <p className="text-[clamp(3rem,5vw,4rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-mk-dark-text">SD – SMA</p>
                <p className="text-mk-lead font-semibold text-mk-dark-text">semua jenjang di satu toko.</p>
                <p className="text-mk-small text-mk-dark-muted">Seragam SD, SMP, SMA/SMK, pramuka, dan atribut. Eceran, grosir, dan pesanan khusus sekolah.</p>
              </div>
              <div className="flex flex-col gap-3.5">
                <span aria-hidden className="grid size-[72px] place-items-center rounded-full bg-mk-dark-raised text-mk-h4 font-semibold text-mk-dark-text">
                  IA
                </span>
                <p className="flex flex-col gap-1.5">
                  <span className="text-mk-lead font-semibold text-mk-dark-text">Ibu Asis</span>
                  <span className="mk-label text-mk-dark-muted">Pemilik / Amal Mulia Family</span>
                </p>
                <p className="text-mk-small text-mk-dark-muted">
                  Saya dan tim siap membantu memilih ukuran, dari satu potong untuk anak Anda sampai ratusan stel untuk sekolah.
                </p>
                <ArrowButton href={waLink} tone="light">
                  Chat dengan kami
                </ArrowButton>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Testimoni" className="flex flex-col gap-11 bg-mk-bg-alt px-6 py-24 sm:px-18 lg:py-35">
          <figure data-reveal className="flex flex-col gap-11">
            <blockquote className="max-w-[1140px] text-[clamp(1.75rem,3.4vw,2.5rem)] font-medium leading-[1.25] tracking-[-0.025em] text-mk-ink [text-wrap:pretty]">
              “Anak saya tiga, beda jenjang semua. Biasanya harus ke beberapa toko, di sini sekali datang langsung lengkap, dan ukurannya dibantu pilihkan sampai pas.”
            </blockquote>
            <figcaption className="flex items-center gap-[18px]">
              <span aria-hidden className="grid size-14 place-items-center bg-mk-dark text-mk-dark-text">
                <Users size={26} />
              </span>
              <span className="flex flex-col gap-1.5">
                <span className="text-mk-body font-semibold text-mk-ink">Orang tua murid</span>
                <span className="text-mk-small text-mk-ink-secondary">Belanja seragam SD, SMP, dan SMA</span>
              </span>
            </figcaption>
          </figure>
        </section>

        <Catalog />

        <section id="cara-pesan" aria-labelledby="cara-pesan-title" className="on-dark flex flex-col gap-14 bg-mk-dark px-6 py-24 sm:px-18 lg:py-35">
          <SectionLabel dark>Cara pesan</SectionLabel>
          <div data-reveal className="flex flex-col gap-8 lg:flex-row lg:items-end lg:gap-24">
            <h2
              id="cara-pesan-title"
              className="max-w-[760px] text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-mk-dark-text [text-wrap:balance]"
            >
              Tiga langkah, dari tanya ukuran sampai seragam di tangan.
            </h2>
            <p className="flex-1 text-mk-lead text-mk-dark-muted [text-wrap:pretty]">
              Tidak perlu datang jauh-jauh hanya untuk bertanya. Kirim pesan, kami balas dengan ukuran yang tersedia beserta totalnya.
            </p>
          </div>
          <ol className="grid gap-12 md:grid-cols-3">
            {steps.map(([n, title, desc], i) => (
              <li key={n} data-reveal style={{ "--reveal-delay": `${[0, 80, 140][i]}ms` }} className="flex flex-col gap-[18px] border-t border-mk-dark-border pt-7">
                <span aria-hidden className="text-[clamp(3rem,5vw,4rem)] font-semibold leading-none tracking-[-0.04em] text-mk-dark-text">
                  {n}
                </span>
                <h3 className="text-mk-lead font-semibold text-mk-dark-text">{title}</h3>
                <p className="text-mk-body text-mk-dark-muted [text-wrap:pretty]">{desc}</p>
              </li>
            ))}
          </ol>
        </section>

        <Faq />

        <section aria-labelledby="cta-title" className="on-dark flex flex-col gap-14 bg-mk-dark px-6 py-28 sm:px-18 lg:py-40">
          <h2
            id="cta-title"
            data-reveal
            className="max-w-[960px] text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[1.05] tracking-[-0.047em] text-mk-dark-text [text-wrap:balance]"
          >
            Siapkan seragam sebelum antrean tahun ajaran baru.
          </h2>
          <ArrowButton href={waLink} size="xl" tone="light">
            Pesan via WhatsApp
          </ArrowButton>
          <ul className="flex flex-col gap-2">
            {["Dibalas di jam buka toko", "Dibantu pilih ukuran", "Harga grosir untuk sekolah"].map((b) => (
              <li key={b} className="mk-label text-mk-dark-muted">
                – {b}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer id="kontak" className="flex flex-col gap-14 px-6 pb-10 pt-24 sm:px-18">
        <p aria-hidden className="whitespace-nowrap text-[clamp(3.5rem,14.7vw,13.25rem)] font-bold leading-[0.9] tracking-[-0.057em] text-mk-ink">
          AMAL MULIA
        </p>
        <div className="flex flex-col gap-16 lg:flex-row lg:gap-24">
          <nav aria-label="Tautan footer" className="grid flex-1 gap-x-12 sm:grid-cols-2">
            {[
              ["Katalog", "#katalog"],
              ["FAQ", "#faq"],
              ["Cara pesan", "#cara-pesan"],
              ["Shopee", shopeeLink],
              ["Grosir sekolah", "#grosir"],
              ["Instagram", instagramLink],
            ].map(([label, href]) => (
              <a key={label} href={href} {...external(href)} className="link-hover border-b border-mk-border py-4 text-mk-lead font-medium text-mk-ink">
                {label}
              </a>
            ))}
          </nav>
          <address className="flex flex-col gap-[22px] not-italic lg:w-[420px]">
            <ArrowButton href={waLink}>Chat WhatsApp</ArrowButton>
            <p className="tabular text-mk-h4 font-semibold tracking-[-0.02em] text-mk-ink">{env.VITE_WHATSAPP_DISPLAY || "0812-xxxx-xxxx"}</p>
            <p className="text-mk-small text-mk-ink-secondary">Toko Seragam Asis Amal Mulia Family. Buka Senin–Sabtu, 08.00–17.00.</p>
          </address>
        </div>
        <div className="flex flex-wrap gap-4 border-t border-mk-border pt-6">
          <p className="mk-label flex-1 text-mk-ink">© Amal Mulia 2026. Semua hak dilindungi.</p>
          <p className="mk-label text-mk-ink">Seragam SD · SMP · SMA/SMK · Pramuka</p>
          <Link to="/login" className="mk-label link-hover text-mk-ink">
            Masuk staf
          </Link>
        </div>
      </footer>
    </div>
  );
}
