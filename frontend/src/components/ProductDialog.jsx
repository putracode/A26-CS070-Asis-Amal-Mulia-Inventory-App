import { useEffect, useId, useRef, useState } from "react";
import { Check, LoaderCircle, X } from "lucide-react";
import api from "../services/api";
import { cx } from "../lib/ui-helpers";

const blank = {
  category: "",
  variant: "",
  level: "",
  size: "",
  sku: "",
  unit: "pcs",
  stock: "0",
  retail: "",
  price: "",
  wholesaleQty: "11",
};

function wholeNumber(raw, { required, min = 0 }) {
  if (raw === "") return required ? "Isi dengan angka." : null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) return `Isi dengan angka bulat ${min} atau lebih.`;
  return null;
}

function validate(f, isEdit = false) {
  const e = {};
  if (f.category.trim().length < 2) e.category = "Isi jenis produk, minimal 2 huruf.";
  if (!f.variant.trim()) e.variant = "Isi varian, contoh warna atau model.";
  if (f.level.trim().length < 2) e.level = "Isi jenjang, contoh SD atau Pramuka.";
  if (!f.size.trim()) e.size = "Isi ukuran, contoh 10, M atau All Size.";
  if (f.sku.trim().length < 2) e.sku = "Isi kode SKU, minimal 2 karakter.";
  if (!isEdit) {
    const stock = wholeNumber(f.stock, { required: true });
    if (stock) e.stock = stock;
  }
  const retail = wholeNumber(f.retail, { required: true, min: 1 });
  if (retail) e.retail = retail;
  const price = wholeNumber(f.price, { required: true, min: 1 });
  if (price) e.price = price;
  else if (!retail && Number(f.price) > Number(f.retail)) e.price = "Harga grosir tidak boleh lebih tinggi dari harga eceran.";
  const qty = wholeNumber(f.wholesaleQty, { required: true, min: 1 });
  if (qty) e.wholesaleQty = qty;
  return e;
}

/** Map a 400 from POST /products onto a field. */
function serverFieldErrors(message = "") {
  if (/duplikat|sudah terdaftar/i.test(message)) return { sku: "Kode SKU ini sudah dipakai. Gunakan kode lain." };
  if (/grosir tidak boleh/i.test(message)) return { price: "Harga grosir tidak boleh lebih tinggi dari harga eceran." };
  const field = message.match(/^"(\w+)"/)?.[1];
  const map = {
    sku_code: "sku",
    category: "category",
    variant_name: "variant",
    school_level: "level",
    size: "size",
    current_stock: "stock",
    retail_price: "retail",
    wholesale_price: "price",
    min_wholesale_qty: "wholesaleQty",
  };
  return map[field] ? { [map[field]]: "Periksa isian ini lalu coba lagi." } : null;
}

function Field({ id, label, hint, error, className, children }) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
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

/**
 * "Tambah / Edit produk" dialog. Each size is its own SKU in the backend.
 * - `preset` (a product group): adds a new size to that product.
 * - `editing` (a SKU item + group metadata): edits an existing size via PUT /products/:id.
 */
