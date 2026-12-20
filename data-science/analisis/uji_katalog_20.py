"""Pemeriksaan 20 sampel SKU acak pada katalog 401 SKU handoff.

Mengecek kesesuaian data-science/handoff/products.csv terhadap aturan kolom,
kecocokan isi dengan ai-service/dataset/products.csv dan hasil/produk_dan_stok.csv,
serta memastikan teks produk bebas surel atau nomor telepon panjang.
Argumen opsional --katalog-asli dipakai untuk pengecekan ukuran privat lokal tanpa
menyalin harga mentah atau nama foto toko ke CSV bukti publik.
"""
from __future__ import annotations

import argparse
import os
import re
from pathlib import Path
import pandas as pd

if not __debug__:
    raise RuntimeError("Jalankan tanpa -O agar seluruh assert validasi aktif.")

BASE = Path(__file__).resolve().parent
HANDOFF = BASE.parent / "handoff"
HASIL = BASE / "hasil"
BUKTI = BASE / "bukti"
AI_DATASET = BASE.parents[1] / "ai-service" / "dataset"
SEED = 20261216
SKU_RE = re.compile(r"^SKU-\d{4}$")
CONTACT_RE = re.compile(r"@|\d{8,}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Pemeriksaan 20 sampel katalog 401 SKU.")
    parser.add_argument(
        "--katalog-asli",
        default=os.environ.get("DS_KATALOG_ASLI", ""),
        help="Opsional: jalur lokal katalog_harga_2026.csv untuk pemeriksaan kecocokan ukuran privat.",
    )
    args = parser.parse_args()

    handoff = pd.read_csv(HANDOFF / "products.csv", keep_default_na=False)
    policy = pd.read_csv(HASIL / "produk_dan_stok.csv", keep_default_na=False).set_index("sku_code")
    ai_path = AI_DATASET / "products.csv"
    ai_df = pd.read_csv(ai_path, keep_default_na=False).set_index("sku_code") if ai_path.exists() else None

    raw_sizes: set[str] | None = None
    if args.katalog_asli and Path(args.katalog_asli).exists():
        raw_df = pd.read_csv(args.katalog_asli, keep_default_na=False)
        if "ukuran" in raw_df.columns:
            raw_sizes = set(raw_df["ukuran"].astype(str).str.strip().str.upper())

    # Ambil 20 sampel acak dengan benih tetap: 18 pakaian (pcs) dan 2 atribut (bks)
    bks_sample = handoff[handoff["unit"] == "bks"].sample(n=2, random_state=SEED)
    pcs_sample = handoff[handoff["unit"] == "pcs"].sample(n=18, random_state=SEED)
    sample = pd.concat([pcs_sample, bks_sample], ignore_index=True).sort_values("sku_code").reset_index(drop=True)
    assert len(sample) == 20, f"Harusnya 20 baris sampel, dapat {len(sample)}"

    rows = []
    for idx, r in enumerate(sample.itertuples(index=False), start=1):
        sku = str(r.sku_code)
        unit = str(r.unit)
        size = str(r.size).strip()
        retail = int(r.retail_price)
        wholesale = int(r.wholesale_price)
        min_wh = int(r.min_wholesale_qty)
        stock = int(r.current_stock)

        assert SKU_RE.match(sku), f"Format SKU salah: {sku}"
        assert unit in ("pcs", "bks"), f"Satuan tidak valid: {unit}"
        assert size != "", f"Ukuran kosong pada {sku}"
        assert retail > 0 and wholesale > 0 and wholesale <= retail, f"Harga tidak valid pada {sku}"
        assert min_wh >= 1 and stock >= 0, f"Ambang grosir/stok tidak valid pada {sku}"
        assert not CONTACT_RE.search(f"{r.full_name} {r.variant_name}"), f"Teks produk memuat pola kontak pada {sku}"

        pol = policy.loc[sku]
        min_stock = int(pol["min_stock"])
        order_up_to = int(pol["order_up_to"])
        assert min_stock >= 1 and order_up_to >= min_stock, f"Batas stok tidak konsisten pada {sku}"

        ai_match = "N/A"
        if ai_df is not None:
            ai_row = ai_df.loc[sku]
            cols = [
                "category", "variant_name", "full_name", "school_level", "size",
                "unit", "current_stock", "retail_price", "wholesale_price", "min_wholesale_qty",
            ]
            exact = all(str(getattr(r, c)) == str(ai_row[c]) for c in cols)
            assert exact, f"Ketidakcocokan handoff vs ai-service pada {sku}"
            ai_match = "Cocok 100%"

        if raw_sizes is not None:
            size_norm = size.upper()
            raw_note = (
                "Ukuran ada di katalog toko privat"
                if (size_norm in raw_sizes or size_norm == "ALL SIZE")
                else "Label ukuran kalibrasi aplikasi"
            )
            acuan = "handoff vs ai-service, produk_dan_stok, & cek ukuran katalog privat (harga mentah tidak dipublikasikan)"
        else:
            raw_note = "Sampel ini hanya memeriksa berkas proyek. Katalog asli disimpan terpisah."
            acuan = "handoff/products.csv vs ai-service/dataset/products.csv & hasil/produk_dan_stok.csv"

        rows.append(
            {
                "no_sampel": idx,
                "sku_code": sku,
                "category": r.category,
                "school_level": r.school_level,
                "size": size,
                "unit": unit,
                "retail_price_rp": retail,
                "wholesale_price_rp": wholesale,
                "current_stock": stock,
                "min_stock": min_stock,
                "cek_format_harga_stok": "Lulus",
                "cek_tanpa_kontak": "Lulus",
                "cocok_ai_dataset": ai_match,
                "acuan_perbandingan": acuan,
                "catatan_sumber": raw_note,
                "hasil": "Lulus",
            }
        )

    out = pd.DataFrame(rows)
    BUKTI.mkdir(exist_ok=True)
    out_path = BUKTI / "uji_katalog_20.csv"
    out.to_csv(out_path, index=False)
    print(f"LULUS: {len(out)}/20 sampel SKU katalog cocok (18 pcs, 2 bks), disimpan di {out_path.name}")


if __name__ == "__main__":
    main()
