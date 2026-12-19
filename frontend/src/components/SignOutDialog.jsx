import { useEffect, useRef } from "react";
import { LoaderCircle, LogOut } from "lucide-react";

/**
 * "Keluar dari akun?" confirmation (design "Animasi · Keluar Akun", frames 5–6).
 * A modal <dialog>: focus starts on Batal and stays inside. While signing out
 * the confirm button spins and Batal / Escape are disabled.
 */
export default function SignOutDialog({ open, busy, onCancel, onConfirm }) {
  const ref = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="keluar-judul"
      aria-describedby="keluar-isi"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="modal m-auto w-[min(400px,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      <div className="flex flex-col gap-5 p-6">
        <span aria-hidden className="grid size-11 place-items-center rounded-full bg-danger-bg text-danger">
          <LogOut size={20} />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 id="keluar-judul" className="text-title font-bold">
            Keluar dari akun?
          </h2>
          <p id="keluar-isi" className="text-body-sm text-fg-secondary">
            Anda perlu masuk lagi untuk mencatat stok dan penjualan. Transaksi yang sudah disimpan tetap aman.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel} className="btn-secondary disabled:opacity-45">
            Batal
          </button>
          <button type="button" aria-busy={busy} onClick={onConfirm} className="btn bg-danger text-fg-on-brand aria-busy:opacity-85">
            {busy ? (
              <LoaderCircle size={16} aria-hidden className="animate-[spin_800ms_linear_infinite] motion-reduce:animate-none" />
            ) : (
              <LogOut size={16} aria-hidden />
            )}
            {busy ? "Keluar…" : "Ya, keluar"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