export default function ProductDialog({ open, preset, editing, nextSku, categories, levels, onClose, onSaved }) {
  const ref = useRef(null);
  const formRef = useRef(null);
  const uid = useId();
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(editing);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) {
      // Fresh form each time the dialog opens.
      setForm({
        ...blank,
        sku: nextSku ?? "",
        ...(preset && {
          category: preset.category,
          variant: preset.variant,
          level: preset.level,
          unit: preset.unit,
          retail: preset.skus.at(-1)?.retail != null ? String(preset.skus.at(-1).retail) : "",
          price: preset.skus.at(-1)?.price != null ? String(preset.skus.at(-1).price) : "",
          wholesaleQty: String(preset.skus[0]?.wholesaleQty ?? 11),
        }),
        ...(editing && {
          category: editing.category ?? "",
          variant: editing.variant ?? "",
          level: editing.level ?? "",
          size: editing.size ?? "",
          sku: editing.sku ?? "",
          unit: editing.unit ?? "pcs",
          stock: String(editing.stock ?? 0),
          retail: editing.retail != null ? String(editing.retail) : "",
          price: editing.price != null ? String(editing.price) : "",
          wholesaleQty: String(editing.wholesaleQty ?? 11),
        }),
      });
      setErrors({});
      setFormError("");
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, preset, editing, nextSku]);

  // Focus the first editable field once the form has its values.
  useEffect(() => {
    if (open) formRef.current?.querySelector("input:not([readonly]), select")?.focus();
  }, [open, preset, editing]);

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    // A field's error goes once it is edited; the rest stay until the next submit.
    setErrors((errs) => (errs[key] ? { ...errs, [key]: undefined } : errs));
  };

  async function submit(e) {
    e.preventDefault();
    const found = validate(form, isEdit);
    setErrors(found);
    setFormError("");
    if (Object.keys(found).length) {
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sku_code: form.sku.trim(),
        category: form.category.trim(),
        // Existing variants are stored in capitals; matching keeps sizes grouped under one product.
        variant_name: form.variant.trim().toUpperCase(),
        school_level: form.level.trim(),
        size: form.size.trim(),
        unit: form.unit,
        retail_price: Number(form.retail),
        wholesale_price: Number(form.price),
        min_wholesale_qty: Number(form.wholesaleQty),
      };
      const res = isEdit
        ? await api.put(`/products/${editing.id}`, payload)
        : await api.post("/products", { ...payload, current_stock: Number(form.stock) });
      onSaved(res.data.data, isEdit ? "edit" : "create");
    } catch (err) {
      const fieldErrors = err.response?.status === 400 ? serverFieldErrors(err.response.data?.message) : null;
      if (fieldErrors) {
        setErrors(fieldErrors);
        requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      } else {
        setFormError(err.response?.data?.message || "Produk belum tersimpan. Periksa koneksi ke server, lalu coba lagi.");
      }
    } finally {
      setSaving(false);
    }
  }

  const input = (key) => ({
    id: `${uid}-${key}`,
    value: form[key],
    onChange: set(key),
    "aria-invalid": errors[key] ? "true" : undefined,
    "aria-describedby": errors[key] ? `${uid}-${key}-error` : undefined,
    className: cx("input w-full text-fg", errors[key] && "!border-danger", preset && ["category", "variant", "level"].includes(key) && "bg-subtle text-fg-secondary"),
  });

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${uid}-judul`}
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      className="modal max-h-[calc(100dvh-2rem)] w-[min(560px,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface p-0 text-fg shadow-panel"
    >
      <form ref={formRef} noValidate onSubmit={submit}>
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="flex flex-1 flex-col gap-0.5">
            <h2 id={`${uid}-judul`} className="text-title font-semibold">
              {isEdit ? `Edit ukuran ${editing.size}` : preset ? "Tambah ukuran" : "Tambah produk"}
            </h2>
            <p className="text-body-sm text-fg-secondary">
              {isEdit
                ? `${editing.name ?? ""} · ${editing.sku}`
                : preset
                  ? preset.name
                  : "Setiap ukuran punya kode SKU sendiri. Tambahkan ukuran lain lewat menu produk."}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            disabled={saving}
            onClick={onClose}
            className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-md text-fg-secondary"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field id={`${uid}-category`} label="Jenis produk" error={errors.category}>
            <input {...input("category")} readOnly={!!preset} list={`${uid}-categories`} placeholder="Atasan Pendek" autoComplete="off" />
            <datalist id={`${uid}-categories`}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field id={`${uid}-variant`} label="Varian" error={errors.variant}>
            <input {...input("variant")} readOnly={!!preset} placeholder="Putih" autoComplete="off" />
          </Field>
          <Field id={`${uid}-level`} label="Jenjang" error={errors.level}>
            <input {...input("level")} readOnly={!!preset} list={`${uid}-levels`} placeholder="SD" autoComplete="off" />
            <datalist id={`${uid}-levels`}>
              {levels.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </Field>
          <Field id={`${uid}-size`} label="Ukuran" error={errors.size}>
            <input {...input("size")} placeholder="10" autoComplete="off" />
          </Field>
          <Field id={`${uid}-sku`} label="Kode SKU" hint={isEdit ? undefined : "Diisi otomatis dengan kode berikutnya."} error={errors.sku}>
            <input {...input("sku")} autoComplete="off" spellCheck={false} />
          </Field>
          <Field id={`${uid}-unit`} label="Satuan">
            <select {...input("unit")} className="input w-full text-fg">
              <option value="pcs">pcs</option>
              <option value="bks">bks (bungkus)</option>
            </select>
          </Field>
          {!isEdit && (
            <Field id={`${uid}-stock`} label="Stok awal" error={errors.stock}>
              <input {...input("stock")} type="number" inputMode="numeric" min="0" className={cx(input("stock").className, "tabular")} />
            </Field>
          )}
          <Field id={`${uid}-wholesaleQty`} label="Beli grosir mulai" hint="Jumlah per baris nota agar dapat harga grosir." error={errors.wholesaleQty}>
            <input {...input("wholesaleQty")} type="number" inputMode="numeric" min="1" className={cx(input("wholesaleQty").className, "tabular")} />
          </Field>
          <Field id={`${uid}-retail`} label="Harga eceran" hint="Dalam rupiah, tanpa titik." error={errors.retail}>
            <input {...input("retail")} type="number" inputMode="numeric" min="1" placeholder="80000" className={cx(input("retail").className, "tabular")} />
          </Field>
          <Field id={`${uid}-price`} label="Harga grosir" hint="Tidak lebih tinggi dari harga eceran." error={errors.price}>
            <input {...input("price")} type="number" inputMode="numeric" min="1" placeholder="57000" className={cx(input("price").className, "tabular")} />
          </Field>
          <p className="text-small text-fg-secondary sm:col-span-2">
            Stok minimum tidak diisi manual. Nilainya dihitung dari prediksi penjualan setiap kali prediksi dibuat; sampai saat itu dipakai 1 {form.unit}.
          </p>
        </div>

        {formError && (
          <p role="alert" className="appear mx-5 mb-4 rounded-md bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger">
            {formError}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2.5 border-t border-line bg-subtle px-5 py-3.5">
          <button type="button" className="btn-secondary disabled:opacity-45" disabled={saving} onClick={onClose}>
            Batal
          </button>
          <button type="submit" aria-busy={saving} className="btn-primary aria-busy:opacity-85">
            {saving ? (
              <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite]" />
            ) : (
              <Check size={16} aria-hidden />
            )}
            {saving ? "Menyimpan…" : isEdit ? "Simpan perubahan" : preset ? "Simpan ukuran" : "Simpan produk"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
