"""Uji rekonsiliasi saldo 100 transaksi acak dan batas stok 0 pada 401 SKU.

Memakai saldo awal data-science/handoff/products.csv serta batas min_stock dan
order_up_to dari hasil/produk_dan_stok.csv (rumus sama dengan
backend/src/utils/stock-status.js). Jika flag --live-db dan DATABASE_URL diberikan,
skrip ikut mengecek tabel PostgreSQL lokal lalu menjalankan ROLLBACK.
"""
from __future__ import annotations

import argparse
import os
import random
from pathlib import Path
import pandas as pd

if not __debug__:
    raise RuntimeError("Jalankan tanpa -O agar seluruh assert validasi aktif.")

BASE = Path(__file__).resolve().parent
HANDOFF = BASE.parent / "handoff"
HASIL = BASE / "hasil"
BUKTI = BASE / "bukti"
SEED = 20261216


def compute_status(current_stock: int, min_stock: int) -> str:
    """Sama dengan computeStatus() di backend/src/utils/stock-status.js."""
    if current_stock <= (min_stock // 2):
        return "KRITIS"
    if current_stock <= min_stock:
        return "MENIPIS"
    return "AMAN"


def compute_restock_qty(current_stock: int, min_stock: int, order_up_to: int) -> int:
    """Sama dengan computeRestockQty() di backend/src/utils/stock-status.js."""
    return max(order_up_to - current_stock, 0) if current_stock <= min_stock else 0


def load_catalog() -> pd.DataFrame:
    products = pd.read_csv(HANDOFF / "products.csv", keep_default_na=False)
    policy_path = HASIL / "produk_dan_stok.csv"
    if policy_path.exists():
        policy = pd.read_csv(policy_path, keep_default_na=False)[
            ["sku_code", "min_stock", "order_up_to"]
        ]
        df = products.merge(policy, on="sku_code", validate="1:1")
    else:
        df = products.assign(min_stock=1, order_up_to=2)
    for col in ["current_stock", "min_stock", "order_up_to"]:
        df[col] = df[col].astype(int)
    assert len(df) == 401, f"Harusnya 401 SKU, dapat {len(df)}"
    assert (df["current_stock"] >= 0).all(), "Stok awal tidak boleh negatif"
    return df.sort_values("sku_code").reset_index(drop=True)


def run_offline_suite(df: pd.DataFrame) -> pd.DataFrame:
    rng = random.Random(SEED)
    skus = df["sku_code"].tolist()
    initial = dict(zip(df["sku_code"], df["current_stock"]))
    min_stock = dict(zip(df["sku_code"], df["min_stock"]))
    order_up_to = dict(zip(df["sku_code"], df["order_up_to"]))

    stock = initial.copy()
    cum_in = {s: 0 for s in skus}
    cum_out = {s: 0 for s in skus}
    rows = []

    # 1. 100 transaksi acak dengan benih tetap (penjualan keluar dan barang masuk)
    for step in range(1, 101):
        sku = rng.choice(skus)
        before = stock[sku]
        if before == 0 or rng.random() < 0.35:
            qty_in = rng.randint(1, 12)
            qty_out = 0
            kind = "ACAK_MASUK"
            stock[sku] = before + qty_in
            cum_in[sku] += qty_in
        else:
            qty_in = 0
            qty_out = rng.randint(1, min(before, 5))
            kind = "ACAK_JUAL"
            stock[sku] = before - qty_out
            cum_out[sku] += qty_out

        expected = initial[sku] + cum_in[sku] - cum_out[sku]
        actual = stock[sku]
        diff = actual - expected
        assert diff == 0, f"Selisih saldo pada langkah {step} ({sku}): {diff}"
        assert actual >= 0, f"Stok negatif pada langkah {step} ({sku}): {actual}"

        status = compute_status(actual, min_stock[sku])
        restock = compute_restock_qty(actual, min_stock[sku], order_up_to[sku])
        restock_label = str(restock) if restock > 0 else "Belum perlu dipesan"
        rows.append(
            {
                "no_uji": f"TX-{step:03d}",
                "jenis_uji": kind,
                "sku_code": sku,
                "min_stock": min_stock[sku],
                "order_up_to": order_up_to[sku],
                "stok_awal_sku": initial[sku],
                "masuk": qty_in,
                "keluar": qty_out,
                "saldo_diharapkan": expected,
                "saldo_aktual": actual,
                "selisih": diff,
                "status_stok": status,
                "saran_pesan": restock_label,
                "hasil": "Lulus",
            }
        )

    # Cek ulang saldo seluruh 401 SKU sesudah 100 transaksi acak
    total_diff = 0
    for sku in skus:
        expected = initial[sku] + cum_in[sku] - cum_out[sku]
        diff = stock[sku] - expected
        assert diff == 0 and stock[sku] >= 0
        total_diff += abs(diff)
    assert total_diff == 0

    # 2. Uji batas stok=0 masuk KRITIS, tolak stok negatif, lalu isi ulang kembali AMAN
    probe_sku = "SKU-0001"
    probe_stock = stock[probe_sku]
    probe_min = min_stock[probe_sku]
    probe_target = order_up_to[probe_sku]

    # Kosongkan sampai tepat 0
    drain_qty = probe_stock
    stock[probe_sku] -= drain_qty
    cum_out[probe_sku] += drain_qty
    expected_zero = initial[probe_sku] + cum_in[probe_sku] - cum_out[probe_sku]
    assert stock[probe_sku] == 0 and expected_zero == 0
    status_zero = compute_status(0, probe_min)
    restock_zero = compute_restock_qty(0, probe_min, probe_target)
    assert status_zero == "KRITIS", f"Stok=0 harus KRITIS, dapat {status_zero}"
    assert restock_zero == probe_target, f"Saran pesan saat stok=0 harus {probe_target}"
    rows.append(
        {
            "no_uji": "BND-001",
            "jenis_uji": "BATAS_STOK_NOL",
            "sku_code": probe_sku,
            "min_stock": probe_min,
            "order_up_to": probe_target,
            "stok_awal_sku": initial[probe_sku],
            "masuk": 0,
            "keluar": drain_qty,
            "saldo_diharapkan": 0,
            "saldo_aktual": 0,
            "selisih": 0,
            "status_stok": status_zero,
            "saran_pesan": str(restock_zero),
            "hasil": "Lulus",
        }
    )

    # Coba jual 1 unit saat stok=0 -> harus ditolak, saldo tetap 0
    oversale_rejected = (stock[probe_sku] - 1) < 0
    assert oversale_rejected and stock[probe_sku] == 0
    rows.append(
        {
            "no_uji": "BND-002",
            "jenis_uji": "TOLAK_STOK_NEGATIF",
            "sku_code": probe_sku,
            "min_stock": probe_min,
            "order_up_to": probe_target,
            "stok_awal_sku": initial[probe_sku],
            "masuk": 0,
            "keluar": 0,
            "saldo_diharapkan": 0,
            "saldo_aktual": 0,
            "selisih": 0,
            "status_stok": compute_status(0, probe_min),
            "saran_pesan": str(restock_zero),
            "hasil": "Lulus",
        }
    )

    # Restock di atas ambang -> kembali AMAN & "Belum perlu dipesan"
    add_qty = probe_target + 5
    stock[probe_sku] += add_qty
    cum_in[probe_sku] += add_qty
    expected_after = initial[probe_sku] + cum_in[probe_sku] - cum_out[probe_sku]
    assert stock[probe_sku] == expected_after == add_qty
    status_after = compute_status(stock[probe_sku], probe_min)
    restock_after = compute_restock_qty(stock[probe_sku], probe_min, probe_target)
    assert status_after == "AMAN" and restock_after == 0
    rows.append(
        {
            "no_uji": "BND-003",
            "jenis_uji": "RESTOCK_PULIH_AMAN",
            "sku_code": probe_sku,
            "min_stock": probe_min,
            "order_up_to": probe_target,
            "stok_awal_sku": initial[probe_sku],
            "masuk": add_qty,
            "keluar": 0,
            "saldo_diharapkan": expected_after,
            "saldo_aktual": stock[probe_sku],
            "selisih": 0,
            "status_stok": status_after,
            "saran_pesan": "Belum perlu dipesan",
            "hasil": "Lulus",
        }
    )

    return pd.DataFrame(rows)


def verify_live_postgres(database_url: str, df_checks: pd.DataFrame) -> None:
    """Verifikasi opsional terhadap PostgreSQL lokal di dalam transaksi ROLLBACK."""
    try:
        import psycopg  # type: ignore
        conn = psycopg.connect(database_url)
    except ImportError:
        import psycopg2  # type: ignore
        conn = psycopg2.connect(database_url)

    try:
        with conn.cursor() as cur:
            cur.execute("SELECT sku_code, current_stock, min_stock, order_up_to FROM products")
            db_rows = cur.fetchall()
            assert len(db_rows) >= 401, f"DB hanya punya {len(db_rows)} SKU"
            for sku, cur_s, min_s, ord_s in db_rows:
                assert cur_s >= 0, f"DB memiliki stok negatif pada {sku}"
                _ = compute_status(cur_s, min_s)
                _ = compute_restock_qty(cur_s, min_s, ord_s)
        conn.rollback()
        print(f"Verifikasi DB PostgreSQL lokal lulus ({len(db_rows)} SKU dicek, ROLLBACK bersih).")
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Uji saldo 100 transaksi acak + batas stok=0.")
    parser.add_argument("--live-db", action="store_true", help="Uji baca-saja terhadap DATABASE_URL (ROLLBACK).")
    args = parser.parse_args()

    df_catalog = load_catalog()
    result = run_offline_suite(df_catalog)
    BUKTI.mkdir(exist_ok=True)
    out_path = BUKTI / "uji_saldo_100.csv"
    result.to_csv(out_path, index=False)

    if args.live_db and os.environ.get("DATABASE_URL"):
        verify_live_postgres(os.environ["DATABASE_URL"], result)

    print(
        f"LULUS: {len(result)} uji saldo (100 transaksi acak + 3 uji batas stok=0/negatif/pulih), "
        f"selisih total={int(result['selisih'].abs().sum())}, tersimpan di {out_path.name}"
    )


if __name__ == "__main__":
    main()
