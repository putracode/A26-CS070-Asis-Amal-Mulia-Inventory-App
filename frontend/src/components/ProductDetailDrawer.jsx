import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { LoaderCircle, PackagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import api from "../services/api";
import { Badge } from "./ui";
import StockMeter from "./StockMeter";
import { cx, statusTone, td, th } from "../lib/ui-helpers";
import { alertLabel, formatNumber, formatRupiah, priceRange } from "../lib/inventory";
import useMediaQuery from "../lib/use-media-query";

/**
 * Centered modal for a grouped product: shows every size variant in a clean
 * scannable table with stock, min-stock, retail & wholesale prices, and Edit / Delete.
 */
export default function ProductDetailDrawer({ product, isOwner, onClose, onAddSize, onEditSku, onDeleted }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (product && !dialog.open) dialog.showModal();
    if (!product && dialog.open) dialog.close();
  }, [product]);

  async function handleDelete(sku) {
    if (deletingId) return;
    setDeletingId(sku.id);
    try {
      await api.delete(`/products/${sku.id}`);
      setConfirmTarget(null);
      toast.success(`${product.name} ukuran ${sku.size} dihapus.`);
      onDeleted(sku.id);
    } catch (err) {
      const msg = err.response?.data?.message;
      toast.error(
        msg && !/foreign key|violates/i.test(msg)
          ? msg
          : "Ukuran ini sudah memiliki riwayat transaksi atau mutasi stok sehingga tidak dapat dihapus.",
      );
      setConfirmTarget(null);
    } finally {
      setDeletingId(null);
    }
  }

  function renderActions(s, confirming, busy) {
    if (confirming) {
      return (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmTarget(null)}
            className="min-h-[32px] rounded-md border border-line bg-surface px-2.5 py-1 text-caption font-medium text-fg"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDelete(s)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-danger px-2.5 py-1 text-caption font-semibold text-white"
          >
            {busy && <LoaderCircle size={12} aria-hidden className="animate-spin" />}
            Hapus
          </button>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => onEditSku(product, s)}
          aria-label={`Edit ukuran ${s.size}`}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-small font-medium text-fg hover:bg-subtle"
        >
          <Pencil size={13} aria-hidden />
          Edit
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => setConfirmTarget({ key: product.key, id: s.id })}
            aria-label={`Hapus ukuran ${s.size}`}
            className="inline-flex min-h-[34px] items-center justify-center rounded-md border border-line bg-surface px-2.5 py-1 text-small font-medium text-danger hover:bg-danger-bg"
          >
            <Trash2 size={13} aria-hidden />
          </button>
        )}
      </div>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!deletingId) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !deletingId) onClose();
      }}
      className="modal m-auto max-h-[calc(100dvh-2rem)] w-[min(780px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface p-0 text-fg shadow-panel"
    >
      {product && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-start gap-3 border-b border-line px-4 py-4 sm:px-6">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{product.level}</Badge>
                <Badge>{product.category}</Badge>
                <Badge tone={statusTone[product.status]}>{alertLabel[product.status]}</Badge>
              </div>
              <h2 id={titleId} className="text-heading font-bold text-fg">
                {product.name}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Tutup detail produk"
              disabled={Boolean(deletingId)}
              onClick={onClose}
              className="grid size-10 shrink-0 place-items-center rounded-md text-fg-secondary hover:bg-muted hover:text-fg"
            >
              <X size={18} aria-hidden />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-subtle px-4 py-3 sm:px-6">
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-small">
              <div>
                <dt className="text-caption text-fg-secondary">Total stok</dt>
                <dd className="tabular font-semibold text-fg">
                  {formatNumber(product.total)} {product.unit}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-fg-secondary">Jumlah varian</dt>
                <dd className="tabular font-semibold text-fg">{product.skus.length} ukuran</dd>
              </div>
              <div>
                <dt className="text-caption text-fg-secondary">Harga eceran</dt>
                <dd className="tabular font-semibold text-fg">{priceRange(product.retailMin, product.retailMax)}</dd>
              </div>
              <div>
                <dt className="text-caption text-fg-secondary">Harga grosir</dt>
                <dd className="tabular font-semibold text-fg">
                  {priceRange(product.priceMin, product.priceMax)}
                  {product.wholesaleQty ? ` (≥${product.wholesaleQty} ${product.unit})` : ""}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/stok-masuk?produk=${encodeURIComponent(product.key)}`}
                className="btn-secondary min-h-[38px] py-1.5 text-body-sm"
              >
                <PackagePlus size={15} aria-hidden />
                Catat stok masuk
              </Link>
              <button
                type="button"
                onClick={() => onAddSize(product)}
                className="btn-primary min-h-[38px] py-1.5 text-body-sm"
              >
                <Plus size={15} aria-hidden />
                Tambah ukuran
              </button>
            </div>
          </div>

          {isDesktop ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <table className="w-full border-collapse text-body-sm">
                <thead className="sticky top-0 z-10 bg-subtle">
                  <tr>
                    <th scope="col" className={cx(th, "pl-6")}>Ukuran &amp; SKU</th>
                    <th scope="col" className={th}>Stok &amp; status</th>
                    <th scope="col" className={cx(th, "text-right")}>Eceran</th>
                    <th scope="col" className={cx(th, "text-right")}>Grosir</th>
                    <th scope="col" className={cx(th, "pr-6 text-right")}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {product.skus.map((s) => {
                    const confirming = confirmTarget?.key === product.key && confirmTarget?.id === s.id;
                    const busy = deletingId === s.id;
                    return (
                      <tr key={s.id} className="border-t border-line">
                        <td className={cx(td, "pl-6 align-top")}>
                          <span className="font-semibold text-fg">Uk. {s.size}</span>
                          <span className="block font-mono text-caption text-fg-secondary">{s.sku}</span>
                        </td>
                        <td className={cx(td, "align-top")}>
                          <StockMeter current={s.stock} min={s.min} status={s.status} unit={product.unit} className="w-[138px]" />
                          <Badge tone={statusTone[s.status]} className="mt-1.5">{alertLabel[s.status]}</Badge>
                        </td>
                        <td className={cx(td, "tabular whitespace-nowrap text-right align-top font-medium text-fg")}>
                          {formatRupiah(s.retail)}
                        </td>
                        <td className={cx(td, "tabular whitespace-nowrap text-right align-top text-fg-secondary")}>
                          {formatRupiah(s.price)}
                        </td>
                        <td className={cx(td, "pr-6 text-right align-top")}>
                          {renderActions(s, confirming, busy)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
              <ul className="flex flex-col gap-3" aria-label="Daftar ukuran dan stok">
                {product.skus.map((s) => {
                  const confirming = confirmTarget?.key === product.key && confirmTarget?.id === s.id;
                  const busy = deletingId === s.id;
                  return (
                    <li key={s.id} className="rounded-xl border border-line bg-subtle/50 p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-body font-semibold text-fg">Uk. {s.size}</p>
                          <p className="font-mono text-caption text-fg-secondary">{s.sku}</p>
                        </div>
                        <Badge tone={statusTone[s.status]}>{alertLabel[s.status]}</Badge>
                      </div>
                      <div className="mt-3 rounded-lg border border-line bg-surface p-3">
                        <StockMeter current={s.stock} min={s.min} status={s.status} unit={product.unit} />
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-2 text-small">
                        <div className="rounded-lg border border-line bg-surface px-3 py-2">
                          <dt className="text-caption text-fg-secondary">Harga eceran</dt>
                          <dd className="tabular font-semibold text-fg">{formatRupiah(s.retail)}</dd>
                        </div>
                        <div className="rounded-lg border border-line bg-surface px-3 py-2">
                          <dt className="text-caption text-fg-secondary">Harga grosir</dt>
                          <dd className="tabular text-fg-secondary">{formatRupiah(s.price)}</dd>
                        </div>
                      </dl>
                      <div className="mt-3 flex items-center justify-end border-t border-line pt-3">
                        {renderActions(s, confirming, busy)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
