import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Eye, EyeOff, RefreshCw, Trash2, TriangleAlert, UserPlus } from "lucide-react";
import api from "../../services/api";
import { Badge, Card, CardHeader, PageHeader } from "../../components/ui";
import { cx, td, th } from "../../lib/ui-helpers";
import { getSessionUser, initials, roleLabel } from "../../lib/session";

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const roles = [
  { value: "staff", label: "Karyawan", hint: "Cek stok, catat stok masuk dan penjualan." },
  { value: "owner", label: "Pemilik", hint: "Semua menu, termasuk kelola pengguna." },
];
const emptyForm = { fullname: "", email: "", password: "", role: "staff" };

function loadErrorText(err) {
  if (err?.response?.status === 403) return "Hanya pemilik toko yang bisa melihat daftar pengguna.";
  return "Daftar pengguna belum bisa dimuat. Periksa koneksi ke server, lalu coba lagi.";
}

function validate(form) {
  const e = {};
  const name = form.fullname.trim();
  if (name.length < 2) e.fullname = "Isi nama lengkap, minimal 2 huruf.";
  else if (name.length > 100) e.fullname = "Singkat nama menjadi paling banyak 100 huruf.";
  if (!form.email.trim()) e.email = "Isi email untuk masuk.";
  else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = "Tulis email lengkap, contoh rina@amalmulia.id.";
  if (form.password.length < 6) e.password = "Gunakan minimal 6 karakter.";
  return e;
}

/**
 * Turn a 400 from POST /users into field errors. The backend answers in
 * Indonesian for business rules and with raw Joi text (English) for schema
 * checks, so both are matched here.
 */
function serverFieldErrors(message = "") {
  if (/sudah terdaftar/i.test(message)) return { email: "Email ini sudah dipakai akun lain. Gunakan email lain." };
  if (message.includes("\"email\"")) return { email: "Gunakan email dengan alamat yang valid, contoh rina@gmail.com." };
  if (message.includes("\"password\"")) return { password: "Gunakan minimal 6 karakter." };
  if (message.includes("\"fullname\"")) return { fullname: "Isi nama lengkap, 2 sampai 100 huruf." };
  return null;
}

