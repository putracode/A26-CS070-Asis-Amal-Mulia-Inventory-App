"""Dasbor Analisis Data Science (Streamlit) · A26-CS070 Asis Amal Mulia.

- Membaca PostgreSQL langsung (DATABASE_URL / st.secrets["DATABASE_URL"]) dengan
  simpanan cadangan di disk dan sesi beserta jam sinkronisasi terakhir saat koneksi putus.
- Memakai berkas CSV lokal (data-science/handoff/*.csv dan produk_dan_stok.csv)
  bila DATABASE_URL belum diatur.
- Memisahkan satuan `pcs` (potong pakaian) dan `bks` (bungkus atribut).
- Tidak memuat catatan kasir maupun kode pelanggan mentah.
- Memberi penanda DATA SINTETIS / SIMULASI pada tampilan utama.
- Menampilkan "Belum perlu dipesan" saat usulan tambah <= 0 serta kelompok
  kecepatan laku ABC (Cepat, Sedang, Lambat).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import gzip
import hashlib
import html
import importlib
import json
import os
from pathlib import Path
import re
import tempfile
from typing import Any

import altair as alt
import pandas as pd
import streamlit as st

# ---------------------------------------------------------------------------
# Konstanta jalur & format
# ---------------------------------------------------------------------------
APP_DIR = Path(__file__).resolve().parent
DS_DIR = APP_DIR.parent
REPO_ROOT = DS_DIR.parent

HANDOFF_DIR = DS_DIR / "handoff"
DS_RISK_JSON = HANDOFF_DIR / "ds_stockout_risk_predictions.json"
PRODUCT_STOCK_CSV = DS_DIR / "analisis" / "hasil" / "produk_dan_stok.csv"
STOCK_PRED_CSV = DS_DIR / "analisis" / "bukti" / "stok_prediksi.csv"
EVAL_SUMMARY_JSON = (
    REPO_ROOT / "ai-service" / "forecasting" / "models" / "evaluation_summary.json"
)
DEFAULT_CACHE_DIR = Path(tempfile.gettempdir()) / "asis_amal_mulia_ds_cache"

WIB = timezone(timedelta(hours=7))
DEFAULT_START = date(2026, 5, 1)
DEFAULT_END = date(2026, 10, 31)

MONTH_NAMES_ID = {
    1: "Jan",
    2: "Feb",
    3: "Mar",
    4: "Apr",
    5: "Mei",
    6: "Jun",
    7: "Jul",
    8: "Agu",
    9: "Sep",
    10: "Okt",
    11: "Nov",
    12: "Des",
}

SEGMENT_LABELS = {
    "UMUM": "Pembeli Umum (UMUM)",
    "PG": "Mitra Grosir (PG)",
    "SEK": "Instansi Sekolah (SEK)",
    "LAIN": "Mitra Lain",
}

STATUS_ORDER = {"KRITIS": 0, "MENIPIS": 1, "AMAN": 2}
ABC_ORDER = {"Cepat": 0, "Sedang": 1, "Lambat": 2}
RISK_ORDER = {"TINGGI": 0, "SEDANG": 1, "RENDAH": 2}
RISK_ACTIONS = {
    "TINGGI": "Prioritas jahit segera (stok tipis / peluang permintaan 4 minggu tinggi)",
    "SEDANG": "Pantau & siapkan bahan jahit 4 minggu ke depan",
    "RENDAH": "Stok mencukupi; belum perlu dijahit",
}

NOT_NEEDED_TEXT = "Belum perlu dipesan"
EMPTY_DATA_TEXT = (
    "Belum ada data penjualan untuk periode dan filter yang dipilih. "
    "Coba ubah rentang tanggal, jenjang, jenis produk, atau filter lainnya."
)
INVALID_DATE_TEXT = (
    "Tanggal tidak valid: tanggal mulai tidak boleh lebih besar dari tanggal akhir. "
    "Pastikan tanggal akhir sama atau sesudah tanggal mulai."
)

# ---------------------------------------------------------------------------
# Fungsi format dan perhitungan (angkanya sama dengan olah.py dan backend)
# ---------------------------------------------------------------------------


def format_id_int(value: int | float) -> str:
    """Format bilangan bulat dengan pemisah ribuan titik ala Indonesia."""
    return f"{int(round(value)):,}".replace(",", ".")


def format_id_pct(value: float, decimals: int = 1) -> str:
    """Format persentase dengan koma desimal ala Indonesia."""
    return f"{value:.{decimals}f}%".replace(".", ",")


def format_wib_timestamp(dt: datetime) -> str:
    """Format datetime ke string WIB ramah baca (contoh: 16 Des 2026, 20:45 WIB)."""
    local_dt = dt.astimezone(WIB)
    month_name = MONTH_NAMES_ID[local_dt.month]
    return (
        f"{local_dt.day:02d} {month_name} {local_dt.year}, "
        f"{local_dt.hour:02d}:{local_dt.minute:02d} WIB"
    )


def format_month_id(ym: str) -> str:
    """Ubah YYYY-MM menjadi label bulan ringkas Bahasa Indonesia (contoh: Jul 2026)."""
    try:
        year_str, month_str = ym.split("-")
        return f"{MONTH_NAMES_ID[int(month_str)]} {year_str}"
    except Exception:
        return ym


def unit_label_long(unit: str) -> str:
    return "potong" if unit == "pcs" else "bungkus"


def compute_stock_status(current_stock: int, min_stock: int) -> str:
    """Aturan 3 tingkat status stok sesuai backend/src/utils/stock-status.js dan olah.py."""
    stock = int(current_stock)
    minimum = int(min_stock)
    if stock <= (minimum // 2):
        return "KRITIS"
    if stock <= minimum:
        return "MENIPIS"
    return "AMAN"


def compute_ds_risk_level(
    current_stock: int, min_stock: int, demand_prob_4w: float
) -> tuple[str, str]:
    """Aturan tingkat risiko operasional DS bersama (identik dengan model_prediksi.py & backend)."""
    cs = int(current_stock)
    ms = int(min_stock)
    p = round(float(demand_prob_4w), 4)
    if (
        (cs <= (ms // 2))
        or (cs <= ms and p >= 0.35)
        or (p >= 0.65 and cs <= ms + 2)
    ):
        lvl = "TINGGI"
    elif (cs <= ms) or (p >= 0.40):
        lvl = "SEDANG"
    else:
        lvl = "RENDAH"
    return lvl, RISK_ACTIONS[lvl]


def compute_recommended_restock_qty(
    current_stock: int, min_stock: int, order_up_to: int
) -> int:
    """Hitung jumlah tambahan sesuai backend/src/utils/stock-status.js dan olah.py."""
    stock = int(current_stock)
    minimum = int(min_stock)
    target = int(order_up_to)
    if stock <= minimum:
        return max(0, target - stock)
    return 0


def format_restock_label(qty: int | float, unit: str) -> str:
    """Format kolom Usulan Tambah: nilai <= 0 selalu ditulis 'Belum perlu dipesan'."""
    q = int(round(qty))
    if q <= 0:
        return NOT_NEEDED_TEXT
    return f"+{format_id_int(q)} {unit}"


def customer_code_to_segment(code: str) -> str:
    """Kelompokkan kode pelanggan menjadi segmen umum (UMUM, PG, SEK, LAIN)."""
    raw = str(code or "").strip().upper()
    if raw == "UMUM" or raw == "":
        return "UMUM"
    if raw.startswith("PG"):
        return "PG"
    if raw.startswith("SEK"):
        return "SEK"
    return "LAIN"


def sanitize_db_error(exc: Exception) -> str:
    """Ubah galat DB menjadi pesan Indonesia yang aman tanpa membocorkan kredensial."""
    msg = str(exc)
    lowered = msg.lower()
    if isinstance(exc, ImportError) or "no module named" in lowered or "psycopg" in lowered and "driver" in lowered:
        return "Driver PostgreSQL (psycopg) belum terpasang di lingkungan Python ini."
    if "timeout" in lowered or "timed out" in lowered:
        return "Waktu koneksi ke server PostgreSQL habis (timeout)."
    if "could not translate host name" in lowered or "name or service not known" in lowered or "getaddrinfo" in lowered:
        return "Alamat host PostgreSQL tidak ditemukan atau sedang tidak dapat dijangkau."
    if "connection refused" in lowered or "failed to connect" in lowered or "could not connect" in lowered:
        return "Server PostgreSQL menolak koneksi atau sedang tidak aktif."
    if "authentication" in lowered or "password" in lowered:
        return "Autentikasi database gagal. Periksa konfigurasi kredensial DATABASE_URL."
    if "does not exist" in lowered or "relation" in lowered:
        return "Tabel atau skema PostgreSQL belum lengkap (periksa migrasi backend)."
    # Hapus potensi URL/kredensial bila ada galat tak terduga
    cleaned = re.sub(r"postgres(?:ql)?://\S+", "[DATABASE_URL]", msg, flags=re.IGNORECASE)
    cleaned = re.sub(r"password=\S+", "password=***", cleaned, flags=re.IGNORECASE)
    return f"Gagal membaca database PostgreSQL ({type(exc).__name__}: {cleaned[:140]})."


def compute_abc_velocity(
    products_df: pd.DataFrame, period_items_df: pd.DataFrame
) -> pd.DataFrame:
    """Hitung penjualan periode dan kelompok ABC Cepat/Sedang/Lambat per satuan.

    Hitungannya sama dengan data-science/analisis/olah.py baris 97-100:
    - Urutkan per unit berdasarkan (unit ASC, terjual DESC, sku_code ASC).
    - prior = (cumsum(terjual) - terjual) / total_terjual_unit.
    - [-1, 0.7) -> Cepat, [0.7, 0.9) -> Sedang, [0.9, 1.1) -> Lambat.
    - Bila total terjual suatu satuan pada periode terpilih = 0, semua SKU satuan itu -> Lambat.
    """
    df = products_df.copy()
    if len(period_items_df) > 0:
        sold_map = period_items_df.groupby("sku_code")["quantity"].sum()
        df["terjual"] = df["sku_code"].map(sold_map).fillna(0).astype(int)
    else:
        df["terjual"] = 0

    df = df.sort_values(
        ["unit", "terjual", "sku_code"], ascending=[True, False, True]
    ).reset_index(drop=True)

    kelompok_values = pd.Series("Lambat", index=df.index, dtype="object")
    for unit_val, idx in df.groupby("unit").groups.items():
        sub = df.loc[idx]
        total_sold = int(sub["terjual"].sum())
        if total_sold <= 0:
            kelompok_values.loc[idx] = "Lambat"
            continue
        prior = (sub["terjual"].cumsum() - sub["terjual"]) / float(total_sold)
        bins = pd.cut(
            prior,
            bins=[-1.0, 0.7, 0.9, 1.1],
            labels=["Cepat", "Sedang", "Lambat"],
            right=False,
        )
        kelompok_values.loc[idx] = bins.astype(str)

    df["kelompok"] = kelompok_values
    return df


# ---------------------------------------------------------------------------
# Pembacaan data PostgreSQL, simpanan cadangan lokal, dan CSV bawaan
# ---------------------------------------------------------------------------


@dataclass
class DataBundle:
    products: pd.DataFrame
    items: pd.DataFrame
    source_mode: str  # live_postgres | cached_db_fallback | csv_fallback_on_db_error | bundled_csv
    synced_at_wib: str
    synced_at_iso: str
    is_fallback: bool
    fallback_reason: str | None
    forecast_start_date: str | None
    eval_summary: dict[str, Any] | None


def get_configured_database_url(explicit_url: str | None = None) -> str | None:
    """Ambil DATABASE_URL dari argumen eksplisit, env var, st.secrets, atau DS_LOCAL_URL."""
    if explicit_url is not None:
        cleaned = explicit_url.strip()
        return cleaned or None

    env_url = os.environ.get("DATABASE_URL", "").strip()
    if env_url:
        return env_url

    try:
        secret_url = st.secrets.get("DATABASE_URL", "")
        if isinstance(secret_url, str) and secret_url.strip():
            return secret_url.strip()
    except Exception:
        pass

    local_url = os.environ.get("DS_LOCAL_URL", "").strip()
    if local_url:
        return local_url

    return None


def load_evaluation_summary() -> dict[str, Any] | None:
    """Baca ringkasan akurasi model AI bila berkas tersedia."""
    if not EVAL_SUMMARY_JSON.exists():
        return None
    try:
        return json.loads(EVAL_SUMMARY_JSON.read_text(encoding="utf-8"))
    except Exception:
        return None


def load_ds_risk_predictions() -> dict[str, Any] | None:
    """Baca hasil prediksi risiko stok & prioritas jahit model DS bila tersedia."""
    if not DS_RISK_JSON.exists():
        return None
    try:
        return json.loads(DS_RISK_JSON.read_text(encoding="utf-8"))
    except Exception:
        return None


def build_ds_risk_table(
    ds_payload: dict[str, Any],
    live_products_df: pd.DataFrame,
    selected_schools: list[str] | None = None,
    selected_categories: list[str] | None = None,
) -> pd.DataFrame:
    """Gabungkan prediksi probabilitas DS dengan stok terkini dan filter jenjang/kategori aktif."""
    preds = ds_payload.get("predictions", [])
    if not preds:
        return pd.DataFrame()
    df = pd.DataFrame(preds)
    live_cols = [c for c in ("sku_code", "current_stock", "min_stock", "kelompok", "nama_tampil") if c in live_products_df.columns]
    if live_cols and "sku_code" in live_cols:
        live_map = live_products_df[live_cols].copy()
        df = df.merge(live_map, on="sku_code", how="left", suffixes=("", "_live"))
        if "current_stock_live" in df.columns:
            df["current_stock"] = df["current_stock_live"].fillna(df["current_stock"]).astype(int)
        if "min_stock_live" in df.columns:
            df["min_stock"] = df["min_stock_live"].fillna(df["min_stock"]).astype(int)
        if "kelompok" in df.columns:
            df["abc_class"] = df["kelompok"].fillna(df["abc_class"]).astype(str)
        if "nama_tampil" in df.columns:
            df["nama_tampil"] = df["nama_tampil"].fillna(df["full_name"].str.replace("Uk. ", "", regex=False))
        else:
            df["nama_tampil"] = df["full_name"].str.replace("Uk. ", "", regex=False)
    else:
        df["nama_tampil"] = df["full_name"].str.replace("Uk. ", "", regex=False)

    risk_out = [
        compute_ds_risk_level(cs, ms, pr)
        for cs, ms, pr in zip(df["current_stock"], df["min_stock"], df["demand_prob_4w"])
    ]
    df["risk_level"] = [r[0] for r in risk_out]
    df["recommended_action"] = [r[1] for r in risk_out]

    if selected_schools:
        df = df[df["school_level"].isin(selected_schools)]
    if selected_categories:
        df = df[df["category"].isin(selected_categories)]

    df["_risk_rank"] = df["risk_level"].map(RISK_ORDER).fillna(9)
    df = df.sort_values(
        ["_risk_rank", "demand_prob_4w", "sku_code"], ascending=[True, False, True]
    ).reset_index(drop=True)
    return df


def _normalize_products_df(df: pd.DataFrame) -> pd.DataFrame:
    """Standarkan kolom produk dan hitung alert_status & recommended_restock_qty."""
    out = df.copy()
    for col in ("current_stock", "min_stock", "order_up_to"):
        out[col] = pd.to_numeric(out[col], errors="coerce").fillna(0).astype(int)

    out["unit"] = out["unit"].astype(str).str.strip()
    invalid_units = set(out["unit"].unique()) - {"pcs", "bks"}
    if invalid_units:
        raise ValueError(f"Satuan produk belum didukung: {sorted(invalid_units)}")

    out["nama_tampil"] = (
        out["full_name"].astype(str).str.replace("Uk. ", "", regex=False)
    )
    out["alert_status"] = [
        compute_stock_status(cs, ms)
        for cs, ms in zip(out["current_stock"], out["min_stock"])
    ]
    out["recommended_restock_qty"] = [
        compute_recommended_restock_qty(cs, ms, tgt)
        for cs, ms, tgt in zip(
            out["current_stock"], out["min_stock"], out["order_up_to"]
        )
    ]

    keep_cols = [
        "sku_code",
        "category",
        "variant_name",
        "full_name",
        "nama_tampil",
        "school_level",
        "size",
        "unit",
        "current_stock",
        "min_stock",
        "order_up_to",
        "alert_status",
        "recommended_restock_qty",
    ]
    return out[keep_cols].sort_values("sku_code").reset_index(drop=True)


def _normalize_items_df(
    items_df: pd.DataFrame, products_df: pd.DataFrame
) -> pd.DataFrame:
    """Rapikan baris transaksi tanpa menyertakan catatan kasir atau identitas pembeli."""
    out = items_df.copy()
    out["transaction_date"] = out["transaction_date"].astype(str).str.slice(0, 10)
    out["quantity"] = pd.to_numeric(out["quantity"], errors="coerce").fillna(0).astype(int)
    out["price_type"] = out["price_type"].astype(str).str.strip().str.upper()

    if "customer_segment" not in out.columns:
        raw_col = out["customer_code"] if "customer_code" in out.columns else "UMUM"
        out["customer_segment"] = pd.Series(raw_col).map(customer_code_to_segment)

    prod_meta = products_df[
        ["sku_code", "unit", "category", "school_level", "nama_tampil"]
    ]
    for col in ("unit", "category", "school_level", "nama_tampil"):
        if col in out.columns:
            out = out.drop(columns=[col])
    out = out.merge(prod_meta, on="sku_code", how="inner")

    keep_cols = [
        "transaction_code",
        "transaction_date",
        "customer_segment",
        "sku_code",
        "quantity",
        "price_type",
        "unit",
        "category",
        "school_level",
        "nama_tampil",
    ]
    return out[keep_cols].sort_values(["transaction_date", "transaction_code"]).reset_index(drop=True)


def _load_bundled_csv() -> tuple[pd.DataFrame, pd.DataFrame, datetime, str | None]:
    """Baca salinan CSV lokal (data-science/handoff dan produk_dan_stok.csv)."""
    products_path = HANDOFF_DIR / "products.csv"
    tx_path = HANDOFF_DIR / "transactions.csv"
    items_path = HANDOFF_DIR / "transaction_items.csv"

    p_raw = pd.read_csv(products_path, keep_default_na=False)

    # Gabungkan min_stock & order_up_to hasil AI dari produk_dan_stok.csv (atau stok_prediksi.csv)
    forecast_start = None
    if PRODUCT_STOCK_CSV.exists():
        ps = pd.read_csv(
            PRODUCT_STOCK_CSV,
            usecols=["sku_code", "min_stock", "order_up_to"],
            keep_default_na=False,
        )
        p_raw = p_raw.merge(ps, on="sku_code", how="left")
        forecast_start = "2026-12-07"
    elif STOCK_PRED_CSV.exists():
        sp = pd.read_csv(
            STOCK_PRED_CSV,
            usecols=["sku_code", "min_stock", "order_up_to"],
            keep_default_na=False,
        )
        p_raw = p_raw.merge(sp, on="sku_code", how="left")
        forecast_start = "2026-12-07"
    else:
        p_raw["min_stock"] = 1
        p_raw["order_up_to"] = 2

    p_raw["min_stock"] = p_raw["min_stock"].fillna(1)
    p_raw["order_up_to"] = p_raw["order_up_to"].fillna(2)
    products = _normalize_products_df(p_raw)

    # Kolom notes dilewati karena tidak dipakai di tampilan dasbor
    tx = pd.read_csv(
        tx_path,
        usecols=["transaction_code", "transaction_date", "customer_code"],
        keep_default_na=False,
    )
    tx["customer_segment"] = tx["customer_code"].map(customer_code_to_segment)
    tx = tx[["transaction_code", "transaction_date", "customer_segment"]]

    it = pd.read_csv(
        items_path,
        usecols=["transaction_code", "sku_code", "quantity", "price_type"],
        keep_default_na=False,
    )
    merged = it.merge(tx, on="transaction_code", how="inner")
    items = _normalize_items_df(merged, products)

    mtimes = [
        p.stat().st_mtime
        for p in (products_path, tx_path, items_path, PRODUCT_STOCK_CSV)
        if p.exists()
    ]
    snapshot_dt = datetime.fromtimestamp(max(mtimes), tz=timezone.utc) if mtimes else datetime.now(timezone.utc)
    return products, items, snapshot_dt, forecast_start


def _connect_postgres(database_url: str):
    """Buka koneksi PostgreSQL via lazy import psycopg (v3) atau psycopg2 (v2)."""
    for driver_name in ("psycopg", "psycopg2"):
        try:
            driver = importlib.import_module(driver_name)
        except ImportError:
            continue
        return driver.connect(database_url, connect_timeout=5)
    raise ImportError("Driver PostgreSQL (psycopg / psycopg2) belum terpasang.")


def _fetch_from_postgres(
    database_url: str,
) -> tuple[pd.DataFrame, pd.DataFrame, datetime, str | None]:
    """Ambil data produk, transaksi, dan awal prediksi dari PostgreSQL (READ ONLY)."""
    conn = _connect_postgres(database_url)
    try:
        with conn.cursor() as cur:
            cur.execute("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
            cur.execute("SET LOCAL statement_timeout = '10000'")

            cur.execute(
                """
                SELECT sku_code, category, variant_name, full_name, school_level,
                       size, unit, current_stock, min_stock, order_up_to
                FROM products
                ORDER BY sku_code
                """
            )
            prod_cols = [desc[0] for desc in cur.description]
            prod_rows = cur.fetchall()

            # Hanya ambil segmen anonim, tidak pernah mengambil t.notes atau user_id
            cur.execute(
                """
                SELECT t.transaction_code,
                       to_char(t.transaction_date, 'YYYY-MM-DD') AS transaction_date,
                       CASE
                           WHEN UPPER(COALESCE(t.customer_code, 'UMUM')) = 'UMUM' THEN 'UMUM'
                           WHEN UPPER(t.customer_code) LIKE 'PG%' THEN 'PG'
                           WHEN UPPER(t.customer_code) LIKE 'SEK%' THEN 'SEK'
                           ELSE 'LAIN'
                       END AS customer_segment,
                       i.sku_code,
                       i.quantity,
                       i.price_type
                FROM transactions t
                JOIN transaction_items i ON t.id = i.transaction_id
                ORDER BY t.transaction_date, t.id
                """
            )
            item_cols = [desc[0] for desc in cur.description]
            item_rows = cur.fetchall()

            forecast_start = None
            try:
                cur.execute(
                    """
                    SELECT to_char(start_date, 'YYYY-MM-DD') AS start_date
                    FROM forecasts
                    ORDER BY generated_at DESC
                    LIMIT 1
                    """
                )
                row = cur.fetchone()
                if row and row[0]:
                    forecast_start = str(row[0])
            except Exception:
                forecast_start = None

            cur.execute("COMMIT")
    finally:
        conn.close()

    products = _normalize_products_df(pd.DataFrame(prod_rows, columns=prod_cols))
    items = _normalize_items_df(pd.DataFrame(item_rows, columns=item_cols), products)
    synced_dt = datetime.now(timezone.utc)
    return products, items, synced_dt, forecast_start


def _cache_file_path(cache_dir: Path | None) -> Path:
    directory = cache_dir or DEFAULT_CACHE_DIR
    return directory / "last_live_sync.json.gz"


def save_disk_cache(
    products: pd.DataFrame,
    items: pd.DataFrame,
    synced_dt: datetime,
    forecast_start_date: str | None,
    cache_dir: Path | None = None,
) -> Path | None:
    """Simpan salinan sinkronisasi database terakhir ke disk."""
    path = _cache_file_path(cache_dir)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "synced_at_iso": synced_dt.astimezone(WIB).isoformat(),
            "synced_at_wib": format_wib_timestamp(synced_dt),
            "forecast_start_date": forecast_start_date,
            "products": products.to_dict(orient="records"),
            "items": items[
                [
                    "transaction_code",
                    "transaction_date",
                    "customer_segment",
                    "sku_code",
                    "quantity",
                    "price_type",
                ]
            ].to_dict(orient="records"),
        }
        tmp_path = path.with_suffix(".tmp")
        with gzip.open(tmp_path, "wt", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp_path, path)
        return path
    except Exception:
        return None


def load_disk_cache(cache_dir: Path | None = None) -> dict[str, Any] | None:
    """Muat snapshot cache DB terakhir bila tersedia dan valid."""
    path = _cache_file_path(cache_dir)
    if not path.exists():
        return None
    try:
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            payload = json.load(fh)
        products = _normalize_products_df(pd.DataFrame(payload["products"]))
        items = _normalize_items_df(pd.DataFrame(payload["items"]), products)
        return {
            "products": products,
            "items": items,
            "synced_at_iso": str(payload["synced_at_iso"]),
            "synced_at_wib": str(payload["synced_at_wib"]),
            "forecast_start_date": payload.get("forecast_start_date"),
        }
    except Exception:
        return None


def load_dashboard_data(
    database_url: str | None = None,
    cache_dir: Path | None = None,
    session_cache: DataBundle | None = None,
) -> DataBundle:
    """Muat data dasbor dari PostgreSQL atau beralih ke salinan cadangan saat gagal."""
    eval_summary = load_evaluation_summary()
    resolved_url = get_configured_database_url(database_url)

    if resolved_url:
        try:
            products, items, synced_dt, forecast_start = _fetch_from_postgres(resolved_url)
            save_disk_cache(products, items, synced_dt, forecast_start, cache_dir=cache_dir)
            return DataBundle(
                products=products,
                items=items,
                source_mode="live_postgres",
                synced_at_wib=format_wib_timestamp(synced_dt),
                synced_at_iso=synced_dt.astimezone(WIB).isoformat(),
                is_fallback=False,
                fallback_reason=None,
                forecast_start_date=forecast_start,
                eval_summary=eval_summary,
            )
        except Exception as exc:
            reason = sanitize_db_error(exc)

            # 1) Coba cache sesi dari sinkronisasi live sebelumnya
            if session_cache is not None and session_cache.source_mode in (
                "live_postgres",
                "cached_db_fallback",
            ):
                return DataBundle(
                    products=session_cache.products,
                    items=session_cache.items,
                    source_mode="cached_db_fallback",
                    synced_at_wib=session_cache.synced_at_wib,
                    synced_at_iso=session_cache.synced_at_iso,
                    is_fallback=True,
                    fallback_reason=reason,
                    forecast_start_date=session_cache.forecast_start_date,
                    eval_summary=eval_summary,
                )

            # 2) Coba cache disk dari sinkronisasi live sebelumnya
            disk_cached = load_disk_cache(cache_dir=cache_dir)
            if disk_cached is not None:
                return DataBundle(
                    products=disk_cached["products"],
                    items=disk_cached["items"],
                    source_mode="cached_db_fallback",
                    synced_at_wib=disk_cached["synced_at_wib"],
                    synced_at_iso=disk_cached["synced_at_iso"],
                    is_fallback=True,
                    fallback_reason=reason,
                    forecast_start_date=disk_cached["forecast_start_date"],
                    eval_summary=eval_summary,
                )

            # 3) Cold-start fallback ke snapshot CSV lokal
            products, items, snap_dt, forecast_start = _load_bundled_csv()
            return DataBundle(
                products=products,
                items=items,
                source_mode="csv_fallback_on_db_error",
                synced_at_wib=format_wib_timestamp(snap_dt),
                synced_at_iso=snap_dt.astimezone(WIB).isoformat(),
                is_fallback=True,
                fallback_reason=reason,
                forecast_start_date=forecast_start,
                eval_summary=eval_summary,
            )

    # Mode bawaan tanpa DATABASE_URL: snapshot CSV lokal
    products, items, snap_dt, forecast_start = _load_bundled_csv()
    return DataBundle(
        products=products,
        items=items,
        source_mode="bundled_csv",
        synced_at_wib=format_wib_timestamp(snap_dt),
        synced_at_iso=snap_dt.astimezone(WIB).isoformat(),
        is_fallback=False,
        fallback_reason=None,
        forecast_start_date=forecast_start,
        eval_summary=eval_summary,
    )


# ---------------------------------------------------------------------------
# Lapisan analitik murni (dapat diuji langsung tanpa server Streamlit)
# ---------------------------------------------------------------------------


def analyze_dashboard(
    bundle: DataBundle,
    start_date: date,
    end_date: date,
    school_levels: list[str] | None = None,
    categories: list[str] | None = None,
    statuses: list[str] | None = None,
    abc_groups: list[str] | None = None,
) -> dict[str, Any]:
    """Jalankan seluruh penyaringan, KPI, tren, ABC, dan rekomendasi restok."""
    if start_date is None or end_date is None or start_date > end_date:
        return {
            "state": "invalid_dates",
            "message": INVALID_DATE_TEXT,
        }

    start_iso = start_date.isoformat()
    end_iso = end_date.isoformat()

    # 1) Saring transaksi berdasarkan tanggal terlebih dahulu untuk menghitung ABC periode ini
    period_items = bundle.items[
        bundle.items["transaction_date"].between(start_iso, end_iso)
    ].copy()

    # 2) Hitung terjual & kelompok ABC (Cepat/Sedang/Lambat) per satuan pada katalog penuh
    enriched_products = compute_abc_velocity(bundle.products, period_items)

    # 3) Terapkan filter dimensi produk
    filtered_products = enriched_products.copy()
    if school_levels:
        filtered_products = filtered_products[
            filtered_products["school_level"].isin(school_levels)
        ]
    if categories:
        filtered_products = filtered_products[
            filtered_products["category"].isin(categories)
        ]
    if statuses:
        filtered_products = filtered_products[
            filtered_products["alert_status"].isin(statuses)
        ]
    if abc_groups:
        filtered_products = filtered_products[
            filtered_products["kelompok"].isin(abc_groups)
        ]
    filtered_products = filtered_products.reset_index(drop=True)

    # Nilai tambahan <= 0 ditulis "Belum perlu dipesan"
    filtered_products["usulan_tambah_teks"] = [
        format_restock_label(qty, unit)
        for qty, unit in zip(
            filtered_products["recommended_restock_qty"], filtered_products["unit"]
        )
    ]

    # Ringkasan stok (selalu akurat untuk produk yang cocok filter)
    status_counts = filtered_products["alert_status"].value_counts().to_dict()
    kritis_df = filtered_products[
        filtered_products["alert_status"] == "KRITIS"
    ].sort_values(["recommended_restock_qty", "sku_code"], ascending=[False, True])
    menipis_df = filtered_products[
        filtered_products["alert_status"] == "MENIPIS"
    ].sort_values(["recommended_restock_qty", "sku_code"], ascending=[False, True])
    urgent_df = filtered_products[
        filtered_products["alert_status"].isin(["KRITIS", "MENIPIS"])
    ].copy()
    urgent_df["_rank"] = urgent_df["alert_status"].map(STATUS_ORDER)
    urgent_df = (
        urgent_df.sort_values(
            ["_rank", "recommended_restock_qty", "sku_code"],
            ascending=[True, False, True],
        )
        .drop(columns=["_rank"])
        .reset_index(drop=True)
    )

    restock_pcs_total = int(
        filtered_products.loc[
            (filtered_products["unit"] == "pcs")
            & (filtered_products["recommended_restock_qty"] > 0),
            "recommended_restock_qty",
        ].sum()
    )
    restock_bks_total = int(
        filtered_products.loc[
            (filtered_products["unit"] == "bks")
            & (filtered_products["recommended_restock_qty"] > 0),
            "recommended_restock_qty",
        ].sum()
    )

    stock_summary = {
        "total_skus": int(len(filtered_products)),
        "kritis_count": int(status_counts.get("KRITIS", 0)),
        "menipis_count": int(status_counts.get("MENIPIS", 0)),
        "aman_count": int(status_counts.get("AMAN", 0)),
        "kritis_skus": sorted(kritis_df["sku_code"].tolist()),
        "restock_sku_count": int((filtered_products["recommended_restock_qty"] > 0).sum()),
        "not_needed_sku_count": int((filtered_products["recommended_restock_qty"] <= 0).sum()),
        "restock_pcs_total": restock_pcs_total,
        "restock_bks_total": restock_bks_total,
        "urgent_df": urgent_df,
    }

    # 4) Saring baris transaksi terhadap SKU yang lolos filter
    selected_skus = set(filtered_products["sku_code"])
    filtered_items = period_items[period_items["sku_code"].isin(selected_skus)].copy()

    if len(filtered_items) == 0:
        return {
            "state": "empty",
            "message": EMPTY_DATA_TEXT,
            "filtered_products": filtered_products,
            "stock_summary": stock_summary,
        }

    # 5) Ringkasan angka utama (pcs dan bks dihitung terpisah)
    unique_notes = int(filtered_items["transaction_code"].nunique())
    pcs_items = filtered_items[filtered_items["unit"] == "pcs"]
    bks_items = filtered_items[filtered_items["unit"] == "bks"]

    total_pcs = int(pcs_items["quantity"].sum())
    total_bks = int(bks_items["quantity"].sum())

    wholesale_pcs = int(
        pcs_items.loc[pcs_items["price_type"] == "WHOLESALE", "quantity"].sum()
    )
    retail_pcs = total_pcs - wholesale_pcs
    wholesale_pcs_pct = (100.0 * wholesale_pcs / total_pcs) if total_pcs > 0 else 0.0

    wholesale_bks = int(
        bks_items.loc[bks_items["price_type"] == "WHOLESALE", "quantity"].sum()
    )
    retail_bks = total_bks - wholesale_bks
    wholesale_bks_pct = (100.0 * wholesale_bks / total_bks) if total_bks > 0 else 0.0

    primary_unit = "pcs" if total_pcs > 0 else "bks"

    # 6) Tren bulanan terpisah untuk pcs dan bks
    def _build_monthly(df_unit: pd.DataFrame) -> pd.DataFrame:
        if len(df_unit) == 0:
            return pd.DataFrame(columns=["ym", "bulan", "qty", "is_peak"])
        grp = (
            df_unit.assign(ym=df_unit["transaction_date"].str.slice(0, 7))
            .groupby("ym", as_index=False)["quantity"]
            .sum()
            .rename(columns={"quantity": "qty"})
            .sort_values("ym")
            .reset_index(drop=True)
        )
        grp["bulan"] = grp["ym"].map(format_month_id)
        max_qty = int(grp["qty"].max())
        grp["is_peak"] = grp["qty"] == max_qty
        return grp

    monthly_pcs = _build_monthly(pcs_items)
    monthly_bks = _build_monthly(bks_items)

    # 7) Varian terlaris dan paling lambat laku
    top_pcs = (
        filtered_products[
            (filtered_products["unit"] == "pcs") & (filtered_products["terjual"] > 0)
        ]
        .sort_values(["terjual", "sku_code"], ascending=[False, True])
        .head(10)
        .reset_index(drop=True)
    )
    top_bks = (
        filtered_products[
            (filtered_products["unit"] == "bks") & (filtered_products["terjual"] > 0)
        ]
        .sort_values(["terjual", "sku_code"], ascending=[False, True])
        .head(10)
        .reset_index(drop=True)
    )

    zero_sold_count = int((filtered_products["terjual"] == 0).sum())
    slow_movers = (
        filtered_products.sort_values(
            ["terjual", "current_stock", "sku_code"], ascending=[True, False, True]
        )
        .head(15)
        .reset_index(drop=True)
    )

    # 8) Ringkasan kelompok kecepatan ABC
    abc_counts = filtered_products["kelompok"].value_counts().to_dict()
    abc_rows = []
    for grp_name in ("Cepat", "Sedang", "Lambat"):
        sub = filtered_products[filtered_products["kelompok"] == grp_name]
        abc_rows.append(
            {
                "kelompok": grp_name,
                "jumlah_sku": int(len(sub)),
                "terjual_pcs": int(sub.loc[sub["unit"] == "pcs", "terjual"].sum()),
                "terjual_bks": int(sub.loc[sub["unit"] == "bks", "terjual"].sum()),
            }
        )
    abc_summary_df = pd.DataFrame(abc_rows)

    # 9) Porsi grosir vs eceran dan kelompok pembeli PG/SEK vs UMUM
    def _build_price_split(df_unit: pd.DataFrame) -> pd.DataFrame:
        total = int(df_unit["quantity"].sum())
        if total <= 0:
            return pd.DataFrame(columns=["jenis_harga", "qty", "persen"])
        wh = int(df_unit.loc[df_unit["price_type"] == "WHOLESALE", "quantity"].sum())
        rt = total - wh
        return pd.DataFrame(
            [
                {"jenis_harga": "Eceran", "qty": rt, "persen": round(100.0 * rt / total, 1)},
                {"jenis_harga": "Grosir", "qty": wh, "persen": round(100.0 * wh / total, 1)},
            ]
        )

    def _build_segment_split(df_unit: pd.DataFrame) -> pd.DataFrame:
        total = int(df_unit["quantity"].sum())
        if total <= 0:
            return pd.DataFrame(columns=["segmen_kode", "segmen", "qty", "persen"])
        grp = (
            df_unit.groupby("customer_segment", as_index=False)["quantity"]
            .sum()
            .rename(columns={"customer_segment": "segmen_kode", "quantity": "qty"})
        )
        grp["segmen"] = grp["segmen_kode"].map(
            lambda x: SEGMENT_LABELS.get(x, "Mitra Lain")
        )
        grp["persen"] = (100.0 * grp["qty"] / total).round(1)
        return grp.sort_values("qty", ascending=False).reset_index(drop=True)

    price_split_pcs = _build_price_split(pcs_items)
    price_split_bks = _build_price_split(bks_items)
    segment_pcs = _build_segment_split(pcs_items)
    segment_bks = _build_segment_split(bks_items)

    # Puncak bulan & produk teratas untuk ringkasan bahasa polos
    primary_monthly = monthly_pcs if primary_unit == "pcs" else monthly_bks
    peak_row = primary_monthly.loc[primary_monthly["qty"].idxmax()]
    primary_top = top_pcs if primary_unit == "pcs" else top_bks
    top_row = primary_top.iloc[0] if len(primary_top) > 0 else None

    return {
        "state": "ok",
        "message": "",
        "start_iso": start_iso,
        "end_iso": end_iso,
        "kpis": {
            "unique_notes": unique_notes,
            "total_pcs": total_pcs,
            "total_bks": total_bks,
            "wholesale_pcs": wholesale_pcs,
            "retail_pcs": retail_pcs,
            "wholesale_pcs_pct": wholesale_pcs_pct,
            "wholesale_bks": wholesale_bks,
            "retail_bks": retail_bks,
            "wholesale_bks_pct": wholesale_bks_pct,
            "primary_unit": primary_unit,
            "peak_month_label": str(peak_row["bulan"]),
            "peak_month_ym": str(peak_row["ym"]),
            "peak_month_qty": int(peak_row["qty"]),
            "top_sku_code": str(top_row["sku_code"]) if top_row is not None else "",
            "top_sku_name": str(top_row["nama_tampil"]) if top_row is not None else "",
            "top_sku_qty": int(top_row["terjual"]) if top_row is not None else 0,
            "zero_sold_count": zero_sold_count,
        },
        "stock_summary": stock_summary,
        "monthly_pcs": monthly_pcs,
        "monthly_bks": monthly_bks,
        "top_pcs": top_pcs,
        "top_bks": top_bks,
        "slow_movers": slow_movers,
        "abc_counts": {
            "Cepat": int(abc_counts.get("Cepat", 0)),
            "Sedang": int(abc_counts.get("Sedang", 0)),
            "Lambat": int(abc_counts.get("Lambat", 0)),
        },
        "abc_summary_df": abc_summary_df,
        "price_split_pcs": price_split_pcs,
        "price_split_bks": price_split_bks,
        "segment_pcs": segment_pcs,
        "segment_bks": segment_bks,
        "filtered_products": filtered_products,
    }


# ---------------------------------------------------------------------------
# Pembantu cache Streamlit & komponen UI
# ---------------------------------------------------------------------------


@st.cache_data(ttl=120, show_spinner=False)
def _cached_load_data(db_url_hash: str, refresh_nonce: int) -> DataBundle:
    """Wrapper cache Streamlit agar perubahan filter berjalan instan tanpa mutasi session_state."""
    _ = (db_url_hash, refresh_nonce)
    return load_dashboard_data()


def _inject_styles() -> None:
    st.markdown(
        """
        <style>
        :root, .stApp {
            color-scheme: light !important;
        }
        .stApp, [data-testid="stAppViewContainer"], [data-testid="stHeader"] {
            background-color: #F5F5EF !important;
            color: #173933 !important;
        }
        [data-testid="stSidebar"], [data-testid="stSidebarContent"] {
            background-color: #FFFFFF !important;
            color: #173933 !important;
        }
        .stApp h1, .stApp h2, .stApp h3, .stApp label, .stApp [data-testid="stMarkdownContainer"] p,
        .stApp [data-testid="stMarkdownContainer"] li, .stApp [data-testid="stCaptionContainer"] {
            color: #173933;
        }
        .ds-hero h1 {
            color: #FFFFFF !important;
        }
        .ds-hero p {
            color: #DFECE8 !important;
        }
        .block-container {
            max-width: 1200px;
            padding-top: 1.25rem;
            padding-bottom: 2.5rem;
        }
        .ds-hero {
            background: linear-gradient(135deg, #103E38 0%, #165B50 100%);
            color: #FFFFFF;
            border-radius: 16px;
            padding: 1.35rem 1.5rem;
            margin-bottom: 0.9rem;
        }
        .ds-hero-top {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            margin-bottom: 0.55rem;
        }
        .ds-eyebrow {
            font-size: 0.76rem;
            font-weight: 700;
            letter-spacing: 0.06em;
            color: #CBE4DD;
            text-transform: uppercase;
        }
        .ds-synth-badge {
            display: inline-block;
            background: #FFE2A1;
            color: #613E05;
            font-size: 0.76rem;
            font-weight: 750;
            letter-spacing: 0.04em;
            padding: 0.28rem 0.78rem;
            border-radius: 999px;
        }
        .ds-hero h1 {
            margin: 0.1rem 0 0.35rem 0;
            font-size: clamp(1.45rem, 2.8vw, 2.05rem);
            line-height: 1.18;
            color: #FFFFFF;
        }
        .ds-hero p {
            margin: 0;
            color: #DFECE8;
            font-size: 0.93rem;
            line-height: 1.5;
            max-width: 860px;
        }
        .ds-source-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            background: #FFFFFF;
            border: 1px solid #DCE3DB;
            border-radius: 12px;
            padding: 0.6rem 0.95rem;
            margin-bottom: 0.9rem;
            font-size: 0.85rem;
            color: #36524C;
        }
        .ds-pill {
            display: inline-block;
            border-radius: 999px;
            padding: 0.18rem 0.65rem;
            font-weight: 700;
            font-size: 0.76rem;
        }
        .ds-pill-live { background: #E3F5EE; color: #0F5E4B; }
        .ds-pill-csv { background: #ECF2F0; color: #274D45; }
        .ds-pill-warn { background: #FFE8CC; color: #8A3A0E; }
        .ds-kpi-grid {
            display: grid;
            grid-template-columns: repeat(5, minmax(0, 1fr));
            gap: 0.75rem;
            margin: 0.65rem 0 1rem 0;
        }
        .ds-kpi-card {
            background: #FFFFFF;
            border: 1px solid #DCE3DB;
            border-radius: 14px;
            padding: 0.9rem 1rem;
            min-width: 0;
        }
        .ds-kpi-card.ds-kpi-alert {
            background: #FFF0E1;
            border-color: #F2C9A0;
        }
        .ds-kpi-label {
            font-size: 0.76rem;
            font-weight: 700;
            color: #4B655F;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }
        .ds-kpi-value {
            font-size: clamp(1.35rem, 2.2vw, 1.85rem);
            font-weight: 800;
            color: #103E38;
            line-height: 1.18;
            margin: 0.28rem 0 0.22rem 0;
            font-variant-numeric: tabular-nums;
        }
        .ds-kpi-card.ds-kpi-alert .ds-kpi-value {
            color: #A6340C;
        }
        .ds-kpi-sub {
            font-size: 0.8rem;
            color: #54716A;
            line-height: 1.35;
        }
        .ds-summary-box {
            background: #FFFFFF;
            border: 1px solid #DCE3DB;
            border-left: 4px solid #136858;
            border-radius: 12px;
            padding: 0.9rem 1.1rem;
            margin-bottom: 1rem;
            color: #173933;
            font-size: 0.93rem;
            line-height: 1.55;
        }
        .ds-abc-strip {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 0.65rem;
            margin: 0.55rem 0 0.9rem 0;
        }
        .ds-abc-card {
            background: #FFFFFF;
            border: 1px solid #DCE3DB;
            border-radius: 12px;
            padding: 0.75rem 0.9rem;
        }
        .ds-badge-cepat { background: #E3F5EE; color: #0F5E4B; }
        .ds-badge-sedang { background: #FFF4DB; color: #896014; }
        .ds-badge-lambat { background: #F0F2F1; color: #4A5D58; }
        .ds-badge-kritis { background: #FDECE4; color: #AC380E; }
        .ds-badge-menipis { background: #FFF4DB; color: #896014; }
        .ds-badge-aman { background: #E6F4EF; color: #16715C; }
        .ds-section-note {
            font-size: 0.86rem;
            color: #4B655F;
            margin-top: -0.35rem;
            margin-bottom: 0.65rem;
        }
        .ds-footer {
            margin-top: 1.8rem;
            padding-top: 0.9rem;
            border-top: 1px solid #DCE3DB;
            font-size: 0.82rem;
            color: #4B655F;
            line-height: 1.5;
        }
        @media (max-width: 960px) {
            .ds-kpi-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }
        @media (max-width: 560px) {
            .block-container {
                padding-left: 0.75rem;
                padding-right: 0.75rem;
            }
            .ds-hero {
                padding: 1rem 1.05rem;
            }
            .ds-kpi-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 0.55rem;
            }
            .ds-abc-strip {
                grid-template-columns: 1fr;
            }
        }
        </style>
        """,
        unsafe_allow_html=True,
    )


def _apply_light_chart_theme(chart: alt.TopLevelMixin) -> alt.TopLevelMixin:
    """Paksa latar terang & teks gelap agar label grafik tetap terbaca walau Dark Mode browser/Streamlit aktif."""
    return (
        chart.configure(background="#FFFFFF")
        .configure_axis(
            labelColor="#173933",
            titleColor="#173933",
            gridColor="#E6ECE8",
            domainColor="#CBD7D1",
            tickColor="#CBD7D1",
        )
        .configure_legend(labelColor="#173933", titleColor="#173933")
        .configure_view(strokeWidth=0, fill="#FFFFFF")
    )


def _render_monthly_chart(df: pd.DataFrame, unit: str) -> alt.Chart:
    unit_text = unit_label_long(unit)
    order = df["bulan"].tolist()
    base = alt.Chart(df).encode(
        x=alt.X("bulan:N", sort=order, title="Bulan", axis=alt.Axis(labelAngle=-25)),
        y=alt.Y("qty:Q", title=f"Terjual ({unit_text})"),
        tooltip=[
            alt.Tooltip("bulan:N", title="Bulan"),
            alt.Tooltip("qty:Q", title=f"Terjual ({unit})", format=","),
        ],
    )
    bars = base.mark_bar(cornerRadiusTopLeft=6, cornerRadiusTopRight=6).encode(
        color=alt.condition(
            alt.datum.is_peak,
            alt.value("#103E38"),
            alt.value("#228B76"),
        )
    )
    labels = base.mark_text(dy=-7, fontSize=11, fontWeight="bold", color="#173933").encode(
        text=alt.Text("qty:Q", format=",")
    )
    return _apply_light_chart_theme((bars + labels).properties(height=290))


def _render_top_movers_chart(df: pd.DataFrame, unit: str) -> alt.Chart:
    unit_text = unit_label_long(unit)
    order = df["nama_tampil"].tolist()
    base = alt.Chart(df).encode(
        y=alt.Y("nama_tampil:N", sort=order, title=None, axis=alt.Axis(labelLimit=240)),
        x=alt.X("terjual:Q", title=f"Terjual ({unit_text})"),
        tooltip=[
            alt.Tooltip("sku_code:N", title="SKU"),
            alt.Tooltip("nama_tampil:N", title="Produk"),
            alt.Tooltip("kelompok:N", title="Kelompok ABC"),
            alt.Tooltip("terjual:Q", title=f"Terjual ({unit})", format=","),
            alt.Tooltip("current_stock:Q", title="Stok saat ini", format=","),
        ],
    )
    bars = base.mark_bar(cornerRadiusTopRight=5, cornerRadiusBottomRight=5).encode(
        color=alt.Color(
            "kelompok:N",
            scale=alt.Scale(
                domain=["Cepat", "Sedang", "Lambat"],
                range=["#136858", "#E09F3E", "#8B9D97"],
            ),
            legend=alt.Legend(title="Kelompok ABC", orient="bottom"),
        )
    )
    labels = base.mark_text(align="left", dx=5, fontSize=11, color="#173933").encode(
        text=alt.Text("terjual:Q", format=",")
    )
    return _apply_light_chart_theme((bars + labels).properties(height=max(220, 32 * len(df))))


def _render_price_split_chart(df: pd.DataFrame, unit: str) -> alt.Chart:
    unit_text = unit_label_long(unit)
    chart = (
        alt.Chart(df)
        .mark_arc(innerRadius=56, outerRadius=96)
        .encode(
            theta=alt.Theta("qty:Q"),
            color=alt.Color(
                "jenis_harga:N",
                scale=alt.Scale(
                    domain=["Eceran", "Grosir"],
                    range=["#168572", "#E09F3E"],
                ),
                legend=alt.Legend(title="Jenis Harga", orient="bottom"),
            ),
            tooltip=[
                alt.Tooltip("jenis_harga:N", title="Jenis Harga"),
                alt.Tooltip("qty:Q", title=f"Jumlah ({unit_text})", format=","),
                alt.Tooltip("persen:Q", title="Porsi (%)", format=".1f"),
            ],
        )
        .properties(height=250)
    )
    return _apply_light_chart_theme(chart)


def _render_segment_chart(df: pd.DataFrame, unit: str) -> alt.Chart:
    unit_text = unit_label_long(unit)
    order = df["segmen"].tolist()
    base = alt.Chart(df).encode(
        y=alt.Y("segmen:N", sort=order, title=None, axis=alt.Axis(labelLimit=200)),
        x=alt.X("qty:Q", title=f"Terjual ({unit_text})"),
        tooltip=[
            alt.Tooltip("segmen:N", title="Segmen"),
            alt.Tooltip("qty:Q", title=f"Jumlah ({unit_text})", format=","),
            alt.Tooltip("persen:Q", title="Porsi (%)", format=".1f"),
        ],
    )
    bars = base.mark_bar(cornerRadiusTopRight=6, cornerRadiusBottomRight=6).encode(
        color=alt.Color(
            "segmen_kode:N",
            scale=alt.Scale(
                domain=["UMUM", "PG", "SEK", "LAIN"],
                range=["#168572", "#E09F3E", "#2F6690", "#8B9D97"],
            ),
            legend=None,
        )
    )
    labels = base.mark_text(align="left", dx=6, fontSize=11, fontWeight="bold", color="#173933").encode(
        text=alt.Text("qty:Q", format=",")
    )
    return _apply_light_chart_theme((bars + labels).properties(height=210))


def _preset_dates(preset: str, min_date: date, max_date: date) -> tuple[date, date]:
    if preset == "Mei–Okt 2026":
        return DEFAULT_START, DEFAULT_END
    if preset == "Okt 2026":
        return date(2026, 10, 1), date(2026, 10, 31)
    if preset == "Jul 2026 (Puncak)":
        return date(2026, 7, 1), date(2026, 7, 31)
    if preset == "Tahun 2026":
        return date(2026, 1, 1), max_date
    if preset == "Semua Data":
        return min_date, max_date
    return (
        st.session_state.get("start_date", DEFAULT_START),
        st.session_state.get("end_date", DEFAULT_END),
    )


def render_app() -> None:
    st.set_page_config(
        page_title="Dasbor Analisis Stok · Asis Amal Mulia (A26-CS070)",
        page_icon="📊",
        layout="wide",
        initial_sidebar_state="expanded",
    )
    _inject_styles()

    if "refresh_nonce" not in st.session_state:
        st.session_state["refresh_nonce"] = 0

    configured_url = get_configured_database_url()
    url_hash = (
        hashlib.sha256(configured_url.encode("utf-8")).hexdigest()[:12]
        if configured_url
        else "csv"
    )
    bundle = _cached_load_data(url_hash, st.session_state["refresh_nonce"])
    if bundle.source_mode == "live_postgres":
        st.session_state["_last_good_bundle"] = bundle
    elif bundle.is_fallback:
        session_prev = st.session_state.get("_last_good_bundle")
        if (
            session_prev is not None
            and session_prev.source_mode in ("live_postgres", "cached_db_fallback")
            and (
                bundle.source_mode != "cached_db_fallback"
                or session_prev.synced_at_iso >= bundle.synced_at_iso
            )
        ):
            bundle = DataBundle(
                products=session_prev.products,
                items=session_prev.items,
                source_mode="cached_db_fallback",
                synced_at_wib=session_prev.synced_at_wib,
                synced_at_iso=session_prev.synced_at_iso,
                is_fallback=True,
                fallback_reason=bundle.fallback_reason,
                forecast_start_date=session_prev.forecast_start_date,
                eval_summary=bundle.eval_summary,
            )

    # Rentang data tersedia
    if len(bundle.items) > 0:
        min_data_date = date.fromisoformat(str(bundle.items["transaction_date"].min()))
        max_data_date = date.fromisoformat(str(bundle.items["transaction_date"].max()))
    else:
        min_data_date, max_data_date = DEFAULT_START, DEFAULT_END

    # Inisialisasi state filter
    if "period_preset" not in st.session_state:
        st.session_state["period_preset"] = "Mei–Okt 2026"
    if "start_date" not in st.session_state:
        st.session_state["start_date"] = DEFAULT_START
    if "end_date" not in st.session_state:
        st.session_state["end_date"] = DEFAULT_END
    for key in ("filter_school", "filter_category", "filter_status", "filter_abc"):
        if key not in st.session_state:
            st.session_state[key] = []

    def _on_preset_change() -> None:
        preset = st.session_state["period_preset"]
        if preset != "Rentang Kustom":
            s_d, e_d = _preset_dates(preset, min_data_date, max_data_date)
            st.session_state["start_date"] = s_d
            st.session_state["end_date"] = e_d

    def _on_manual_date_change() -> None:
        st.session_state["period_preset"] = "Rentang Kustom"

    def _reset_filters() -> None:
        st.session_state["period_preset"] = "Mei–Okt 2026"
        st.session_state["start_date"] = DEFAULT_START
        st.session_state["end_date"] = DEFAULT_END
        st.session_state["filter_school"] = []
        st.session_state["filter_category"] = []
        st.session_state["filter_status"] = []
        st.session_state["filter_abc"] = []

    # -----------------------------------------------------------------------
    # Sidebar: Filter & Kontrol Sinkronisasi
    # -----------------------------------------------------------------------
    with st.sidebar:
        st.markdown("### Filter Dasbor")
        st.caption(
            "Filter tanggal menyaring penjualan dan kelompok ABC. "
            "Filter jenjang, jenis, status stok, dan ABC menyaring produk beserta stoknya."
        )

        st.selectbox(
            "Periode cepat",
            options=[
                "Mei–Okt 2026",
                "Okt 2026",
                "Jul 2026 (Puncak)",
                "Tahun 2026",
                "Semua Data",
                "Rentang Kustom",
            ],
            key="period_preset",
            on_change=_on_preset_change,
        )

        col_d1, col_d2 = st.columns(2)
        with col_d1:
            start_date = st.date_input(
                "Dari tanggal",
                key="start_date",
                min_value=date(2020, 1, 1),
                max_value=date(2030, 12, 31),
                on_change=_on_manual_date_change,
            )
        with col_d2:
            end_date = st.date_input(
                "Sampai tanggal",
                key="end_date",
                min_value=date(2020, 1, 1),
                max_value=date(2030, 12, 31),
                on_change=_on_manual_date_change,
            )

        all_schools = sorted(bundle.products["school_level"].unique().tolist())
        all_categories = sorted(bundle.products["category"].unique().tolist())

        selected_schools = st.multiselect(
            "Jenjang / Kelompok",
            options=all_schools,
            key="filter_school",
            placeholder="Semua jenjang",
        )
        selected_categories = st.multiselect(
            "Jenis Produk",
            options=all_categories,
            key="filter_category",
            placeholder="Semua jenis produk",
        )
        selected_statuses = st.multiselect(
            "Status Stok",
            options=["KRITIS", "MENIPIS", "AMAN"],
            key="filter_status",
            placeholder="Semua status stok",
        )
        selected_abc = st.multiselect(
            "Kecepatan Laku (ABC)",
            options=["Cepat", "Sedang", "Lambat"],
            key="filter_abc",
            placeholder="Semua kelompok ABC",
        )

        st.divider()
        col_btn1, col_btn2 = st.columns(2)
        with col_btn1:
            if st.button("Muat ulang", width="stretch", help="Ambil ulang data terbaru dari sumber"):
                st.session_state["refresh_nonce"] += 1
                _cached_load_data.clear()
                st.rerun()
        with col_btn2:
            st.button("Atur ulang", width="stretch", on_click=_reset_filters)

        st.caption(
            f"Cakupan dataset: {min_data_date.strftime('%d %b %Y')} – "
            f"{max_data_date.strftime('%d %b %Y')} · "
            f"{format_id_int(len(bundle.products))} SKU"
        )

    # -----------------------------------------------------------------------
    # Header utama dan penanda DATA SINTETIS / SIMULASI
    # -----------------------------------------------------------------------
    st.markdown(
        """
        <div class="ds-hero">
            <div class="ds-hero-top">
                <span class="ds-eyebrow">ASIS AMAL MULIA &nbsp;·&nbsp; A26-CS070 &nbsp;·&nbsp; DASBOR ANALISIS DATA SCIENCE</span>
                <span class="ds-synth-badge">DATA SINTETIS / SIMULASI</span>
            </div>
            <h1>Ukuran mana yang perlu disiapkan hari ini?</h1>
            <p>
                Ringkasan penjualan, bulan puncak, porsi grosir, dan prioritas tambah stok per ukuran
                untuk membantu rencana jahit Toko Seragam Sekolah Asis Amal Mulia. Halaman ini memakai
                <strong>data simulasi terkalibrasi</strong> dari katalog toko, tanpa nama atau identitas pembeli.
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    # -----------------------------------------------------------------------
    # Status sumber data dan peringatan mode cadangan
    # -----------------------------------------------------------------------
    synced_safe = html.escape(bundle.synced_at_wib)
    forecast_note = (
        f"Awal prediksi AI: {html.escape(bundle.forecast_start_date)}"
        if bundle.forecast_start_date
        else "Batas minimum memakai nilai bawaan produk"
    )
    if bundle.source_mode == "live_postgres":
        st.markdown(
            f"""
            <div class="ds-source-bar">
                <div><span class="ds-pill ds-pill-live">PostgreSQL Langsung</span>
                &nbsp; Tersambung ke database demo (mode baca saja). {forecast_note}.</div>
                <div><strong>Sinkronisasi terakhir:</strong> {synced_safe}</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    elif bundle.source_mode == "bundled_csv":
        st.markdown(
            f"""
            <div class="ds-source-bar">
                <div><span class="ds-pill ds-pill-csv">Snapshot CSV Lokal</span>
                &nbsp; Berjalan mandiri tanpa database (<code>DATABASE_URL</code> belum diatur). {forecast_note}.</div>
                <div><strong>Snapshot diperbarui:</strong> {synced_safe}</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    elif bundle.source_mode == "cached_db_fallback":
        st.warning(
            f"**Mode Cadangan (Cache Database Terakhir)** — Database PostgreSQL sedang tidak dapat dihubungi. "
            f"Dasbor tetap menampilkan **salinan terakhir dari database** (sinkronisasi terakhir: **{bundle.synced_at_wib}**). "
            f"Keterangan: {bundle.fallback_reason}",
            icon="⚠️",
        )
    else:
        st.warning(
            f"**Mode Cadangan (Snapshot CSV Lokal)** — Database PostgreSQL sedang tidak dapat dihubungi dan belum ada simpanan sesi sebelumnya. "
            f"Dasbor beralih ke **salinan berkas CSV lokal** (terakhir diperbarui: **{bundle.synced_at_wib}**). "
            f"Keterangan: {bundle.fallback_reason}",
            icon="⚠️",
        )

    # -----------------------------------------------------------------------
    # Hitung ringkasan sesuai filter dan tangani tanggal terbalik / hasil kosong
    # -----------------------------------------------------------------------
    result = analyze_dashboard(
        bundle=bundle,
        start_date=start_date,
        end_date=end_date,
        school_levels=selected_schools,
        categories=selected_categories,
        statuses=selected_statuses,
        abc_groups=selected_abc,
    )

    if result["state"] == "invalid_dates":
        st.error(result["message"], icon="🚫")
        return

    if result["state"] == "empty":
        st.info(result["message"], icon="ℹ️")
        stock_summary = result["stock_summary"]
        if stock_summary["total_skus"] > 0:
            st.caption(
                f"Katalog sesuai filter tetap mencatat {format_id_int(stock_summary['total_skus'])} SKU: "
                f"{stock_summary['kritis_count']} KRITIS, {stock_summary['menipis_count']} MENIPIS, "
                f"{stock_summary['aman_count']} AMAN."
            )
        return

    kpis = result["kpis"]
    stock = result["stock_summary"]
    primary_unit = kpis["primary_unit"]
    primary_unit_long = unit_label_long(primary_unit)

    # -----------------------------------------------------------------------
    # Kartu ringkasan utama (satuan pcs dan bks dipisah)
    # -----------------------------------------------------------------------
    if primary_unit == "pcs":
        wh_pct_str = format_id_pct(kpis["wholesale_pcs_pct"])
        wh_sub = (
            f"{format_id_int(kpis['wholesale_pcs'])} grosir · "
            f"{format_id_int(kpis['retail_pcs'])} eceran (pcs)"
        )
        wh_title = "Porsi Grosir (pcs)"
    else:
        wh_pct_str = format_id_pct(kpis["wholesale_bks_pct"])
        wh_sub = (
            f"{format_id_int(kpis['wholesale_bks'])} grosir · "
            f"{format_id_int(kpis['retail_bks'])} eceran (bks)"
        )
        wh_title = "Porsi Grosir (bks)"

    alert_card_class = "ds-kpi-card ds-kpi-alert" if stock["kritis_count"] > 0 else "ds-kpi-card"

    st.markdown(
        f"""
        <div class="ds-kpi-grid">
            <div class="ds-kpi-card">
                <div class="ds-kpi-label">Nota Unik</div>
                <div class="ds-kpi-value">{format_id_int(kpis['unique_notes'])}</div>
                <div class="ds-kpi-sub">Periode {html.escape(result['start_iso'])} s.d. {html.escape(result['end_iso'])}</div>
            </div>
            <div class="ds-kpi-card">
                <div class="ds-kpi-label">Pakaian Terjual (pcs)</div>
                <div class="ds-kpi-value">{format_id_int(kpis['total_pcs'])} <span style="font-size:0.95rem;font-weight:650;">pcs</span></div>
                <div class="ds-kpi-sub">Satuan potong (dipisah dari bks)</div>
            </div>
            <div class="ds-kpi-card">
                <div class="ds-kpi-label">Atribut Terjual (bks)</div>
                <div class="ds-kpi-value">{format_id_int(kpis['total_bks'])} <span style="font-size:0.95rem;font-weight:650;">bks</span></div>
                <div class="ds-kpi-sub">Satuan bungkus (dipisah dari pcs)</div>
            </div>
            <div class="ds-kpi-card">
                <div class="ds-kpi-label">{html.escape(wh_title)}</div>
                <div class="ds-kpi-value">{html.escape(wh_pct_str)}</div>
                <div class="ds-kpi-sub">{html.escape(wh_sub)}</div>
            </div>
            <div class="{alert_card_class}">
                <div class="ds-kpi-label">Status Stok Katalog</div>
                <div class="ds-kpi-value">{format_id_int(stock['kritis_count'])} KRITIS</div>
                <div class="ds-kpi-sub">{format_id_int(stock['menipis_count'])} MENIPIS · {format_id_int(stock['aman_count'])} AMAN</div>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    # Ringkasan bahasa polos untuk Ibu Iis
    kritis_list_text = (
        ", ".join(stock["kritis_skus"]) if stock["kritis_skus"] else "tidak ada"
    )
    st.markdown(
        f"""
        <div class="ds-summary-box">
            <strong>Kesimpulan cepat dari pilihanmu:</strong>
            <strong>{html.escape(kpis['peak_month_label'])}</strong> mencatat penjualan tertinggi
            (<strong>{format_id_int(kpis['peak_month_qty'])} {primary_unit_long}</strong>).
            Varian terlaris adalah <strong>{html.escape(kpis['top_sku_name'])}</strong>
            (<code>{html.escape(kpis['top_sku_code'])}</code>) sebanyak
            <strong>{format_id_int(kpis['top_sku_qty'])} {primary_unit_long}</strong>.
            Pada katalog sesuai filter terdapat <strong>{format_id_int(stock['kritis_count'])} varian KRITIS</strong>
            ({html.escape(kritis_list_text)}) dan <strong>{format_id_int(stock['menipis_count'])} varian MENIPIS</strong>.
        </div>
        """,
        unsafe_allow_html=True,
    )

    # -----------------------------------------------------------------------
    # Bagian 1 (Q1) — Produk terlaris, lambat laku, dan kelompok ABC
    # -----------------------------------------------------------------------
    st.subheader("1. Produk paling laris, lambat laku & kelompok ABC")
    st.markdown(
        '<p class="ds-section-note"><strong>Kelompok kecepatan ABC per satuan:</strong> '
        "<strong>Cepat</strong> untuk penyumbang 70% penjualan pertama, <strong>Sedang</strong> untuk 20% berikutnya, "
        "dan <strong>Lambat</strong> untuk 10% sisanya atau belum terjual pada periode ini.</p>",
        unsafe_allow_html=True,
    )

    abc_counts = result["abc_counts"]
    st.markdown(
        f"""
        <div class="ds-abc-strip">
            <div class="ds-abc-card">
                <span class="ds-pill ds-badge-cepat">Cepat (A)</span>
                <div style="font-size:1.35rem;font-weight:800;margin-top:0.35rem;">{format_id_int(abc_counts['Cepat'])} SKU</div>
                <div class="ds-kpi-sub">Prioritas utama jaga stok &amp; rencana jahit</div>
            </div>
            <div class="ds-abc-card">
                <span class="ds-pill ds-badge-sedang">Sedang (B)</span>
                <div style="font-size:1.35rem;font-weight:800;margin-top:0.35rem;">{format_id_int(abc_counts['Sedang'])} SKU</div>
                <div class="ds-kpi-sub">Permintaan stabil; pantau menjelang tahun ajaran baru</div>
            </div>
            <div class="ds-abc-card">
                <span class="ds-pill ds-badge-lambat">Lambat (C)</span>
                <div style="font-size:1.35rem;font-weight:800;margin-top:0.35rem;">{format_id_int(abc_counts['Lambat'])} SKU</div>
                <div class="ds-kpi-sub">{format_id_int(kpis['zero_sold_count'])} SKU belum terjual pada periode ini — hindari kelebihan stok</div>
            </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    col_fast, col_slow = st.columns([1.25, 1.0])
    with col_fast:
        st.markdown(f"**10 Varian Terlaris ({primary_unit_long} / `{primary_unit}`)**")
        top_df = result["top_pcs"] if primary_unit == "pcs" else result["top_bks"]
        if len(top_df) > 0:
            st.altair_chart(_render_top_movers_chart(top_df, primary_unit), theme=None, width="stretch")
        if primary_unit == "pcs" and len(result["top_bks"]) > 0:
            with st.expander(f"Lihat juga atribut terlaris ({format_id_int(kpis['total_bks'])} bks)"):
                st.altair_chart(_render_top_movers_chart(result["top_bks"], "bks"), theme=None, width="stretch")

    with col_slow:
        st.markdown("**15 Varian Paling Lambat Laku (Urut Stok Mengendap Terbanyak)**")
        slow_display = result["slow_movers"][
            ["sku_code", "nama_tampil", "unit", "kelompok", "terjual", "current_stock"]
        ].rename(
            columns={
                "sku_code": "SKU",
                "nama_tampil": "Produk & Ukuran",
                "unit": "Satuan",
                "kelompok": "ABC",
                "terjual": "Terjual",
                "current_stock": "Stok",
            }
        )
        st.dataframe(slow_display, width="stretch", hide_index=True, height=340)

    # -----------------------------------------------------------------------
    # Bagian 2 (Q2) — Tren penjualan bulanan
    # -----------------------------------------------------------------------
    st.subheader("2. Kapan penjualan ramai? (Tren Bulanan)")
    st.markdown(
        '<p class="ds-section-note">Penjualan pakaian (<code>pcs</code>) dan atribut (<code>bks</code>) '
        "ditampilkan pada tab terpisah supaya satuannya tidak tercampur. Batang hijau tua menandai bulan tertinggi.</p>",
        unsafe_allow_html=True,
    )

    has_pcs = len(result["monthly_pcs"]) > 0
    has_bks = len(result["monthly_bks"]) > 0
    if has_pcs and has_bks:
        tab_pcs, tab_bks = st.tabs(
            [
                f"Pakaian — potong / pcs ({format_id_int(kpis['total_pcs'])} pcs)",
                f"Atribut — bungkus / bks ({format_id_int(kpis['total_bks'])} bks)",
            ]
        )
        with tab_pcs:
            st.altair_chart(_render_monthly_chart(result["monthly_pcs"], "pcs"), theme=None, width="stretch")
        with tab_bks:
            st.altair_chart(_render_monthly_chart(result["monthly_bks"], "bks"), theme=None, width="stretch")
    elif has_pcs:
        st.altair_chart(_render_monthly_chart(result["monthly_pcs"], "pcs"), theme=None, width="stretch")
    elif has_bks:
        st.altair_chart(_render_monthly_chart(result["monthly_bks"], "bks"), theme=None, width="stretch")

    # -----------------------------------------------------------------------
    # Bagian 3 (Q3) — Peringatan stok kritis dan menipis
    # -----------------------------------------------------------------------
    st.subheader("3. Daftar peringatan stok kritis & menipis")
    st.markdown(
        '<p class="ds-section-note"><strong>Aturan status stok:</strong> '
        "<strong>KRITIS</strong> bila stok ≤ setengah batas minimum (dibulatkan ke bawah, termasuk stok 0); "
        "<strong>MENIPIS</strong> bila di atas setengah hingga sama dengan batas minimum; "
        "<strong>AMAN</strong> bila di atas batas minimum.</p>",
        unsafe_allow_html=True,
    )

    urgent_df = stock["urgent_df"]
    if len(urgent_df) == 0:
        st.success(
            "Semua varian pada pilihan filter saat ini berstatus AMAN — belum ada barang kritis atau menipis.",
            icon="✅",
        )
    else:
        st.caption(
            f"Total kebutuhan tambah pada daftar peringatan ini: "
            f"**{format_id_int(stock['restock_pcs_total'])} pcs** pakaian dan "
            f"**{format_id_int(stock['restock_bks_total'])} bks** atribut "
            f"({format_id_int(stock['restock_sku_count'])} SKU perlu dipesan)."
        )
        urgent_view = urgent_df[
            [
                "sku_code",
                "nama_tampil",
                "school_level",
                "alert_status",
                "kelompok",
                "terjual",
                "current_stock",
                "min_stock",
                "order_up_to",
                "usulan_tambah_teks",
            ]
        ].rename(
            columns={
                "sku_code": "SKU",
                "nama_tampil": "Produk & Ukuran",
                "school_level": "Jenjang",
                "alert_status": "Status",
                "kelompok": "ABC",
                "terjual": "Terjual",
                "current_stock": "Stok",
                "min_stock": "Minimum",
                "order_up_to": "Sasaran",
                "usulan_tambah_teks": "Usulan Tambah",
            }
        )
        st.dataframe(urgent_view, width="stretch", hide_index=True)

    # -----------------------------------------------------------------------
    # Bagian 4 (Q4) — Porsi grosir vs eceran dan kelompok pembeli
    # -----------------------------------------------------------------------
    st.subheader("4. Perbandingan grosir vs eceran & segmen pembeli")
    st.markdown(
        '<p class="ds-section-note">Harga grosir berlaku per baris barang mulai pembelian 11 unit, '
        "sehingga pembeli umum juga bisa memperoleh harga grosir. Kelompok pembeli diringkas tanpa nama pelanggan.</p>",
        unsafe_allow_html=True,
    )

    price_df = result["price_split_pcs"] if primary_unit == "pcs" else result["price_split_bks"]
    seg_df = result["segment_pcs"] if primary_unit == "pcs" else result["segment_bks"]

    col_q4a, col_q4b = st.columns(2)
    with col_q4a:
        st.markdown(f"**Porsi Harga Eceran vs Grosir (`{primary_unit}`)**")
        if len(price_df) > 0:
            st.altair_chart(_render_price_split_chart(price_df, primary_unit), theme=None, width="stretch")
            for _, row in price_df.iterrows():
                st.caption(
                    f"• **{row['jenis_harga']}**: {format_id_int(row['qty'])} {primary_unit_long} "
                    f"({format_id_pct(row['persen'])})"
                )

    with col_q4b:
        st.markdown(f"**Porsi Segmen Pembeli: UMUM vs PG / SEK (`{primary_unit}`)**")
        if len(seg_df) > 0:
            st.altair_chart(_render_segment_chart(seg_df, primary_unit), theme=None, width="stretch")
            mitra_qty = int(seg_df.loc[seg_df["segmen_kode"].isin(["PG", "SEK"]), "qty"].sum())
            total_seg = int(seg_df["qty"].sum())
            mitra_pct = (100.0 * mitra_qty / total_seg) if total_seg > 0 else 0.0
            st.caption(
                f"Total mitra grosir & sekolah (`PG` + `SEK`): **{format_id_int(mitra_qty)} {primary_unit_long}** "
                f"({format_id_pct(mitra_pct)})."
            )

    if primary_unit == "pcs" and kpis["total_bks"] > 0:
        st.caption(
            f"Catatan atribut (`bks`): {format_id_int(kpis['total_bks'])} bungkus terjual "
            f"({format_id_int(kpis['retail_bks'])} eceran, {format_id_int(kpis['wholesale_bks'])} grosir)."
        )

    # -----------------------------------------------------------------------
    # Bagian 5 — Tabel lengkap stok, kelompok ABC, dan usulan tambah
    # -----------------------------------------------------------------------
    st.subheader("5. Tabel lengkap stok, kelompok ABC & rekomendasi restok")
    st.markdown(
        '<p class="ds-section-note">Saat stok mencapai batas minimum atau lebih rendah, usulan tambah menghitung '
        "selisih menuju sasaran (<code>order_up_to − current_stock</code>). Bila stok masih aman, kolom menampilkan "
        f"<strong>\"{NOT_NEEDED_TEXT}\"</strong>. Selalu cek stok fisik sebelum menjahit/memesan ulang.</p>",
        unsafe_allow_html=True,
    )

    c_search, c_sort, c_only = st.columns([1.8, 1.1, 0.9])
    with c_search:
        search_query = st.text_input(
            "Cari produk, ukuran, atau kode SKU",
            placeholder="Contoh: SMA, SKU-0355, TOPI, Celana...",
        )
    with c_sort:
        sort_choice = st.selectbox(
            "Urutkan daftar",
            options=[
                "Paling mendesak",
                "Usulan tambah terbanyak",
                "Paling laris",
                "Paling lambat laku",
                "Kode SKU",
            ],
        )
    with c_only:
        only_need_restock = st.checkbox("Hanya yang perlu dipesan", value=False)

    inv_df = result["filtered_products"].copy()
    if search_query.strip():
        q_lower = search_query.strip().lower()
        mask = (
            inv_df["nama_tampil"].str.lower().str.contains(q_lower, regex=False)
            | inv_df["sku_code"].str.lower().str.contains(q_lower, regex=False)
            | inv_df["school_level"].str.lower().str.contains(q_lower, regex=False)
            | inv_df["category"].str.lower().str.contains(q_lower, regex=False)
        )
        inv_df = inv_df[mask]

    if only_need_restock:
        inv_df = inv_df[inv_df["recommended_restock_qty"] > 0]

    inv_df["_status_rank"] = inv_df["alert_status"].map(STATUS_ORDER)
    if sort_choice == "Paling mendesak":
        inv_df = inv_df.sort_values(
            ["_status_rank", "recommended_restock_qty", "terjual", "sku_code"],
            ascending=[True, False, False, True],
        )
    elif sort_choice == "Usulan tambah terbanyak":
        inv_df = inv_df.sort_values(
            ["recommended_restock_qty", "_status_rank", "sku_code"],
            ascending=[False, True, True],
        )
    elif sort_choice == "Paling laris":
        inv_df = inv_df.sort_values(["terjual", "sku_code"], ascending=[False, True])
    elif sort_choice == "Paling lambat laku":
        inv_df = inv_df.sort_values(["terjual", "sku_code"], ascending=[True, True])
    else:
        inv_df = inv_df.sort_values("sku_code", ascending=True)

    st.caption(
        f"Menampilkan **{format_id_int(len(inv_df))} varian** "
        f"({format_id_int(int((inv_df['recommended_restock_qty'] > 0).sum()))} perlu dipesan · "
        f"{format_id_int(int((inv_df['recommended_restock_qty'] <= 0).sum()))} \"{NOT_NEEDED_TEXT}\")."
    )

    table_display = inv_df[
        [
            "sku_code",
            "nama_tampil",
            "school_level",
            "category",
            "unit",
            "alert_status",
            "kelompok",
            "terjual",
            "current_stock",
            "min_stock",
            "order_up_to",
            "usulan_tambah_teks",
        ]
    ].rename(
        columns={
            "sku_code": "Kode SKU",
            "nama_tampil": "Produk & Ukuran",
            "school_level": "Jenjang",
            "category": "Jenis Produk",
            "unit": "Satuan",
            "alert_status": "Status Stok",
            "kelompok": "Kelompok ABC",
            "terjual": "Terjual",
            "current_stock": "Stok",
            "min_stock": "Minimum",
            "order_up_to": "Sasaran",
            "usulan_tambah_teks": "Usulan Tambah",
        }
    )
    st.dataframe(table_display, width="stretch", hide_index=True, height=440)

    csv_bytes = table_display.to_csv(index=False).encode("utf-8-sig")
    st.download_button(
        label="Unduh tabel stok & rekomendasi (.csv)",
        data=csv_bytes,
        file_name=f"stok_dan_restok_{result['start_iso']}_{result['end_iso']}.csv",
        mime="text/csv",
    )

    # -----------------------------------------------------------------------
    # Bagian 6 — Model Klasifikasi Risiko Permintaan & Prioritas Jahit (Model DS)
    # -----------------------------------------------------------------------
    ds_payload = load_ds_risk_predictions()
    if ds_payload is not None:
        st.subheader("6. Prediksi risiko stok & prioritas jahit 4 minggu (Model DS)")
        m_hold = ds_payload.get("metrics_holdout_2026", {})
        f1_str = f"{float(m_hold.get('f1', 0)):.4f}".replace(".", ",")
        pr_str = f"{float(m_hold.get('pr_auc', 0)):.4f}".replace(".", ",")
        roc_str = f"{float(m_hold.get('roc_auc', 0)):.4f}".replace(".", ",")
        fe_gain_pts = format_id_pct(100.0 * float(m_hold.get("f1_gain_from_fe", 0)))
        st.markdown(
            f'<p class="ds-section-note">Model klasifikasi <strong>{html.escape(str(ds_payload.get("selected_model", "")))}</strong> '
            f"(horizon <strong>{html.escape(str(ds_payload.get('period_label', '')))}</strong>) "
            f"memprediksi peluang permintaan aktif pembeli umum per SKU lalu memetakannya dengan posisi stok terkini. "
            f"Uji holdout 2026: <strong>F1 {f1_str}</strong> · <strong>PR-AUC {pr_str}</strong> · "
            f"<strong>ROC-AUC {roc_str}</strong> (naik <strong>+{fe_gain_pts} poin F1</strong> dari Feature Engineering DS).</p>",
            unsafe_allow_html=True,
        )

        risk_df = build_ds_risk_table(
            ds_payload,
            result["filtered_products"] if len(result["filtered_products"]) > 0 else bundle.products,
            selected_schools=selected_schools,
            selected_categories=selected_categories,
        )
        high_n = int((risk_df["risk_level"] == "TINGGI").sum()) if len(risk_df) else 0
        med_n = int((risk_df["risk_level"] == "SEDANG").sum()) if len(risk_df) else 0
        low_n = int((risk_df["risk_level"] == "RENDAH").sum()) if len(risk_df) else 0

        st.markdown(
            f"""
            <div class="ds-abc-strip">
                <div class="ds-abc-card">
                    <span class="ds-pill ds-badge-kritis">Risiko TINGGI</span>
                    <div style="font-size:1.35rem;font-weight:800;margin-top:0.35rem;">{format_id_int(high_n)} SKU</div>
                    <div class="ds-kpi-sub">Prioritas jahit segera (stok kritis atau menipis &amp; peluang tinggi)</div>
                </div>
                <div class="ds-abc-card">
                    <span class="ds-pill ds-badge-menipis">Risiko SEDANG</span>
                    <div style="font-size:1.35rem;font-weight:800;margin-top:0.35rem;">{format_id_int(med_n)} SKU</div>
                    <div class="ds-kpi-sub">Pantau stok &amp; siapkan bahan jahit 4 minggu ke depan</div>
                </div>
                <div class="ds-abc-card">
                    <span class="ds-pill ds-badge-aman">Risiko RENDAH</span>
                    <div style="font-size:1.35rem;font-weight:800;margin-top:0.35rem;">{format_id_int(low_n)} SKU</div>
                    <div class="ds-kpi-sub">Stok mencukupi untuk 4 minggu; belum perlu dijahit</div>
                </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        risk_pick = st.selectbox(
            "Saring tingkat risiko model DS",
            options=["Semua tingkat risiko", "TINGGI", "SEDANG", "RENDAH"],
            key="ds_risk_level_filter",
        )
        risk_shown = risk_df if risk_pick == "Semua tingkat risiko" else risk_df[risk_df["risk_level"] == risk_pick]

        if len(risk_shown) > 0:
            risk_view = risk_shown[
                [
                    "sku_code",
                    "nama_tampil",
                    "school_level",
                    "unit",
                    "abc_class",
                    "current_stock",
                    "min_stock",
                    "demand_prob_4w",
                    "risk_level",
                    "recommended_action",
                ]
            ].copy()
            risk_view["demand_prob_4w"] = risk_view["demand_prob_4w"].map(lambda v: format_id_pct(100.0 * float(v)))
            risk_view = risk_view.rename(
                columns={
                    "sku_code": "Kode SKU",
                    "nama_tampil": "Produk & Ukuran",
                    "school_level": "Jenjang",
                    "unit": "Satuan",
                    "abc_class": "ABC",
                    "current_stock": "Stok",
                    "min_stock": "Min",
                    "demand_prob_4w": "Peluang 4m",
                    "risk_level": "Risiko",
                    "recommended_action": "Rekomendasi Tindakan",
                }
            )
            st.dataframe(risk_view, width="stretch", hide_index=True, height=340)
            st.download_button(
                label="Unduh prediksi risiko SKU model DS (.csv)",
                data=risk_view.to_csv(index=False).encode("utf-8-sig"),
                file_name=f"prediksi_risiko_ds_{ds_payload.get('generated_at', '2026-12-07')}.csv",
                mime="text/csv",
            )
        else:
            st.info("Tidak ada SKU pada tingkat risiko dan filter jenjang/kategori terpilih.")

        with st.expander("Evaluasi holdout 2026, studi ablasi Feature Engineering & batasan model DS", expanded=False):
            comp_rows = ds_payload.get("model_comparison", [])
            if comp_rows:
                comp_df = pd.DataFrame(comp_rows)
                ab_chart = (
                    alt.Chart(comp_df)
                    .mark_bar(cornerRadiusTopLeft=4, cornerRadiusTopRight=4)
                    .encode(
                        x=alt.X("model:N", title="Algoritma"),
                        xOffset="feature_set:N",
                        y=alt.Y("test_f1:Q", title="Holdout 2026 F1-Score", scale=alt.Scale(domain=[0, 0.72])),
                        color=alt.Color(
                            "feature_set:N",
                            title="Set Fitur",
                            scale=alt.Scale(
                                domain=["Baseline (Tanpa FE Musiman)", "Dengan Feature Engineering DS"],
                                range=["#94ACA6", "#14796A"],
                            ),
                        ),
                        tooltip=[
                            alt.Tooltip("model:N", title="Model"),
                            alt.Tooltip("feature_set:N", title="Set Fitur"),
                            alt.Tooltip("val_f1:Q", title="Val F1 (2025)", format=".4f"),
                            alt.Tooltip("test_f1:Q", title="Test F1 (2026)", format=".4f"),
                            alt.Tooltip("test_pr_auc:Q", title="PR-AUC (2026)", format=".4f"),
                            alt.Tooltip("test_roc_auc:Q", title="ROC-AUC (2026)", format=".4f"),
                        ],
                    )
                    .properties(height=250)
                )
                st.altair_chart(_apply_light_chart_theme(ab_chart), theme=None, width="stretch")
                st.dataframe(
                    comp_df.rename(
                        columns={
                            "model": "Model",
                            "feature_set": "Set Fitur",
                            "val_f1": "Val F1 (2025)",
                            "test_f1": "Test F1 (2026)",
                            "test_precision": "Precision",
                            "test_recall": "Recall",
                            "test_pr_auc": "PR-AUC",
                            "test_roc_auc": "ROC-AUC",
                        }
                    ),
                    width="stretch",
                    hide_index=True,
                )
            st.caption(str(ds_payload.get("target_definition", "")))
            for lim in ds_payload.get("limitations", []):
                st.markdown(f"- {lim}")
            st.caption(str(ds_payload.get("synthetic_notice", "")))

    # -----------------------------------------------------------------------
    # Catatan sumber angka, akurasi model AI, dan batas penggunaan
    # -----------------------------------------------------------------------
    with st.expander("Dari mana angkanya? Akurasi model AI & batas penggunaan", expanded=False):
        eval_data = bundle.eval_summary
        acc_total, acc_cat, acc_sku = "88,3%", "81,2%", "16,3%"
        fill_rate_str = "98,4%"
        if eval_data:
            levels = {
                row.get("level", ""): row.get("Akurasi (%)")
                for row in eval_data.get("level_unit_umum_uji", [])
            }
            if levels.get("Total toko (bulanan)") is not None:
                acc_total = format_id_pct(float(levels["Total toko (bulanan)"]))
            if levels.get("Per kategori (bulanan)") is not None:
                acc_cat = format_id_pct(float(levels["Per kategori (bulanan)"]))
            if levels.get("Per SKU (bulanan)") is not None:
                acc_sku = format_id_pct(float(levels["Per SKU (bulanan)"]))
            bt = eval_data.get("stok_minimum", {}).get("backtest_2026", [])
            if bt and bt[0].get("fill_rate") is not None:
                fill_rate_str = format_id_pct(float(bt[0]["fill_rate"]))

        st.markdown(
            f"""
            - **Data simulasi katalog toko:** Paket demo ini berisi 401 SKU katalog dengan transaksi
              simulasi dari 2 Jan 2023 sampai 6 Des 2026. Nama pembeli, nomor telepon, catatan kasir,
              dan kode pelanggan perorangan tidak dimuat di halaman ini.
            - **Skor prediksi model AI (`100% − WAPE`, uji bulanan pembeli umum Jan–Nov 2026):**
              - Total toko (bulanan): **{acc_total}**
              - Per kategori (bulanan): **{acc_cat}**
              - Per SKU / ukuran (bulanan): **{acc_sku}**
              - Gunakan angka tingkat kategori atau total toko untuk mengatur kapasitas konveksi.
                Untuk jumlah jahit per ukuran, cocokkan lagi dengan stok fisik dan pesanan pasti sekolah.
            - **Aturan batas minimum dan usulan tambah:** Memakai kebijakan `(s, S)` dari distribusi
              Negative Binomial kuantil 95% (cakupan 30 hari untuk `min_stock`, sasaran 37 hari untuk `order_up_to`,
              target layanan 95%, tingkat pemenuhan uji simulasi {fill_rate_str}, waktu tunggu konveksi
              7 hari di bulan biasa dan 14 hari pada Mei–Juli). Aturan ini menggantikan rumus waktu tunggu
              manual dari rencana awal.
            - **Satuan barang:** `pcs` (potong pakaian, 397 SKU) dan `bks` (bungkus atribut, 4 SKU)
              selalu dihitung terpisah.
            """
        )

    st.markdown(
        f"""
        <div class="ds-footer">
            Dasbor Analisis Data Science · A26-CS070 Asis Amal Mulia · <strong>DATA SINTETIS / SIMULASI</strong> ·
            <code>pcs</code> = potong pakaian, <code>bks</code> = bungkus atribut ·
            Sinkronisasi/snapshot: {synced_safe}.
        </div>
        """,
        unsafe_allow_html=True,
    )


if __name__ == "__main__":
    render_app()
