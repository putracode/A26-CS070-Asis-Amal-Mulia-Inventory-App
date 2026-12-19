"""Model Klasifikasi Risiko Permintaan Aktif & Prioritas Jahit 4 Minggu per SKU.

Paket Data Science A26-CS070 · Toko Seragam Sekolah Asis Amal Mulia Family.

Prinsip anti-kebocoran (zero-leakage) yang ditegakkan lewat assert:
1. Seluruh fitur lag & rolling pada minggu t hanya memakai minggu masa lalu (< t).
2. Statistik historis SKU (`sku_past_share_in_category`, `sku_past_abc_tier`, dll.)
   dihitung khusus dari tahun-tahun kalender sebelumnya yang sudah selesai dan
   dibatasi maksimal akhir periode latih (<= 2025-12-29), sehingga tidak pernah
   membaca minggu uji 2026 maupun minggu target pada tahun yang sama.
3. Kolom stok posisi Desember 2026 (`current_stock`, `min_stock`, `order_up_to`)
   TIDAK PERNAH dimasukkan sebagai fitur pelatihan maupun pengujian model, dan
   hanya digabungkan pada tahap pemetaan tingkat risiko operasional per 7 Des 2026.
4. Pemilihan model pemenang dan ambang probabilitas optimal F1 dilakukan sepenuhnya
   pada validasi temporal 2025 (`2025-01-06`..`2025-12-08`), lalu model dilatih ulang
   pada seluruh jendela latih 2024–2025 (`<= 2025-12-08`) dan diuji sekali pada
   holdout 2026 (`2026-01-05`..`2026-11-09`).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

if not __debug__:
    raise RuntimeError("Jalankan tanpa -O agar seluruh assert anti-kebocoran aktif.")

# ---------------------------------------------------------------------------
# Konstanta jalur, jadwal temporal, dan aturan risiko bersama
# ---------------------------------------------------------------------------
BASE = Path(__file__).resolve().parent
HASIL = BASE / "hasil"
BUKTI = BASE / "bukti"
HANDOFF = BASE.parent / "handoff"

RANDOM_STATE = 42
TARGET_NAME = "prioritas_jahit_4m"
TARGET_THRESHOLD_UNITS = 2
HORIZON_WEEKS = 4
GENERATED_AT = "2026-12-07"
PERIOD_LABEL = "7 Des 2026 – 3 Jan 2027"
SYNTHETIC_NOTICE = (
    "Prediksi dilatih pada data transaksi simulasi terkalibrasi (2023–2025) "
    "dan diuji pada holdout 2026; tetap konfirmasi stok fisik gudang sebelum menjahit."
)

PANEL_START = pd.Timestamp("2023-01-02")
PANEL_END = pd.Timestamp("2026-11-30")
SCORE_WEEK = pd.Timestamp("2026-12-07")

TRAIN_START = pd.Timestamp("2024-01-01")
TRAIN_INNER_END = pd.Timestamp("2024-12-09")  # target t..t+3 berakhir 2024-12-30
VAL_START = pd.Timestamp("2025-01-06")
VAL_END = pd.Timestamp("2025-12-08")          # target t..t+3 berakhir 2025-12-29
TRAIN_FULL_END = pd.Timestamp("2025-12-08")   # target t..t+3 berakhir 2025-12-29
TEST_START = pd.Timestamp("2026-01-05")
TEST_END = pd.Timestamp("2026-11-09")         # target t..t+3 berakhir 2026-11-30

STATS_CUTOFF_2023 = pd.Timestamp("2023-12-25")
STATS_CUTOFF_2024 = pd.Timestamp("2024-12-30")
STATS_CUTOFF_2025 = pd.Timestamp("2025-12-29")

SET_BASELINE = "Baseline (Tanpa FE Musiman)"
SET_FE = "Dengan Feature Engineering DS"

BASE_CAT_COLS = ["category", "school_level", "unit"]
BASE_NUM_COLS = [
    "retail_price",
    "wholesale_discount_pct",
    "lag_1w",
    "lag_2w",
    "rolling_sum_4w",
    "rolling_sum_8w",
    "active_weeks_last_8w",
]

FE_CAT_COLS = BASE_CAT_COLS + ["sku_past_abc_tier"]
FE_NUM_COLS = BASE_NUM_COLS + [
    "sin_week",
    "cos_week",
    "weeks_to_july_peak",
    "abs_weeks_to_july_peak",
    "upcoming_peak_school_weeks",
    "school_peak_horizon_intensity",
    "is_may_july_horizon",
    "seasonal_same_4w_last_year",
    "cat_seasonal_4w_ly",
    "cat_seasonal_index",
    "sku_past_share_in_category",
    "sku_hist_mean_w",
    "sku_hist_active_rate",
    "expected_seasonal_sku_4w",
    "log_expected_seasonal_sku_4w",
    "log_seasonal_same_4w_ly",
    "rolling_sum_52w",
    "log_rolling_sum_52w",
    "active_weeks_last_52w",
]

FORBIDDEN_FEATURE_COLS = {
    "current_stock",
    "min_stock",
    "order_up_to",
    "alert_status",
    "recommended_restock_qty",
    "units_umum",
    "units_mitra",
    "target_sum_4w",
    TARGET_NAME,
    "terjual",
    "kelompok",
}

RISK_ORDER = {"TINGGI": 0, "SEDANG": 1, "RENDAH": 2}
RECOMMENDED_ACTIONS = {
    "TINGGI": "Prioritas jahit segera (stok tipis / peluang permintaan 4 minggu tinggi)",
    "SEDANG": "Pantau & siapkan bahan jahit 4 minggu ke depan",
    "RENDAH": "Stok mencukupi; belum perlu dijahit",
}

FEATURE_ENGINEERING_SUMMARY = [
    {
        "feature_group": "Kalender Siklikal Mingguan",
        "description": (
            "Transformasi sinus & kosinus minggu dalam tahun (sin_week, cos_week) pada titik "
            "tengah horizon 4 minggu [t..t+3] untuk menangkap pola musiman berulang."
        ),
    },
    {
        "feature_group": "Jendela Lonjakan Tahun Ajaran Baru",
        "description": (
            "Jarak terhadap puncak pertengahan Juli (weeks_to_july_peak, abs_weeks_to_july_peak), "
            "jumlah minggu puncak dalam [t..t+3] (upcoming_peak_school_weeks), intensitas puncak "
            "(school_peak_horizon_intensity), dan indikator horizon Mei–Juli (is_may_july_horizon)."
        ),
    },
    {
        "feature_group": "Lag Musiman Tahunan & Indeks Kategori",
        "description": (
            "Permintaan SKU periode 4 minggu yang sama tahun lalu diperhalus ±1 minggu "
            "(seasonal_same_4w_last_year, log_seasonal_same_4w_ly), indeks musiman kategori "
            "(cat_seasonal_4w_ly, cat_seasonal_index), serta histori 52 minggu terakhir (< t)."
        ),
    },
    {
        "feature_group": "Kecepatan Historis & Pangsa SKU per Kategori",
        "description": (
            "Pangsa SKU di kategorinya (sku_past_share_in_category), kelas ABC historis "
            "(sku_past_abc_tier), rata-rata & frekuensi aktif historis, serta interaksi ekspektasi "
            "musiman (expected_seasonal_sku_4w) yang dihitung ketat dari tahun latih sebelumnya."
        ),
    },
]

LIMITATIONS = [
    (
        "Model dilatih pada data transaksi simulasi terkalibrasi (2023–2025) dan diuji pada "
        "holdout 2026; hasil belum mewakili performa transaksi kasir nyata sebelum UAT toko."
    ),
    (
        "Permintaan eceran per SKU/ukuran bersifat jarang (intermittent), sehingga probabilitas "
        "perlu dibaca sebagai prioritas relatif bersama prakiraan agregat kategori/toko AI."
    ),
    (
        "Riwayat mutasi stok harian (stock_movements) tidak tersedia di CSV handoff, sehingga "
        "current_stock Desember 2026 hanya dipakai pada pemetaan risiko operasional, bukan pelatihan."
    ),
    (
        "Pesanan grosir/sekolah mendadak (mitra PG/SEK) berada di luar target pembeli umum; "
        "selalu konfirmasi stok fisik gudang dan pesanan pasti sekolah sebelum menjahit."
    ),
]


def classify_operational_risk(
    current_stock: int, min_stock: int, demand_prob_4w: float
) -> tuple[str, str]:
    """Aturan tingkat risiko operasional bersama (identik dengan implementasi Node.js backend)."""
    cs = int(current_stock)
    ms = int(min_stock)
    p = round(float(demand_prob_4w), 4)
    if (
        (cs <= (ms // 2))
        or (cs <= ms and p >= 0.35)
        or (p >= 0.65 and cs <= ms + 2)
    ):
        risk = "TINGGI"
    elif (cs <= ms) or (p >= 0.40):
        risk = "SEDANG"
    else:
        risk = "RENDAH"
    return risk, RECOMMENDED_ACTIONS[risk]


def load_inputs() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Muat berkas handoff, split mingguan olah.py, serta stok/ABC terbaru."""
    products = pd.read_csv(HANDOFF / "products.csv", keep_default_na=False)
    transactions = pd.read_csv(HANDOFF / "transactions.csv", keep_default_na=False)
    items = pd.read_csv(HANDOFF / "transaction_items.csv", keep_default_na=False)
    train_gz = pd.read_csv(HASIL / "train_sku_mingguan.csv.gz")
    test_gz = pd.read_csv(HASIL / "test_sku_mingguan.csv.gz")
    stock_pred = pd.read_csv(BUKTI / "stok_prediksi.csv", keep_default_na=False)
    prod_stock = pd.read_csv(HASIL / "produk_dan_stok.csv", keep_default_na=False)

    assert len(products) == 401, f"Harusnya 401 SKU, dapat {len(products)}"
    assert len(stock_pred) == 401, f"Harusnya 401 baris stok_prediksi, dapat {len(stock_pred)}"
    assert len(prod_stock) == 401, f"Harusnya 401 baris produk_dan_stok, dapat {len(prod_stock)}"
    return products, transactions, items, train_gz, test_gz, stock_pred, prod_stock


