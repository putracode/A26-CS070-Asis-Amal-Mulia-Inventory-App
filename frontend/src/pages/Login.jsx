import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowRight, CircleCheck, Eye, EyeOff, X } from "lucide-react";
import api from "../services/api";
import { getSessionUser, homeFor, saveSession } from "../lib/session";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254;

function StoreMark() {
  return (
    <span className="inline-flex flex-col">
      <span className="flex items-stretch text-white">
        <span className="bg-asis-blue px-2 py-1 text-base font-bold leading-none tracking-wide">ASIS</span>
        <span className="flex items-center bg-asis-red px-2 py-1 text-[11px] font-bold uppercase leading-none tracking-wide">
          Amal Mulia
        </span>
      </span>
      <span aria-hidden className="h-[3px] bg-asis-yellow" />
    </span>
  );
}

function Field({ id, label, error, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-medium text-fg">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="appear text-small font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function validateLogin(email, password) {
  const next = {};
  const clean = email.trim();
  if (!clean) next.email = "Isi email akun Anda.";
  else if (clean.length > EMAIL_MAX) next.email = "Email terlalu panjang.";
  else if (!EMAIL_PATTERN.test(clean)) next.email = "Tulis email lengkap, contoh nadia@amalmulia.id.";
  if (!password) next.password = "Isi kata sandi Anda.";
  return next;
}

function loginError(err) {
  const status = err.response?.status;
  const message = err.response?.data?.message || "";

  if (status === 400) {
    if (/email/i.test(message)) return { field: "email", text: message };
    if (/sandi|password/i.test(message)) return { field: "password", text: message };
    return { form: message || "Isian belum valid. Periksa kembali email dan kata sandi." };
  }
  if (status === 401) {
    return { form: "Email atau kata sandi salah. Coba lagi, atau hubungi pemilik toko." };
  }
  if (status === 429) {
    return { form: "Terlalu banyak percobaan masuk. Tunggu sebentar, lalu coba lagi." };
  }
  if (status >= 500) {
    return { form: "Server sedang bermasalah. Coba lagi beberapa saat." };
  }
  if (err.code === "ECONNABORTED") {
    return { form: "Server tidak merespons. Periksa koneksi, lalu coba lagi." };
  }
  return { form: "Tidak bisa terhubung ke server. Periksa koneksi, lalu coba lagi." };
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

  // Arriving from "Keluar": confirm it, then drop the state so a reload stays quiet.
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

  function updateEmail(value) {
    setEmail(value);
    if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
    if (formError) setFormError("");
  }

  function updatePassword(value) {
    setPassword(value);
    if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
    if (formError) setFormError("");
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const next = validateLogin(email, password);
    setErrors(next);
    setFormError("");
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passRef.current?.focus();

    setBusy(true);
    let focusTarget = null;
    try {
      const { data } = await api.post("/authentications", { email: email.trim(), password });
      const { accessToken, refreshToken, user } = data.data;
      saveSession({ accessToken, refreshToken, user });
      // Back to the page that sent them here, unless it is for another role.
      const from = location.state?.from;
      const allowed = from && !(from.startsWith("/pengguna") && user.role !== "owner");
      navigate(allowed ? from : homeFor(user.role), { replace: true });
    } catch (err) {
      const result = loginError(err);
      if (result.field === "email") {
        setErrors({ email: result.text });
        focusTarget = emailRef;
      } else if (result.field === "password") {
        setErrors({ password: result.text });
        focusTarget = passRef;
      } else {
        setFormError(result.form);
        focusTarget = passRef;
      }
    } finally {
      setBusy(false);
      // Inputs are disabled while busy; focus once they are enabled again.
      if (focusTarget) requestAnimationFrame(() => focusTarget.current?.focus());
    }
  }

  if (signedIn) return <Navigate to={homeFor(signedIn.role)} replace />;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-page px-4 py-10">
      <main className="flex w-full max-w-[400px] flex-col items-center gap-6">
        <header className="flex flex-col items-center gap-3 text-center">
          <Link to="/" aria-label="Kembali ke halaman toko" className="rounded-md">
            <StoreMark />
          </Link>
          <div className="flex flex-col gap-1">
            <h1 className="text-[1.75rem] font-extrabold leading-[1.15] tracking-[-0.03em] text-fg">Masuk ke toko</h1>
            <p className="text-body text-fg-secondary">Satu akun untuk cek stok dan catat penjualan.</p>
          </div>
        </header>

        <form noValidate onSubmit={submit} className="card flex w-full flex-col gap-5 p-6 sm:p-7">
          <Field id="email" label="Email" error={errors.email}>
            <div className="input">
              <input
                ref={emailRef}
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={EMAIL_MAX}
                value={email}
                onChange={(e) => updateEmail(e.target.value)}
                placeholder="nadia@amalmulia.id"
                disabled={busy}
                aria-invalid={errors.email ? "true" : undefined}
                aria-describedby={errors.email ? "email-error" : undefined}
                className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-placeholder disabled:opacity-60"
              />
            </div>
          </Field>

          <Field id="password" label="Kata sandi" error={errors.password}>
            <div className="input">
              <input
                ref={passRef}
                id="password"
                name="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => updatePassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                disabled={busy}
                aria-invalid={errors.password ? "true" : undefined}
                aria-describedby={errors.password ? "password-error" : undefined}
                className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-placeholder disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                disabled={busy}
                aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                aria-pressed={show}
                className="-my-1.5 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors duration-150 hover:text-fg disabled:opacity-50"
              >
                {show ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
              </button>
            </div>
          </Field>

          <div role="alert" className="empty:hidden">
            {formError && (
              <p className="appear rounded-md bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger">
                {formError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className="btn btn-primary h-11 w-full gap-2 text-[0.9375rem] font-bold disabled:cursor-not-allowed disabled:opacity-70"
          >
            {busy ? "Memeriksa…" : "Masuk"}
            {!busy && <ArrowRight size={16} aria-hidden />}
          </button>
        </form>

        <p className="text-center text-body-sm text-fg-secondary">
          Lupa kata sandi? <span className="font-semibold text-brand">Hubungi pemilik toko.</span>
        </p>

        <p className="text-center font-mono text-caption uppercase tracking-[0.12em] text-fg-placeholder">
          Toko Seragam Asis Amal Mulia Family
        </p>
      </main>
    </div>
  );
}
