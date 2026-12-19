import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowRight, CircleCheck, Eye, EyeOff, X } from "lucide-react";
import api from "../services/api";
import { cx } from "../lib/ui-helpers";
import { getSessionUser, homeFor, saveSession } from "../lib/session";

const glyphs = ["6", "8", "10", "12", "S", "M", "L", "XL", "XXL"];
const rowStarts = [0, 3, 7, 0, 3, 7, 0, 3, 7, 0];
const barcode = [2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 4, 1, 2];

function SizePattern() {
  return (
    <div aria-hidden className="pointer-events-none absolute -left-8 -top-6 flex select-none flex-col gap-1 opacity-50">
      {rowStarts.map((start, r) => (
        <div key={r} className={cx("flex gap-11 whitespace-nowrap", r % 2 === 1 && "pl-14")}>
          {Array.from({ length: 18 }, (_, i) => glyphs[(start + i) % glyphs.length]).map((g, i) => (
            <span key={i} className="text-[4.625rem] font-extrabold leading-[1.2] tracking-[-0.033em] text-[var(--tag-glyph)]">
              {g}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

function UnderlineField({ id, label, error, children }) {
  return (
    <div className={cx("flex flex-col gap-1.5 border-b pb-2.5", error ? "border-danger" : "border-fg")}>
      <label htmlFor={id} className="font-mono text-caption uppercase tracking-[0.14em] text-fg-secondary">
        {label}
      </label>
      <div className="flex items-center">{children}</div>
      {error && (
        <p id={`${id}-error`} className="appear text-small font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const [signedIn] = useState(getSessionUser);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);
  const passRef = useRef(null);

  useEffect(() => {
    document.title = "Masuk · Amal Mulia";
  }, []);

  // Arriving from "Keluar": confirm it (design frame 7), then drop the state so a reload stays quiet.
  const signedOutName = location.state?.signedOut;
  useEffect(() => {
    if (!signedOutName) return;
    toast(
      (t) => (
        <div className="flex w-full items-center gap-3">
          <CircleCheck size={17} aria-hidden className="shrink-0 text-brand-accent" />
          <p className="flex flex-1 flex-col">
            <span className="text-body-sm font-semibold text-fg-on-brand">Anda sudah keluar</span>
            <span className="text-small text-brand-tint">Sampai jumpa, {signedOutName}.</span>
          </p>
          <button
            type="button"
            onClick={() => toast.dismiss(t.id)}
            aria-label="Tutup notifikasi"
            className="on-dark -m-1.5 grid size-8 place-items-center rounded-md text-brand-tint"
          >
            <X size={15} aria-hidden />
          </button>
        </div>
      ),
      { id: "keluar", duration: 4000, className: "!min-w-[300px] !rounded-md !bg-fg !px-3.5 !py-2.5 !shadow-panel" },
    );
    navigate(location.pathname, { replace: true, state: null });
  }, [signedOutName, location.pathname, navigate]);

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!email.trim()) next.email = "Isi email akun Anda.";
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = "Tulis email lengkap, contoh nadia@amalmulia.id.";
    if (!password) next.password = "Isi kata sandi Anda.";
    setErrors(next);
    setFormError("");
    if (next.email) return emailRef.current.focus();
    if (next.password) return passRef.current.focus();

    setBusy(true);
    try {
      const { data } = await api.post("/authentications", { email: email.trim(), password });
      const { accessToken, refreshToken, user } = data.data;
      saveSession({ accessToken, refreshToken, user });
      // Back to the page that sent them here, unless it is for another role.
      const from = location.state?.from;
      const allowed = from && !(from.startsWith("/pengguna") && user.role !== "owner");
      navigate(allowed ? from : homeFor(user.role), { replace: true });
    } catch (err) {
      setFormError(
        err.response?.status === 401
          ? "Email atau kata sandi salah. Coba lagi, atau hubungi pemilik toko."
          : "Tidak bisa terhubung ke server. Periksa koneksi, lalu coba lagi.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (signedIn) return <Navigate to={homeFor(signedIn.role)} replace />;

  return (
    <div className="relative flex min-h-screen flex-col items-center overflow-hidden bg-brand-tint px-4 pb-20">
      <SizePattern />

      <svg
        aria-hidden
        viewBox="0 0 160 150"
        preserveAspectRatio="none"
        className="relative h-[clamp(56px,18vh,198px)] w-32 shrink-0 overflow-visible"
      >
        <path
          d="M80 150c-10-50-60-70-50-110 6-22 30-34 40-40m10 150c12-48 60-64 48-106-6-22-24-36-32-44"
          fill="none"
          stroke="var(--text-primary)"
          strokeWidth="2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <main className="tag-swing relative -mt-[38px] flex w-full max-w-[360px] flex-col items-center gap-[18px] rounded-[72px_72px_18px_18px] border border-asis-blue-line bg-tag px-6 pt-7 shadow-tag sm:px-8">
        <span aria-hidden className="size-5 rounded-full border border-[var(--tag-hole-edge)] bg-brand-tint" />

        <header className="flex flex-col items-center gap-2 text-center">
          <p className="font-mono text-caption uppercase tracking-[0.18em] text-fg-secondary">Amal Mulia · Label No. 13A</p>
          <h1 className="text-[2.25rem] font-extrabold leading-[1.1] tracking-[-0.04em] text-fg">Masuk ke toko</h1>
          <p className="text-balance text-body text-fg-secondary">Satu akun untuk cek stok dan catat penjualan.</p>
        </header>

        <form noValidate onSubmit={submit} className="flex w-full flex-col gap-[18px]">
          <UnderlineField id="email" label="Email" error={errors.email}>
            <input
              ref={emailRef}
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nadia@amalmulia.id"
              aria-invalid={errors.email ? "true" : undefined}
              aria-describedby={errors.email ? "email-error" : undefined}
              className="w-full bg-transparent text-title-sm font-semibold text-fg outline-none placeholder:font-normal placeholder:text-fg-placeholder"
            />
          </UnderlineField>

          <UnderlineField id="password" label="Kata sandi" error={errors.password}>
            <input
              ref={passRef}
              id="password"
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={errors.password ? "true" : undefined}
              aria-describedby={errors.password ? "password-error" : undefined}
              className="min-w-0 flex-1 bg-transparent text-title-sm font-semibold text-fg outline-none"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
              aria-pressed={show}
              className="-m-2 grid size-9 place-items-center rounded-md text-fg-secondary"
            >
              {show ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
            </button>
          </UnderlineField>

          <div role="alert" className="empty:hidden">
            {formError && <p className="appear rounded-md bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger">{formError}</p>}
          </div>

          <button
            type="submit"
            aria-busy={busy}
            className="btn h-11 w-full gap-2 rounded-lg bg-brand text-[0.9375rem] font-bold text-fg-on-brand"
          >
            {busy ? "Memeriksa…" : "Masuk"}
            <ArrowRight size={16} aria-hidden />
          </button>
        </form>

        <hr className="w-full border-0 border-t border-dashed border-[var(--tag-perforation)]" />

        <footer className="flex w-full items-end gap-4 pb-5">
          <span aria-hidden className="flex h-7 items-end gap-0.5">
            {barcode.map((w, i) => (
              <span key={i} className="h-full bg-fg" style={{ width: w }} />
            ))}
          </span>
          <p className="flex flex-1 flex-col gap-[3px] text-right">
            <span className="font-mono text-caption font-semibold uppercase tracking-[0.14em] text-brand">Lupa kata sandi?</span>
            <span className="text-body-sm text-fg-secondary">Hubungi pemilik toko</span>
          </p>
        </footer>
      </main>

      <p className="absolute bottom-6 left-4 flex items-center gap-2 font-mono text-small tracking-[0.08em] text-fg sm:left-12">
        <span aria-hidden className="size-2 rounded-full bg-brand" />
        Toko Seragam Asis Amal Mulia Family
      </p>
    </div>
  );
}