def build_weekly_panel(
    products: pd.DataFrame,
    transactions: pd.DataFrame,
    items: pd.DataFrame,
    train_gz: pd.DataFrame,
    test_gz: pd.DataFrame,
) -> pd.DataFrame:
    """Bangun panel mingguan lengkap 2023-01-02..2026-11-30 + baris skor 2026-12-07."""
    merged = items.merge(
        transactions[["transaction_code", "transaction_date", "customer_code"]],
        on="transaction_code",
        validate="m:1",
    )
    merged["week_start"] = (
        pd.to_datetime(merged["transaction_date"]).dt.to_period("W-SUN").dt.start_time
    )
    merged["segmen"] = np.where(
        merged["customer_code"] == "UMUM", "units_umum", "units_mitra"
    )

    all_weeks = pd.date_range(PANEL_START, PANEL_END, freq="W-MON")
    agg = (
        merged.groupby(["week_start", "sku_code", "segmen"])["quantity"]
        .sum()
        .unstack(fill_value=0)
    )
    full_idx = pd.MultiIndex.from_product(
        [all_weeks, products["sku_code"]], names=["week_start", "sku_code"]
    )
    panel = agg.reindex(full_idx, fill_value=0).reset_index()

    # Assert kecocokan 100% dengan train_sku_mingguan & test_sku_mingguan dari olah.py
    for split_name, gz in [("train", train_gz), ("test", test_gz)]:
        g = gz.copy()
        g["week_start"] = pd.to_datetime(g["week_start"])
        chk = g.merge(
            panel, on=["week_start", "sku_code"], suffixes=("_gz", "_pan"), validate="1:1"
        )
        assert len(chk) == len(g), f"Jumlah baris {split_name} tidak cocok"
        assert (chk["units_umum_gz"] == chk["units_umum_pan"]).all(), (
            f"Selisih units_umum pada {split_name}_sku_mingguan"
        )
        assert (chk["units_mitra_gz"] == chk["units_mitra_pan"]).all(), (
            f"Selisih units_mitra pada {split_name}_sku_mingguan"
        )

    # Tambahkan minggu skor operasional 2026-12-07 dengan nilai aktual NaN
    score_rows = pd.DataFrame(
        {
            "week_start": SCORE_WEEK,
            "sku_code": products["sku_code"].values,
            "units_mitra": np.nan,
            "units_umum": np.nan,
        }
    )
    panel = pd.concat([panel, score_rows], ignore_index=True)

    # Gabungkan atribut statis katalog (TANPA current_stock / min_stock!)
    static_cols = products[
        ["sku_code", "category", "school_level", "unit", "retail_price", "wholesale_price"]
    ].copy()
    static_cols["retail_price"] = static_cols["retail_price"].astype(float)
    static_cols["wholesale_price"] = static_cols["wholesale_price"].astype(float)
    static_cols["wholesale_discount_pct"] = (
        static_cols["retail_price"] - static_cols["wholesale_price"]
    ) / static_cols["retail_price"]

    panel = panel.merge(
        static_cols[
            ["sku_code", "category", "school_level", "unit", "retail_price", "wholesale_discount_pct"]
        ],
        on="sku_code",
        validate="m:1",
    )
    panel = panel.sort_values(["sku_code", "week_start"]).reset_index(drop=True)
    return panel