function Field({ id, label, hint, error, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-medium text-fg">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="appear text-small font-medium text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-small text-fg-secondary">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function ConfirmDelete({ target, onCancel, onConfirm, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (target && !dialog.open) dialog.showModal();
    if (!target && dialog.open) dialog.close();
  }, [target]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="hapus-judul"
      aria-describedby="hapus-isi"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="modal w-[min(420px,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-fg shadow-panel"
    >
      {target && (
        <div className="flex flex-col gap-4 p-5">
          <h2 id="hapus-judul" className="text-title font-semibold">
            Hapus akun {target.fullname}?
          </h2>
          <p id="hapus-isi" className="text-body text-fg-secondary">
            {target.fullname} ({target.email}) tidak bisa masuk lagi ke aplikasi. Tindakan ini tidak bisa dibatalkan.
          </p>
          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <button type="button" className="btn-secondary" onClick={onCancel}>
              Batal
            </button>
            <button type="button" aria-busy={busy} className="btn bg-danger text-fg-on-brand" onClick={onConfirm}>
              <Trash2 size={16} aria-hidden />
              {busy ? "Menghapus…" : "Hapus akun"}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export default function Users() {
  const [me] = useState(getSessionUser);
  const [users, setUsers] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const formRef = useRef(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const { data } = await api.get("/users");
      setUsers(data.data ?? []);
    } catch (err) {
      setUsers([]);
      setLoadError(loadErrorText(err));
    }
  }, []);

  useEffect(() => {
    // Fetching on mount; the state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const next = validate(form);
    setErrors(next);
    setFormError("");
    const first = ["fullname", "email", "password"].find((k) => next[k]);
    if (first) return formRef.current.querySelector(`#user-${first}`)?.focus();

    setSaving(true);
    try {
      const payload = { ...form, fullname: form.fullname.trim(), email: form.email.trim() };
      const { data } = await api.post("/users", payload);
      setUsers((list) => [data.data ?? payload, ...(list ?? [])]);
      toast.success(`Akun ${payload.fullname} dibuat.`);
      setForm(emptyForm);
      setShowPass(false);
      formRef.current.querySelector("#user-fullname")?.focus();
    } catch (err) {
      const status = err?.response?.status;
      const fieldErrors = status === 400 ? serverFieldErrors(err.response.data?.message) : null;
      if (fieldErrors) {
        setErrors(fieldErrors);
        const key = Object.keys(fieldErrors)[0];
        formRef.current.querySelector(`#user-${key}`)?.focus();
      } else {
        setFormError(
          status === 403
            ? "Hanya pemilik toko yang bisa membuat akun."
            : status === 400
              ? "Data belum bisa disimpan. Periksa lagi isian di atas."
              : "Akun belum tersimpan. Periksa koneksi ke server, lalu coba lagi.",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    const target = toDelete;
    setDeleting(true);
    try {
      await api.delete(`/users/${target.id}`);
      setUsers((list) => list.filter((u) => u.id !== target.id));
      toast.success(`Akun ${target.fullname} dihapus.`);
      setToDelete(null);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 404) {
        // Already gone (deleted elsewhere): reflect that instead of failing.
        setUsers((list) => list.filter((u) => u.id !== target.id));
        setToDelete(null);
        toast(`Akun ${target.fullname} sudah tidak ada.`);
      } else {
        toast.error(err?.response?.data?.message ? `${err.response.data.message}.` : "Akun belum terhapus. Periksa koneksi ke server, lalu coba lagi.");
      }
    } finally {
      setDeleting(false);
    }
  }

  const owners = users?.filter((u) => u.role === "owner").length ?? 0;

  return (
    <>
      <PageHeader pretitle="Pengaturan · Akses" title="Kelola Pengguna" />

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <Card aria-labelledby="daftar-pengguna" className="min-w-0 flex-1">
          <CardHeader id="daftar-pengguna" title="Daftar pengguna">
            {users && !loadError && (
              <p className="tabular text-body-sm text-fg-secondary">
                {users.length} akun · {owners} pemilik
              </p>
            )}
          </CardHeader>

          <div role="status">
            {users === null && <p className="px-5 py-10 text-center text-body-sm text-fg-secondary">Memuat daftar pengguna…</p>}
          </div>

          {loadError && (
            <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
              <TriangleAlert size={22} aria-hidden className="text-warning" />
              <p className="max-w-[46ch] text-body text-fg">{loadError}</p>
              <button type="button" className="btn-secondary" onClick={load}>
                <RefreshCw size={15} aria-hidden />
                Coba lagi
              </button>
            </div>
          )}

          {users && !loadError && users.length === 0 && (
            <div className="flex flex-col items-center gap-1 px-5 py-10 text-center">
              <p className="text-body font-medium text-fg">Belum ada akun lain</p>
              <p className="text-body-sm text-fg-secondary">Buat akun untuk karyawan lewat formulir Tambah pengguna.</p>
            </div>
          )}

          {users && !loadError && users.length > 0 && (
            <div className="relative overflow-x-auto">
              <table className="w-full border-collapse text-body">
                <thead>
                  <tr className="border-b border-line bg-subtle">
                    <th scope="col" className={th}>
                      Pengguna
                    </th>
                    <th scope="col" className={th}>
                      Peran
                    </th>
                    <th scope="col" className={cx(th, "hidden sm:table-cell")}>
                      Dibuat
                    </th>
                    <th scope="col" className={cx(th, "text-right")}>
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isMe = me.id && u.id === me.id;
                    return (
                      <tr key={u.id ?? u.email} className="border-b border-line last:border-b-0">
                        <td className={td}>
                          <div className="flex min-w-0 items-center gap-3">
                            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-small font-bold text-brand">
                              {initials(u.fullname)}
                            </span>
                            <span className="flex min-w-0 flex-col">
                              <span className="flex items-center gap-2 font-semibold text-fg">
                                <span className="truncate">{u.fullname}</span>
                                {isMe && <Badge tone="neutral">Anda</Badge>}
                              </span>
                              <span className="truncate text-body-sm text-fg-secondary [overflow-wrap:anywhere]">{u.email}</span>
                            </span>
                          </div>
                        </td>
                        <td className={td}>
                          <Badge tone={u.role === "owner" ? "brand" : "neutral"}>{roleLabel[u.role] ?? u.role}</Badge>
                        </td>
                        <td className={cx(td, "tabular hidden whitespace-nowrap text-fg-secondary sm:table-cell")}>
                          {u.createdAt ? dateFmt.format(new Date(u.createdAt)) : "Baru saja"}
                        </td>
                        <td className={cx(td, "text-right")}>
                          {!isMe && (
                            <button
                              type="button"
                              onClick={() => setToDelete(u)}
                              aria-label={`Hapus akun ${u.fullname}`}
                              className="danger-hover -m-1.5 inline-grid size-9 place-items-center rounded-md text-fg-secondary"
                            >
                              <Trash2 size={16} aria-hidden />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card as="form" ref={formRef} noValidate onSubmit={submit} aria-labelledby="tambah-pengguna" className="flex flex-col xl:w-[380px] xl:shrink-0">
          <CardHeader id="tambah-pengguna" title="Tambah pengguna" />
          <div className="flex flex-col gap-4 p-5">
            <Field id="user-fullname" label="Nama lengkap" error={errors.fullname}>
              <input
                id="user-fullname"
                name="fullname"
                autoComplete="off"
                value={form.fullname}
                onChange={set("fullname")}
                placeholder="Rina Marlina"
                aria-invalid={errors.fullname ? "true" : undefined}
                aria-describedby={errors.fullname ? "user-fullname-error" : undefined}
                className="input w-full text-fg outline-none placeholder:text-fg-placeholder"
              />
            </Field>
            <Field id="user-email" label="Email untuk masuk" error={errors.email}>
              <input
                id="user-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="off"
                value={form.email}
                onChange={set("email")}
                placeholder="rina@amalmulia.id"
                aria-invalid={errors.email ? "true" : undefined}
                aria-describedby={errors.email ? "user-email-error" : undefined}
                className="input w-full text-fg outline-none placeholder:text-fg-placeholder"
              />
            </Field>
            <Field id="user-password" label="Kata sandi awal" hint="Minimal 6 karakter. Sampaikan langsung ke orangnya." error={errors.password}>
              <div className="input">
                <input
                  id="user-password"
                  name="new-password"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={set("password")}
                  aria-invalid={errors.password ? "true" : undefined}
                  aria-describedby={errors.password ? "user-password-error" : "user-password-hint"}
                  className="min-w-0 flex-1 bg-transparent text-fg outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  aria-pressed={showPass}
                  className="-my-1.5 -mr-1.5 grid size-8 place-items-center rounded-md text-fg-secondary"
                >
                  {showPass ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                </button>
              </div>
            </Field>

            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1.5 text-body-sm font-medium text-fg">Peran</legend>
              {roles.map((r) => (
                <label
                  key={r.value}
                  className={cx(
                    "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors duration-150 ease-out has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
                    form.role === r.value ? "border-brand bg-brand-soft" : "border-line bg-surface",
                  )}
                >
                  <input
                    type="radio"
                    name="role"
                    value={r.value}
                    checked={form.role === r.value}
                    onChange={set("role")}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-body-sm font-semibold text-fg">{r.label}</span>
                    <span className="text-small text-fg-secondary">{r.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            <div role="alert" className="empty:hidden">
              {formError && <p className="appear rounded-md bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger">{formError}</p>}
            </div>
          </div>
          <div className="flex justify-end border-t border-line bg-subtle px-5 py-3.5">
            <button type="submit" aria-busy={saving} className="btn-primary">
              <UserPlus size={16} aria-hidden />
              {saving ? "Menyimpan…" : "Buat akun"}
            </button>
          </div>
        </Card>
      </div>

      <ConfirmDelete target={toDelete} busy={deleting} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </>
  );
}
