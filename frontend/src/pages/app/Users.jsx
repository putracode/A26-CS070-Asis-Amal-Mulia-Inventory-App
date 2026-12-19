import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Eye, EyeOff, Pencil, RefreshCw, Search, Trash2, TriangleAlert, UserPlus, X } from "lucide-react";
import api from "../../services/api";
import { Badge, Card, PageHeader } from "../../components/ui";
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

function validateForm(form, isEdit) {
  const e = {};
  const name = form.fullname.trim();
  if (name.length < 2) e.fullname = "Isi nama lengkap, minimal 2 huruf.";
  else if (name.length > 100) e.fullname = "Singkat nama menjadi paling banyak 100 huruf.";
  if (!form.email.trim()) e.email = "Isi email untuk masuk.";
  else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = "Tulis email lengkap, contoh rina@amalmulia.id.";
  if (!isEdit && form.password.length < 6) e.password = "Gunakan minimal 6 karakter.";
  if (isEdit && form.password.length > 0 && form.password.length < 6) e.password = "Gunakan minimal 6 karakter.";
  return e;
}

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

function UserDialog({ open, editing, isSelf, onClose, onSaved }) {
  const dialogRef = useRef(null);
  const formRef = useRef(null);
  const isEdit = Boolean(editing);

  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showPass, setShowPass] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setForm(
        editing
          ? { fullname: editing.fullname ?? "", email: editing.email ?? "", password: "", role: editing.role ?? "staff" }
          : emptyForm,
      );
      setErrors({});
      setFormError("");
      setShowPass(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, editing]);

  const set = (key) => (e) => {
    const val = e.target.value;
    setForm((f) => ({ ...f, [key]: val }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    const next = validateForm(form, isEdit);
    setErrors(next);
    setFormError("");
    const first = ["fullname", "email", "password"].find((k) => next[k]);
    if (first) return formRef.current?.querySelector(`#user-${first}`)?.focus();

    setSaving(true);
    try {
      const payload = {
        fullname: form.fullname.trim(),
        email: form.email.trim(),
        role: form.role,
      };
      if (form.password) payload.password = form.password;

      if (isEdit) {
        const { data } = await api.put(`/users/${editing.id}`, payload);
        onSaved(data.data ?? { ...editing, ...payload }, true);
        toast.success(`Akun ${payload.fullname} diperbarui.`);
      } else {
        const { data } = await api.post("/users", payload);
        onSaved(data.data ?? payload, false);
        toast.success(`Akun ${payload.fullname} dibuat.`);
      }
      onClose();
    } catch (err) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.message || "";
      const fieldErrors = status === 400 ? serverFieldErrors(msg) : null;
      if (fieldErrors) {
        setErrors(fieldErrors);
        const key = Object.keys(fieldErrors)[0];
        formRef.current?.querySelector(`#user-${key}`)?.focus();
      } else {
        setFormError(
          status === 403
            ? "Hanya pemilik toko yang bisa mengelola akun."
            : status === 400 && msg
              ? `${msg}.`
              : status === 400
                ? "Data belum bisa disimpan. Periksa lagi isian di atas."
                : "Perubahan belum tersimpan. Periksa koneksi ke server, lalu coba lagi.",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="user-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !saving) onClose();
      }}
      className="modal m-auto w-[min(480px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      {open && (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <h2 id="user-dialog-title" className="text-title font-semibold text-fg">
                {isEdit ? "Ubah pengguna" : "Tambah pengguna"}
              </h2>
              <p className="mt-0.5 text-small text-fg-secondary">
                {isEdit
                  ? "Perbarui informasi akun atau atur ulang kata sandi pengguna."
                  : "Buat akun baru untuk karyawan atau pemilik toko."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Tutup dialog"
              className="grid size-9 shrink-0 place-items-center rounded-md text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg disabled:opacity-50"
            >
              <X size={18} aria-hidden />
            </button>
          </div>

          <div className="flex max-h-[calc(100dvh-11rem)] flex-col gap-4 overflow-y-auto overscroll-contain p-5">
            <Field id="user-fullname" label="Nama lengkap" error={errors.fullname}>
              <input
                id="user-fullname"
                name="fullname"
                autoComplete="off"
                autoFocus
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

            <Field
              id="user-password"
              label={isEdit ? "Kata sandi baru (opsional)" : "Kata sandi awal"}
              hint={
                isEdit
                  ? "Kosongkan jika tidak ingin mengubah kata sandi."
                  : "Minimal 6 karakter. Sampaikan langsung ke orangnya."
              }
              error={errors.password}
            >
              <div className="input">
                <input
                  id="user-password"
                  name="new-password"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={set("password")}
                  placeholder={isEdit ? "Biarkan kosong untuk tetap sama" : ""}
                  aria-invalid={errors.password ? "true" : undefined}
                  aria-describedby={errors.password ? "user-password-error" : "user-password-hint"}
                  className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-placeholder"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  aria-pressed={showPass}
                  className="-my-1.5 -mr-1.5 grid size-8 place-items-center rounded-md text-fg-secondary transition-colors duration-150 hover:text-fg"
                >
                  {showPass ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                </button>
              </div>
            </Field>

            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1.5 text-body-sm font-medium text-fg">Peran</legend>
              {roles.map((r) => {
                const disabled = isEdit && isSelf && r.value !== "owner";
                const checked = form.role === r.value;
                return (
                  <label
                    key={r.value}
                    className={cx(
                      "flex items-start gap-3 rounded-lg border p-3 transition-colors duration-150 ease-out has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
                      disabled
                        ? "cursor-not-allowed border-line bg-subtle/60 opacity-60"
                        : checked
                          ? "cursor-pointer border-brand bg-brand-soft"
                          : "cursor-pointer border-line bg-surface hover:border-line-strong",
                    )}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={r.value}
                      checked={checked}
                      disabled={disabled}
                      onChange={set("role")}
                      className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-body-sm font-semibold text-fg">{r.label}</span>
                      <span className="text-small text-fg-secondary">{r.hint}</span>
                    </span>
                  </label>
                );
              })}
              {isEdit && isSelf && (
                <p className="text-small text-fg-secondary">Peran akun yang sedang masuk tidak dapat diturunkan.</p>
              )}
            </fieldset>

            <div role="alert" className="empty:hidden">
              {formError && (
                <p className="appear rounded-md bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger">
                  {formError}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 border-t border-line bg-subtle px-5 py-3.5">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
              Batal
            </button>
            <button type="submit" disabled={saving} aria-busy={saving} className="btn-primary">
              {!isEdit && <UserPlus size={16} aria-hidden />}
              {saving ? "Menyimpan…" : isEdit ? "Simpan perubahan" : "Buat akun"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

function ConfirmDelete({ target, onCancel, onConfirm, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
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
        if (!busy) onCancel();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onCancel();
      }}
      className="modal m-auto w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      {target && (
        <div className="flex flex-col">
          <div className="flex flex-col gap-3 p-5">
            <h2 id="hapus-judul" className="text-title font-semibold text-fg">
              Hapus akun {target.fullname}?
            </h2>
            <p id="hapus-isi" className="text-body text-fg-secondary">
              {target.fullname} ({target.email}) tidak bisa masuk lagi ke aplikasi. Tindakan ini tidak bisa dibatalkan.
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2.5 border-t border-line bg-subtle px-5 py-3.5">
            <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              aria-busy={busy}
              className="btn bg-danger text-fg-on-brand hover:opacity-95 disabled:opacity-60"
              onClick={onConfirm}
            >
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
  const [roleFilter, setRoleFilter] = useState("all");
  const [query, setQuery] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const counts = useMemo(() => {
    const list = users ?? [];
    const owner = list.filter((u) => u.role === "owner").length;
    const staff = list.length - owner;
    return { all: list.length, owner, staff };
  }, [users]);

  const visible = useMemo(() => {
    const list = users ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (u.fullname ?? "").toLowerCase().includes(q) || (u.email ?? "").toLowerCase().includes(q);
    });
  }, [users, roleFilter, query]);

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(user) {
    setEditing(user);
    setDialogOpen(true);
  }

  function handleSaved(savedUser, isEdit) {
    setUsers((list) => {
      const current = list ?? [];
      if (isEdit) return current.map((u) => (u.id === savedUser.id ? { ...u, ...savedUser } : u));
      return [savedUser, ...current];
    });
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
        setUsers((list) => list.filter((u) => u.id !== target.id));
        setToDelete(null);
        toast(`Akun ${target.fullname} sudah tidak ada.`);
      } else {
        toast.error(
          err?.response?.data?.message
            ? `${err.response.data.message}.`
            : "Akun belum terhapus. Periksa koneksi ke server, lalu coba lagi.",
        );
      }
    } finally {
      setDeleting(false);
    }
  }

  const filterTabs = [
    { key: "all", label: "Semua", count: counts.all },
    { key: "owner", label: "Pemilik", count: counts.owner },
    { key: "staff", label: "Karyawan", count: counts.staff },
  ];

  const hasFilter = roleFilter !== "all" || query.trim() !== "";

  return (
    <>
      <PageHeader
        pretitle="Pengaturan · Akses"
        title="Kelola Pengguna"
        description="Tambah, ubah, atau hapus akun karyawan dan pemilik toko yang bisa masuk ke aplikasi."
      >
        <button type="button" className="btn-primary" onClick={openCreate}>
          <UserPlus size={16} aria-hidden />
          Tambah Pengguna
        </button>
      </PageHeader>

      <Card aria-labelledby="daftar-pengguna">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter peran pengguna">
            <h2 id="daftar-pengguna" className="sr-only">
              Daftar pengguna
            </h2>
            {filterTabs.map((tab) => {
              const active = roleFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setRoleFilter(tab.key)}
                  aria-pressed={active}
                  className={cx(
                    "inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-body-sm font-medium transition-colors duration-150",
                    active
                      ? "bg-brand text-fg-on-brand"
                      : "bg-subtle text-fg-secondary hover:bg-muted hover:text-fg",
                  )}
                >
                  <span>{tab.label}</span>
                  {users !== null && !loadError && (
                    <span
                      className={cx(
                        "tabular rounded-md px-1.5 py-0.5 text-micro font-semibold",
                        active ? "bg-surface/20 text-fg-on-brand" : "bg-surface text-fg-secondary",
                      )}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-[280px]">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama atau email…"
              aria-label="Cari pengguna"
              className="input w-full pl-9 pr-8 text-body-sm text-fg outline-none placeholder:text-fg-placeholder"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-fg-secondary hover:text-fg"
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </div>
        </div>

        <div role="status">
          {users === null && (
            <p className="px-5 py-12 text-center text-body-sm text-fg-secondary">Memuat daftar pengguna…</p>
          )}
        </div>

        {loadError && (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <TriangleAlert size={22} aria-hidden className="text-warning" />
            <p className="max-w-[46ch] text-body text-fg">{loadError}</p>
            <button type="button" className="btn-secondary" onClick={load}>
              <RefreshCw size={15} aria-hidden />
              Coba lagi
            </button>
          </div>
        )}

        {users && !loadError && users.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <p className="text-body font-medium text-fg">Belum ada akun pengguna</p>
            <p className="text-body-sm text-fg-secondary">Tambahkan akun karyawan atau pemilik agar bisa masuk ke aplikasi.</p>
            <button type="button" className="btn-primary mt-1" onClick={openCreate}>
              <UserPlus size={16} aria-hidden />
              Tambah Pengguna
            </button>
          </div>
        )}

        {users && !loadError && users.length > 0 && visible.length === 0 && (
          <div className="flex flex-col items-center gap-2.5 px-5 py-12 text-center">
            <p className="text-body font-medium text-fg">Tidak ada pengguna yang cocok</p>
            <p className="text-body-sm text-fg-secondary">Coba ubah kata kunci pencarian atau filter peran.</p>
            {hasFilter && (
              <button
                type="button"
                className="btn-secondary mt-1"
                onClick={() => {
                  setRoleFilter("all");
                  setQuery("");
                }}
              >
                Reset filter
              </button>
            )}
          </div>
        )}

        {users && !loadError && visible.length > 0 && (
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
                    Bergabung
                  </th>
                  <th scope="col" className={cx(th, "text-right")}>
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((u) => {
                  const isMe = Boolean(me.id && u.id === me.id);
                  return (
                    <tr
                      key={u.id ?? u.email}
                      className="border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-subtle/60"
                    >
                      <td className={td}>
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden
                            className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-small font-bold text-brand"
                          >
                            {initials(u.fullname)}
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className="flex items-center gap-2 font-semibold text-fg">
                              <span className="truncate">{u.fullname}</span>
                              {isMe && <Badge tone="neutral">Anda</Badge>}
                            </span>
                            <span className="truncate text-body-sm text-fg-secondary [overflow-wrap:anywhere]">
                              {u.email}
                            </span>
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
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            aria-label={`Ubah akun ${u.fullname}`}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 text-small font-medium text-fg transition-colors duration-150 hover:border-line-strong hover:bg-subtle"
                          >
                            <Pencil size={13} aria-hidden />
                            <span>Ubah</span>
                          </button>
                          {!isMe && (
                            <button
                              type="button"
                              onClick={() => setToDelete(u)}
                              aria-label={`Hapus akun ${u.fullname}`}
                              className="danger-hover inline-grid size-[34px] place-items-center rounded-md border border-transparent text-fg-secondary transition-colors duration-150"
                            >
                              <Trash2 size={15} aria-hidden />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <UserDialog
        open={dialogOpen}
        editing={editing}
        isSelf={Boolean(editing && me.id && editing.id === me.id)}
        onClose={() => setDialogOpen(false)}
        onSaved={handleSaved}
      />

      <ConfirmDelete
        target={toDelete}
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