def build_calendar_table(weeks: np.ndarray) -> pd.DataFrame:
    """Fitur kalender deterministik untuk jendela horizon [t..t+3]."""
    school_anchors = {yr: pd.Timestamp(f"{yr}-07-15") for yr in range(2022, 2029)}
    rows: list[dict[str, Any]] = []
    for raw_w in weeks:
        w = pd.Timestamp(raw_w)
        horizon_weeks = [w + pd.Timedelta(days=7 * k) for k in range(HORIZON_WEEKS)]
        mid = w + pd.Timedelta(days=10.5)
        woy = mid.isocalendar().week

        dists = [
            (mid - school_anchors[yr]).days / 7.0
            for yr in (mid.year - 1, mid.year, mid.year + 1)
        ]
        weeks_to_july_peak = min(dists, key=lambda d: abs(d))

        peak_weights: list[float] = []
        peak_count = 0
        may_july_count = 0
        for hw in horizon_weeks:
            hd = min(
                (hw - school_anchors[yr]).days / 7.0
                for yr in (hw.year - 1, hw.year, hw.year + 1)
            )
            peak_weights.append(float(np.exp(-0.5 * (hd / 2.6) ** 2)))
            if -6.0 <= hd <= 3.0:
                peak_count += 1
            if hw.month in (5, 6, 7):
                may_july_count += 1

        rows.append(
            {
                "week_start": w,
                "sin_week": float(np.sin(2.0 * np.pi * woy / 52.1775)),
                "cos_week": float(np.cos(2.0 * np.pi * woy / 52.1775)),
                "weeks_to_july_peak": float(weeks_to_july_peak),
                "abs_weeks_to_july_peak": float(abs(weeks_to_july_peak)),
                "upcoming_peak_school_weeks": float(peak_count),
                "school_peak_horizon_intensity": float(np.mean(peak_weights)),
                "is_may_july_horizon": 1.0 if may_july_count > 0 else 0.0,
            }
        )
    return pd.DataFrame(rows)


def engineer_causal_features(panel_in: pd.DataFrame) -> pd.DataFrame:
    """Bangun target dan seluruh fitur lag/rolling/kalender secara ketat kausal (< t)."""
    df = panel_in.sort_values(["sku_code", "week_start"]).reset_index(drop=True).copy()
    g = df.groupby("sku_code")["units_umum"]

    # Target masa depan 4 minggu: sum(units_umum[t : t+4]) >= 2
    df["target_sum_4w"] = g.transform(lambda s: s.rolling(HORIZON_WEEKS).sum().shift(-(HORIZON_WEEKS - 1)))
    df["target_end_week"] = df["week_start"] + pd.Timedelta(days=7 * (HORIZON_WEEKS - 1))
    df[TARGET_NAME] = (df["target_sum_4w"] >= TARGET_THRESHOLD_UNITS).astype(float)
    df.loc[df["target_sum_4w"].isna(), TARGET_NAME] = np.nan

    # Fitur historis jangka pendek (Baseline Set Fitur A) — ketat < t lewat shift(1)
    df["lag_1w"] = g.shift(1)
    df["lag_2w"] = g.shift(2)
    df["rolling_sum_4w"] = g.transform(lambda s: s.shift(1).rolling(4).sum())
    df["rolling_sum_8w"] = g.transform(lambda s: s.shift(1).rolling(8).sum())
    df["active_weeks_last_8w"] = g.transform(lambda s: s.shift(1).gt(0).rolling(8).sum())

    # Fitur kalender deterministik [t..t+3]
    cal_df = build_calendar_table(df["week_start"].unique())
    df = df.merge(cal_df, on="week_start", validate="m:1")

    # Lag musiman tahunan diperhalus +-1 minggu: [t-53..t-48] -> skala 4 minggu (ketat <= t-48 < t)
    df["seasonal_same_4w_last_year"] = g.transform(
        lambda s: s.shift(48).rolling(6, min_periods=1).mean() * 4.0
    )
    df["log_seasonal_same_4w_ly"] = np.log1p(df["seasonal_same_4w_last_year"])
    df["rolling_sum_52w"] = g.transform(lambda s: s.shift(1).rolling(52, min_periods=26).sum())
    df["log_rolling_sum_52w"] = np.log1p(df["rolling_sum_52w"])
    df["active_weeks_last_52w"] = g.transform(
        lambda s: s.shift(1).gt(0).rolling(52, min_periods=26).sum()
    )

    # Indeks permintaan musiman kategori dari tahun sebelumnya (ketat < t)
    cat_wk = (
        df.groupby(["category", "week_start"], as_index=False)["units_umum"]
        .sum(min_count=1)
        .sort_values(["category", "week_start"])
    )
    cg = cat_wk.groupby("category")["units_umum"]
    cat_wk["cat_seasonal_4w_ly"] = cg.transform(
        lambda s: s.shift(48).rolling(6, min_periods=1).mean() * 4.0
    )
    cat_wk["cat_trailing_4w_avg"] = cg.transform(
        lambda s: s.shift(1).rolling(52, min_periods=26).mean() * 4.0
    )
    cat_wk["cat_seasonal_index"] = cat_wk["cat_seasonal_4w_ly"] / (
        cat_wk["cat_trailing_4w_avg"] + 1e-6
    )

    df = df.merge(
        cat_wk[["category", "week_start", "cat_seasonal_4w_ly", "cat_seasonal_index"]],
        on=["category", "week_start"],
        validate="m:1",
    )
    return df


def compute_past_sku_stats(panel: pd.DataFrame, cutoff_date: pd.Timestamp) -> pd.DataFrame:
    """Hitung pangsa kategori & kelas ABC historis SKU khusus dari minggu <= cutoff_date."""
    hist = panel[panel["week_start"] <= cutoff_date].copy()
    assert hist["units_umum"].notna().all(), "Histori statistik SKU mengandung NaN"
    assert hist["week_start"].max() <= cutoff_date, "Melewati batas tanggal histori"

    sku_tot = hist.groupby(["sku_code", "category", "unit"], as_index=False)["units_umum"].agg(
        sku_hist_sum="sum",
        sku_hist_mean_w="mean",
        sku_hist_active_rate=lambda s: float((s > 0).mean()),
    )
    cat_tot = sku_tot.groupby("category")["sku_hist_sum"].transform("sum")
    sku_tot["sku_past_share_in_category"] = np.where(
        cat_tot > 0, sku_tot["sku_hist_sum"] / cat_tot, 0.0
    )
    sku_tot = sku_tot.sort_values(
        ["unit", "sku_hist_sum", "sku_code"], ascending=[True, False, True]
    )
    unit_tot = sku_tot.groupby("unit")["sku_hist_sum"].transform("sum")
    prior = (sku_tot.groupby("unit")["sku_hist_sum"].cumsum() - sku_tot["sku_hist_sum"]) / unit_tot
    sku_tot["sku_past_abc_tier"] = pd.cut(
        prior, [-1, 0.7, 0.9, 1.1], labels=["Cepat", "Sedang", "Lambat"], right=False
    ).astype(str)
    return sku_tot[
        [
            "sku_code",
            "sku_past_share_in_category",
            "sku_past_abc_tier",
            "sku_hist_mean_w",
            "sku_hist_active_rate",
        ]
    ]


def attach_past_stats(subset: pd.DataFrame, stats_df: pd.DataFrame, stats_cutoff: pd.Timestamp) -> pd.DataFrame:
    """Gabungkan statistik historis SKU dengan jaminan seluruh baris berada sesudah cutoff."""
    assert subset["week_start"].min() > stats_cutoff, (
        f"Kebocoran waktu: min week_start {subset['week_start'].min()} <= stats_cutoff {stats_cutoff}"
    )
    out = subset.merge(stats_df, on="sku_code", validate="m:1")
    out["expected_seasonal_sku_4w"] = (
        out["sku_past_share_in_category"] * out["cat_seasonal_4w_ly"]
    )
    out["log_expected_seasonal_sku_4w"] = np.log1p(out["expected_seasonal_sku_4w"])
    return out


def build_temporal_splits(
    panel: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Susun split temporal bebas kebocoran: train_inner, val_2025, train_full, test_2026, score_dec26."""
    feat_df = engineer_causal_features(panel)

    stats_2023 = compute_past_sku_stats(panel, STATS_CUTOFF_2023)
    stats_2024 = compute_past_sku_stats(panel, STATS_CUTOFF_2024)
    stats_2025 = compute_past_sku_stats(panel, STATS_CUTOFF_2025)

    # 2024 memakai statistik <= 2023; 2025 memakai statistik <= 2024; 2026 & Des 2026 memakai <= 2025
    train_inner = attach_past_stats(
        feat_df[feat_df["week_start"].between(TRAIN_START, TRAIN_INNER_END)],
        stats_2023,
        STATS_CUTOFF_2023,
    )
    val_2025 = attach_past_stats(
        feat_df[feat_df["week_start"].between(VAL_START, VAL_END)],
        stats_2024,
        STATS_CUTOFF_2024,
    )
    train_2024_all = attach_past_stats(
        feat_df[feat_df["week_start"].between(TRAIN_START, STATS_CUTOFF_2024)],
        stats_2023,
        STATS_CUTOFF_2023,
    )
    train_full = pd.concat([train_2024_all, val_2025], ignore_index=True)

    test_2026 = attach_past_stats(
        feat_df[feat_df["week_start"].between(TEST_START, TEST_END)],
        stats_2025,
        STATS_CUTOFF_2025,
    )
    score_dec26 = attach_past_stats(
        feat_df[feat_df["week_start"] == SCORE_WEEK],
        stats_2025,
        STATS_CUTOFF_2025,
    )

    # Assert nol tumpang tindih target antar-split dan nol NaN fitur
    assert train_inner["target_end_week"].max() == pd.Timestamp("2024-12-30")
    assert train_inner["target_end_week"].max() < val_2025["week_start"].min()
    assert val_2025["target_end_week"].max() == pd.Timestamp("2025-12-29")
    assert train_full["target_end_week"].max() == pd.Timestamp("2025-12-29")
    assert train_full["target_end_week"].max() < test_2026["week_start"].min()
    assert test_2026["target_end_week"].max() == pd.Timestamp("2026-11-30")
    assert test_2026["target_end_week"].max() < score_dec26["week_start"].min()
    assert len(score_dec26) == 401

    all_feature_cols = set(BASE_CAT_COLS + BASE_NUM_COLS + FE_CAT_COLS + FE_NUM_COLS)
    assert all_feature_cols.isdisjoint(FORBIDDEN_FEATURE_COLS), (
        f"Fitur terlarang ditemukan: {all_feature_cols & FORBIDDEN_FEATURE_COLS}"
    )

    for name, frame in [
        ("train_inner", train_inner),
        ("val_2025", val_2025),
        ("train_full", train_full),
        ("test_2026", test_2026),
        ("score_dec26", score_dec26),
    ]:
        missing = frame[FE_CAT_COLS + FE_NUM_COLS].isna().sum().sum()
        assert missing == 0, f"Ditemukan {missing} nilai kosong pada fitur {name}"

    return train_inner, val_2025, train_full, test_2026, score_dec26, stats_2025


def verify_zero_future_leakage_by_perturbation(
    panel: pd.DataFrame,
    train_inner: pd.DataFrame,
    val_2025: pd.DataFrame,
    train_full: pd.DataFrame,
    test_2026: pd.DataFrame,
) -> dict[str, Any]:
    """Uji perturbasi otomatis: ubah seluruh nilai masa depan menjadi 999999 dan pastikan fitur identik."""
    cols = FE_CAT_COLS + FE_NUM_COLS

    # Uji 1: Perturbasi seluruh data >= 2025-01-06 -> train_inner & minggu pertama val_2025 harus identik
    p_2025 = panel.copy()
    p_2025.loc[p_2025["week_start"] >= VAL_START, "units_umum"] = 999999.0
    f_2025 = engineer_causal_features(p_2025)
    s_2023 = compute_past_sku_stats(p_2025, STATS_CUTOFF_2023)
    s_2024 = compute_past_sku_stats(p_2025, STATS_CUTOFF_2024)
    ti_chk = attach_past_stats(
        f_2025[f_2025["week_start"].between(TRAIN_START, TRAIN_INNER_END)],
        s_2023,
        STATS_CUTOFF_2023,
    )
    v0_chk = attach_past_stats(
        f_2025[f_2025["week_start"] == VAL_START],
        s_2024,
        STATS_CUTOFF_2024,
    )
    pd.testing.assert_frame_equal(
        train_inner[cols].reset_index(drop=True),
        ti_chk[cols].reset_index(drop=True),
        check_exact=False,
        atol=1e-12,
    )
    pd.testing.assert_frame_equal(
        val_2025[val_2025["week_start"] == VAL_START][cols].reset_index(drop=True),
        v0_chk[cols].reset_index(drop=True),
        check_exact=False,
        atol=1e-12,
    )

    # Uji 2: Perturbasi seluruh data >= 2026-01-05 -> train_full & minggu pertama test_2026 harus identik
    p_2026 = panel.copy()
    p_2026.loc[p_2026["week_start"] >= TEST_START, "units_umum"] = 999999.0
    f_2026 = engineer_causal_features(p_2026)
    s_2023_b = compute_past_sku_stats(p_2026, STATS_CUTOFF_2023)
    s_2024_b = compute_past_sku_stats(p_2026, STATS_CUTOFF_2024)
    s_2025_b = compute_past_sku_stats(p_2026, STATS_CUTOFF_2025)
    tf_chk = pd.concat(
        [
            attach_past_stats(
                f_2026[f_2026["week_start"].between(TRAIN_START, STATS_CUTOFF_2024)],
                s_2023_b,
                STATS_CUTOFF_2023,
            ),
            attach_past_stats(
                f_2026[f_2026["week_start"].between(VAL_START, VAL_END)],
                s_2024_b,
                STATS_CUTOFF_2024,
            ),
        ],
        ignore_index=True,
    )
    t0_chk = attach_past_stats(
        f_2026[f_2026["week_start"] == TEST_START],
        s_2025_b,
        STATS_CUTOFF_2025,
    )
    pd.testing.assert_frame_equal(
        train_full[cols].reset_index(drop=True),
        tf_chk[cols].reset_index(drop=True),
        check_exact=False,
        atol=1e-12,
    )
    pd.testing.assert_frame_equal(
        test_2026[test_2026["week_start"] == TEST_START][cols].reset_index(drop=True),
        t0_chk[cols].reset_index(drop=True),
        check_exact=False,
        atol=1e-12,
    )

    return {
        "perturbation_2025_passed": True,
        "perturbation_2026_passed": True,
        "current_stock_excluded_from_features": True,
        "train_full_max_target_end_week": str(train_full["target_end_week"].max().date()),
        "test_min_week_start": str(test_2026["week_start"].min().date()),
        "gap_days_train_to_test": int(
            (test_2026["week_start"].min() - train_full["target_end_week"].max()).days
        ),
    }


def make_model_pipeline(
    model_name: str, cat_cols: list[str], num_cols: list[str]
) -> Pipeline:
    """Buat pipeline scikit-learn deterministik (random_state=42) dengan probabilitas terkalibrasi."""
    if model_name == "Logistic Regression":
        pre = ColumnTransformer(
            [
                ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols),
                ("num", StandardScaler(), num_cols),
            ]
        )
        clf = LogisticRegression(max_iter=1000, C=0.1, random_state=RANDOM_STATE)
    elif model_name == "Random Forest":
        pre = ColumnTransformer(
            [
                ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols),
                ("num", "passthrough", num_cols),
            ]
        )
        clf = RandomForestClassifier(
            n_estimators=300,
            max_depth=8,
            min_samples_leaf=25,
            random_state=RANDOM_STATE,
            n_jobs=-1,
        )
    elif model_name == "HistGradientBoosting":
        pre = ColumnTransformer(
            [
                ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols),
                ("num", "passthrough", num_cols),
            ]
        )
        clf = HistGradientBoostingClassifier(
            max_iter=180,
            max_depth=3,
            learning_rate=0.04,
            min_samples_leaf=50,
            l2_regularization=5.0,
            random_state=RANDOM_STATE,
        )
    else:
        raise ValueError(f"Model tidak dikenal: {model_name}")
    return Pipeline([("pre", pre), ("clf", clf)])


def find_best_f1_threshold(y_true: np.ndarray, probs: np.ndarray) -> tuple[float, float]:
    """Cari ambang probabilitas optimal F1 khusus pada data validasi 2025."""
    best_thr = 0.5
    best_f1 = -1.0
    for thr in np.linspace(0.10, 0.70, 121):
        score = float(f1_score(y_true, (probs >= thr).astype(int), zero_division=0))
        if score > best_f1:
            best_f1 = score
            best_thr = float(thr)
    return round(best_thr, 4), round(best_f1, 4)


def run_experiments() -> dict[str, Any]:
    """Jalankan seluruh alur pelatihan, studi ablasi 6 eksperimen, evaluasi holdout, dan inferensi Des 2026."""
    HASIL.mkdir(exist_ok=True)
    BUKTI.mkdir(exist_ok=True)

    products, transactions, items, train_gz, test_gz, stock_pred, prod_stock = load_inputs()
    panel = build_weekly_panel(products, transactions, items, train_gz, test_gz)
    train_inner, val_2025, train_full, test_2026, score_dec26, stats_2025 = build_temporal_splits(panel)
    leakage_audit = verify_zero_future_leakage_by_perturbation(
        panel, train_inner, val_2025, train_full, test_2026
    )

    y_tr_in = train_inner[TARGET_NAME].astype(int).values
    y_val = val_2025[TARGET_NAME].astype(int).values
    y_tr_full = train_full[TARGET_NAME].astype(int).values
    y_test = test_2026[TARGET_NAME].astype(int).values

    prev_train_pct = 100.0 * float(y_tr_full.mean())
    prev_val_pct = 100.0 * float(y_val.mean())
    prev_test_pct = 100.0 * float(y_test.mean())
    assert 12.0 <= prev_train_pct <= 35.0, f"Prevalensi latih di luar 12-35%: {prev_train_pct:.2f}%"
    assert 12.0 <= prev_test_pct <= 35.0, f"Prevalensi uji di luar 12-35%: {prev_test_pct:.2f}%"

    fmt_pct = lambda v: f"{v:.1f}%".replace(".", ",")
    target_definition = (
        f"Permintaan kumulatif pembeli umum (UMUM) 4 minggu ke depan >= {TARGET_THRESHOLD_UNITS} unit per SKU "
        f"(prevalensi positif: {fmt_pct(prev_train_pct)} pada latih 2024–2025, {fmt_pct(prev_val_pct)} pada validasi 2025, "
        f"dan {fmt_pct(prev_test_pct)} pada uji holdout 2026)."
    )

    model_names = ["Logistic Regression", "Random Forest", "HistGradientBoosting"]
    feature_configs = [
        (SET_BASELINE, BASE_CAT_COLS, BASE_NUM_COLS),
        (SET_FE, FE_CAT_COLS, FE_NUM_COLS),
    ]

    comparison_rows: list[dict[str, Any]] = []
    ablation_rows: list[dict[str, Any]] = []
    fitted_artifacts: dict[tuple[str, str], dict[str, Any]] = {}

    for feature_set, cat_cols, num_cols in feature_configs:
        feat_cols = cat_cols + num_cols
        for model_name in model_names:
            # 1. Validasi internal 2025 (latih <= 2024-12-09, validasi 2025-01-06..2025-12-08)
            val_pipe = make_model_pipeline(model_name, cat_cols, num_cols)
            val_pipe.fit(train_inner[feat_cols], y_tr_in)
            val_probs = val_pipe.predict_proba(val_2025[feat_cols])[:, 1]
            best_thr, val_f1 = find_best_f1_threshold(y_val, val_probs)
            val_pr_auc = round(float(average_precision_score(y_val, val_probs)), 4)
            val_roc_auc = round(float(roc_auc_score(y_val, val_probs)), 4)

            # 2. Refit penuh (<= 2025-12-08) & evaluasi sekali pada holdout 2026
            full_pipe = make_model_pipeline(model_name, cat_cols, num_cols)
            full_pipe.fit(train_full[feat_cols], y_tr_full)
            test_probs = full_pipe.predict_proba(test_2026[feat_cols])[:, 1]
            test_preds = (test_probs >= best_thr).astype(int)

            test_f1 = round(float(f1_score(y_test, test_preds, zero_division=0)), 4)
            test_prec = round(float(precision_score(y_test, test_preds, zero_division=0)), 4)
            test_rec = round(float(recall_score(y_test, test_preds, zero_division=0)), 4)
            test_pr_auc = round(float(average_precision_score(y_test, test_probs)), 4)
            test_roc_auc = round(float(roc_auc_score(y_test, test_probs)), 4)
            test_brier = round(float(brier_score_loss(y_test, test_probs)), 4)

            comparison_rows.append(
                {
                    "model": model_name,
                    "feature_set": feature_set,
                    "val_f1": val_f1,
                    "test_f1": test_f1,
                    "test_precision": test_prec,
                    "test_recall": test_rec,
                    "test_pr_auc": test_pr_auc,
                    "test_roc_auc": test_roc_auc,
                }
            )
            ablation_rows.append(
                {
                    "model": model_name,
                    "feature_set": feature_set,
                    "n_features": len(feat_cols),
                    "probability_threshold": best_thr,
                    "val_f1": val_f1,
                    "val_pr_auc": val_pr_auc,
                    "val_roc_auc": val_roc_auc,
                    "test_f1": test_f1,
                    "test_precision": test_prec,
                    "test_recall": test_rec,
                    "test_pr_auc": test_pr_auc,
                    "test_roc_auc": test_roc_auc,
                    "test_brier": test_brier,
                }
            )
            fitted_artifacts[(model_name, feature_set)] = {
                "pipeline": full_pipe,
                "feature_cols": feat_cols,
                "threshold": best_thr,
                "val_f1": val_f1,
                "val_pr_auc": val_pr_auc,
                "val_roc_auc": val_roc_auc,
                "test_metrics": {
                    "f1": test_f1,
                    "precision": test_prec,
                    "recall": test_rec,
                    "pr_auc": test_pr_auc,
                    "roc_auc": test_roc_auc,
                    "brier": test_brier,
                },
            }

    # Pilih model pemenang KETAT berdasarkan validasi 2025 (val_f1 tertinggi, tie-breaker val_pr_auc)
    ablation_df = pd.DataFrame(ablation_rows)
    winner_row = ablation_df.sort_values(
        ["val_f1", "val_pr_auc", "val_roc_auc"], ascending=False
    ).iloc[0]
    selected_model = str(winner_row["model"])
    selected_feature_set = str(winner_row["feature_set"])
    assert selected_feature_set == SET_FE, (
        f"Feature Engineering diharapkan menang pada validasi, tetapi {selected_feature_set} menang"
    )

    winner_art = fitted_artifacts[(selected_model, selected_feature_set)]
    baseline_same_model = fitted_artifacts[(selected_model, SET_BASELINE)]
    w_test = winner_art["test_metrics"]
    b_test = baseline_same_model["test_metrics"]

    metrics_holdout_2026 = {
        "f1": w_test["f1"],
        "precision": w_test["precision"],
        "recall": w_test["recall"],
        "pr_auc": w_test["pr_auc"],
        "roc_auc": w_test["roc_auc"],
        "baseline_no_fe_f1": b_test["f1"],
        "baseline_no_fe_pr_auc": b_test["pr_auc"],
        "baseline_no_fe_roc_auc": b_test["roc_auc"],
        "f1_gain_from_fe": round(w_test["f1"] - b_test["f1"], 4),
        "pr_auc_gain_from_fe": round(w_test["pr_auc"] - b_test["pr_auc"], 4),
        "roc_auc_gain_from_fe": round(w_test["roc_auc"] - b_test["roc_auc"], 4),
    }

    # Tambahkan kolom gain pada tabel ablasi per model untuk audit
    base_lookup = (
        ablation_df[ablation_df["feature_set"] == SET_BASELINE]
        .set_index("model")[["val_f1", "test_f1", "test_pr_auc", "test_roc_auc"]]
        .to_dict("index")
    )
    ablation_df["val_f1_gain_vs_baseline"] = [
        round(float(r.val_f1 - base_lookup[r.model]["val_f1"]), 4)
        for r in ablation_df.itertuples()
    ]
    ablation_df["test_f1_gain_vs_baseline"] = [
        round(float(r.test_f1 - base_lookup[r.model]["test_f1"]), 4)
        for r in ablation_df.itertuples()
    ]
    ablation_df["test_pr_auc_gain_vs_baseline"] = [
        round(float(r.test_pr_auc - base_lookup[r.model]["test_pr_auc"]), 4)
        for r in ablation_df.itertuples()
    ]
    ablation_df["test_roc_auc_gain_vs_baseline"] = [
        round(float(r.test_roc_auc - base_lookup[r.model]["test_roc_auc"]), 4)
        for r in ablation_df.itertuples()
    ]
    ablation_df["selected_winner"] = (
        (ablation_df["model"] == selected_model)
        & (ablation_df["feature_set"] == selected_feature_set)
    )

    assert metrics_holdout_2026["f1_gain_from_fe"] > 0, "FE harus meningkatkan F1 holdout"
    assert metrics_holdout_2026["pr_auc_gain_from_fe"] > 0, "FE harus meningkatkan PR-AUC holdout"
    assert metrics_holdout_2026["roc_auc_gain_from_fe"] > 0, "FE harus meningkatkan ROC-AUC holdout"

    # 3. Inferensi 401 SKU untuk periode 2026-12-07 ("7 Des 2026 – 3 Jan 2027")
    prob_threshold = round(float(winner_art["threshold"]), 4)
    score_probs = winner_art["pipeline"].predict_proba(
        score_dec26[winner_art["feature_cols"]]
    )[:, 1]

    score_table = pd.DataFrame(
        {
            "sku_code": score_dec26["sku_code"].values,
            "demand_prob_4w": np.round(score_probs, 4),
        }
    )
    meta = products[
        ["sku_code", "full_name", "category", "school_level", "size", "unit", "current_stock"]
    ].copy()
    meta["current_stock"] = meta["current_stock"].astype(int)
    sp_min = stock_pred[["sku_code", "min_stock", "order_up_to"]].copy()
    sp_min["min_stock"] = sp_min["min_stock"].astype(int)
    abc_map = prod_stock[["sku_code", "kelompok"]].rename(columns={"kelompok": "abc_class"})

    pred_df = (
        score_table.merge(meta, on="sku_code", validate="1:1")
        .merge(sp_min, on="sku_code", validate="1:1")
        .merge(abc_map, on="sku_code", validate="1:1")
    )
    assert len(pred_df) == 401, f"Harusnya 401 SKU prediksi, dapat {len(pred_df)}"

    risk_levels: list[str] = []
    actions: list[str] = []
    for r in pred_df.itertuples(index=False):
        rl, act = classify_operational_risk(r.current_stock, r.min_stock, r.demand_prob_4w)
        risk_levels.append(rl)
        actions.append(act)

    pred_df["predicted_high_demand_4w"] = pred_df["demand_prob_4w"] >= prob_threshold
    pred_df["risk_level"] = risk_levels
    pred_df["recommended_action"] = actions
    pred_df["_risk_rank"] = pred_df["risk_level"].map(RISK_ORDER)
    pred_df = pred_df.sort_values(
        ["_risk_rank", "demand_prob_4w", "sku_code"], ascending=[True, False, True]
    ).reset_index(drop=True)

    high_cnt = int((pred_df["risk_level"] == "TINGGI").sum())
    med_cnt = int((pred_df["risk_level"] == "SEDANG").sum())
    low_cnt = int((pred_df["risk_level"] == "RENDAH").sum())
    assert high_cnt + med_cnt + low_cnt == 401

    predictions_list = [
        {
            "sku_code": str(r.sku_code),
            "full_name": str(r.full_name),
            "category": str(r.category),
            "school_level": str(r.school_level),
            "size": str(r.size),
            "unit": str(r.unit),
            "abc_class": str(r.abc_class),
            "current_stock": int(r.current_stock),
            "min_stock": int(r.min_stock),
            "demand_prob_4w": round(float(r.demand_prob_4w), 4),
            "predicted_high_demand_4w": bool(r.predicted_high_demand_4w),
            "risk_level": str(r.risk_level),
            "recommended_action": str(r.recommended_action),
        }
        for r in pred_df.itertuples(index=False)
    ]

    handoff_payload = {
        "generated_at": GENERATED_AT,
        "horizon_weeks": HORIZON_WEEKS,
        "period_label": PERIOD_LABEL,
        "selected_model": selected_model,
        "probability_threshold": prob_threshold,
        "target_name": TARGET_NAME,
        "target_definition": target_definition,
        "synthetic_notice": SYNTHETIC_NOTICE,
        "metrics_holdout_2026": metrics_holdout_2026,
        "feature_engineering_summary": FEATURE_ENGINEERING_SUMMARY,
        "model_comparison": comparison_rows,
        "limitations": LIMITATIONS,
        "summary_counts": {
            "total_sku": 401,
            "high_risk_count": high_cnt,
            "medium_risk_count": med_cnt,
            "low_risk_count": low_cnt,
        },
        "predictions": predictions_list,
    }

    # Simpan berkas handoff JSON utama (kontrak bersama dengan backend & frontend)
    handoff_json_path = HANDOFF / "ds_stockout_risk_predictions.json"
    handoff_json_path.write_text(
        json.dumps(handoff_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Simpan ringkasan evaluasi lengkap DS
    eval_payload = {
        "generated_at": GENERATED_AT,
        "horizon_weeks": HORIZON_WEEKS,
        "period_label": PERIOD_LABEL,
        "random_state": RANDOM_STATE,
        "selected_model": selected_model,
        "selected_feature_set": selected_feature_set,
        "probability_threshold": prob_threshold,
        "target_name": TARGET_NAME,
        "target_threshold_units": TARGET_THRESHOLD_UNITS,
        "target_definition": target_definition,
        "splits": {
            "train_inner": {
                "start": str(TRAIN_START.date()),
                "end": str(TRAIN_INNER_END.date()),
                "rows": int(len(train_inner)),
                "positive_rate": round(float(y_tr_in.mean()), 4),
            },
            "val_2025": {
                "start": str(VAL_START.date()),
                "end": str(VAL_END.date()),
                "rows": int(len(val_2025)),
                "positive_rate": round(float(y_val.mean()), 4),
            },
            "train_full": {
                "start": str(TRAIN_START.date()),
                "end": str(TRAIN_FULL_END.date()),
                "rows": int(len(train_full)),
                "positive_rate": round(float(y_tr_full.mean()), 4),
            },
            "test_holdout_2026": {
                "start": str(TEST_START.date()),
                "end": str(TEST_END.date()),
                "rows": int(len(test_2026)),
                "positive_rate": round(float(y_test.mean()), 4),
            },
        },
        "zero_leakage_audit": leakage_audit,
        "metrics_validation_2025": {
            "f1": winner_art["val_f1"],
            "pr_auc": winner_art["val_pr_auc"],
            "roc_auc": winner_art["val_roc_auc"],
        },
        "metrics_holdout_2026": metrics_holdout_2026,
        "summary_counts": handoff_payload["summary_counts"],
        "model_comparison": comparison_rows,
        "ablation_table": ablation_df.to_dict("records"),
        "feature_engineering_summary": FEATURE_ENGINEERING_SUMMARY,
        "limitations": LIMITATIONS,
    }
    (HASIL / "evaluasi_model_ds.json").write_text(
        json.dumps(eval_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Simpan bukti CSV ablasi & CSV prediksi 401 SKU
    ablation_df.to_csv(BUKTI / "ablation_feature_engineering_ds.csv", index=False)
    pred_csv_cols = [
        "sku_code",
        "full_name",
        "category",
        "school_level",
        "size",
        "unit",
        "abc_class",
        "current_stock",
        "min_stock",
        "demand_prob_4w",
        "predicted_high_demand_4w",
        "risk_level",
        "recommended_action",
    ]
    pred_df[pred_csv_cols].to_csv(HASIL / "prediksi_risiko_sku_ds.csv", index=False)

    # Simpan artefak model terlatih (.joblib)
    model_bundle = {
        "pipeline": winner_art["pipeline"],
        "selected_model": selected_model,
        "selected_feature_set": selected_feature_set,
        "feature_cols": winner_art["feature_cols"],
        "probability_threshold": prob_threshold,
        "target_name": TARGET_NAME,
        "target_threshold_units": TARGET_THRESHOLD_UNITS,
        "generated_at": GENERATED_AT,
        "train_stats_2025": stats_2025,
        "metrics_holdout_2026": metrics_holdout_2026,
    }
    joblib.dump(model_bundle, HASIL / "model_risiko_stok_ds.joblib", compress=3)

    return eval_payload


if __name__ == "__main__":
    summary = run_experiments()
    print(f"Model terpilih (validasi 2025): {summary['selected_model']} ({summary['selected_feature_set']})")
    print(f"Ambang probabilitas F1-optimal: {summary['probability_threshold']}")
    print("Validasi 2025:", summary["metrics_validation_2025"])
    print("Holdout 2026 :", summary["metrics_holdout_2026"])
    print("Ringkasan risiko Des 2026:", summary["summary_counts"])
    print("\nTabel perbandingan 6 eksperimen:")
    print(pd.DataFrame(summary["model_comparison"]).to_string(index=False))
