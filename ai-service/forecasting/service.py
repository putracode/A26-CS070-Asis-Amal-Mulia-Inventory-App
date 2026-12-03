from __future__ import annotations

import math
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd


BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
DATA_PATH = BASE_DIR.parent.parent / "data-science" / "processed" / "ts_mingguan_full_features.csv"

TRX_MODEL_PATH = MODELS_DIR / "best_forecast_transaksi.joblib"
OMZET_MODEL_PATH = MODELS_DIR / "best_forecast_omzet.joblib"


def _compute_calendar_features(week_end: pd.Timestamp) -> dict[str, Any]:
    week_of_year = int(week_end.isocalendar().week)
    month = int(week_end.month)
    sin_minggu = math.sin(2 * math.pi * week_of_year / 52.0)
    cos_minggu = math.cos(2 * math.pi * week_of_year / 52.0)

    is_pekan_lebaran = 0
    is_puncak_ajaran_baru = 1 if month in (6, 7) else 0

    if month == 7 and week_end.day <= 21:
        indeks_musim = 3
        phase = "Puncak Tahun Ajaran Baru"
    elif month in (6, 7, 8):
        indeks_musim = 2
        phase = "Transisi Masuk Sekolah (Jun - Agu)"
    elif month in (3, 4):
        indeks_musim = 0
        phase = "Periode Puasa / Lebaran"
    else:
        indeks_musim = 1
        phase = "Bulan Reguler"

    dist_to_peak = 28 - week_of_year
    skor_jelang_puncak = max(0, 8 - dist_to_peak) if 0 <= dist_to_peak <= 8 else 0

    return {
        "sin_minggu": sin_minggu,
        "cos_minggu": cos_minggu,
        "is_pekan_lebaran": is_pekan_lebaran,
        "is_puncak_ajaran_baru": is_puncak_ajaran_baru,
        "indeks_musim_sekolah": indeks_musim,
        "skor_jelang_puncak_juli": skor_jelang_puncak,
        "season_phase": phase,
    }


def _predict_single(bundle: dict[str, Any], row_dict: dict[str, Any]) -> float:
    features = bundle["features"]
    X = pd.DataFrame([[row_dict[col] for col in features]], columns=features)
    scaler = bundle.get("scaler")
    X_in = scaler.transform(X) if scaler is not None else X
    raw_pred = float(bundle["model"].predict(X_in)[0])
    if bundle.get("transform_target") == "log1p":
        return max(0.0, float(np.expm1(raw_pred)))
    return max(0.0, raw_pred)


def _seed_seasonal_lags(df: pd.DataFrame, target_start: pd.Timestamp) -> tuple[list[float], list[float]]:
    """Ambil 4 minggu referensi historis sesuai minggu-ke-tahun (seasonal lookup) sebelum target_start."""
    df_copy = df.copy()
    df_copy["iso_week"] = df_copy["akhir_minggu"].dt.isocalendar().week.astype(int)
    weekly_avg = df_copy.groupby("iso_week")[["jumlah_transaksi_mingguan", "total_omzet_mingguan_rp"]].mean()
    fallback_trx = float(df_copy["jumlah_transaksi_mingguan"].median())
    fallback_rev = float(df_copy["total_omzet_mingguan_rp"].median())

    trx_hist: list[float] = []
    rev_hist: list[float] = []
    for back in range(4, 0, -1):
        ref_date = target_start - timedelta(days=7 * back)
        wk = int(ref_date.isocalendar().week)
        if wk in weekly_avg.index:
            trx_hist.append(float(weekly_avg.loc[wk, "jumlah_transaksi_mingguan"]))
            rev_hist.append(float(weekly_avg.loc[wk, "total_omzet_mingguan_rp"]))
        else:
            trx_hist.append(fallback_trx)
            rev_hist.append(fallback_rev)
    return trx_hist, rev_hist


def _compute_restock_recommendations(
    products_snapshot: list[dict[str, Any]],
    category_shares: dict[str, float],
    total_predicted_transactions: int,
    avg_items_per_trx: float = 1.47,
) -> list[dict[str, Any]]:
    if not products_snapshot:
        return []

    total_expected_units = max(1.0, total_predicted_transactions * avg_items_per_trx)

    # Hitung bobot popularitas nyata per SKU berdasarkan histori penjualan di transaction_items
    # dikombinasikan dengan bobot ukuran (fast-moving vs reguler vs jumbo)
    cat_counts: dict[str, int] = {}
    for p in products_snapshot:
        cat = str(p.get("category") or "Lainnya").lower()
        cat_counts[cat] = cat_counts.get(cat, 0) + 1

    default_share = 1.0 / max(1, len(cat_counts))
    raw_weights: list[float] = []

    for p in products_snapshot:
        cat_key = str(p.get("category") or "Lainnya").lower()
        min_stock = int(p.get("min_stock_threshold") or 10)
        size_weight = 1.4 if min_stock >= 15 else (1.0 if min_stock >= 10 else 0.6)
        hist_sold = float(p.get("historical_sold_qty") or 0.0)

        if hist_sold > 0:
            # Produk dengan histori penjualan nyata mendapat bobot proporsional terhadap popularitasnya
            weight = (hist_sold ** 1.15) * size_weight
        else:
            # Produk tanpa histori langsung mendapat bobot kecil berbasis kategori
            cat_share = category_shares.get(cat_key, default_share)
            sku_count_in_cat = max(1, cat_counts.get(cat_key, 1))
            weight = (cat_share / sku_count_in_cat) * 0.25 * size_weight

        raw_weights.append(max(0.0, weight))

    weight_sum = sum(raw_weights) or 1.0
    recommendations: list[dict[str, Any]] = []

    for p, w in zip(products_snapshot, raw_weights):
        cat_raw = str(p.get("category") or "Lainnya")
        min_stock = int(p.get("min_stock_threshold") or 10)
        expected_demand = int(round(total_expected_units * (w / weight_sum)))

        current_stock = int(p.get("current_stock") or 0)
        price = p.get("wholesale_price")
        price_int = int(price) if price is not None else 0

        # Target stok aman untuk N minggu = perkiraan terjual + buffer batas minimum
        needed_for_forecast = max(0, expected_demand + min_stock - current_stock)
        is_kritis = current_stock <= 5 or current_stock <= (0.5 * min_stock)
        is_menipis = (not is_kritis) and (current_stock <= min_stock)

        if is_kritis or is_menipis:
            ds_min_restock = max(5, (2 * min_stock) - current_stock)
            recommended_qty = max(needed_for_forecast, ds_min_restock)
            status = "KRITIS" if is_kritis else "MENIPIS"
        elif needed_for_forecast > 0:
            recommended_qty = needed_for_forecast
            status = "PERLU RESTOCK"
        else:
            continue

        recommendations.append(
            {
                "product_id": p.get("id"),
                "sku_code": p.get("sku_code"),
                "full_name": p.get("full_name"),
                "category": cat_raw,
                "school_level": p.get("school_level"),
                "size": p.get("size"),
                "unit": p.get("unit") or "pcs",
                "current_stock": current_stock,
                "min_stock_threshold": min_stock,
                "predicted_demand_units": expected_demand,
                "recommended_restock_qty": int(recommended_qty),
                "wholesale_price": price_int if price is not None else None,
                "estimated_cost_rp": int(recommended_qty * price_int) if price is not None else None,
                "priority_status": status,
            }
        )

    priority_rank = {"KRITIS": 1, "MENIPIS": 2, "PERLU RESTOCK": 3}
    recommendations.sort(
        key=lambda x: (
            priority_rank.get(x["priority_status"], 9),
            -x["predicted_demand_units"],
            -x["recommended_restock_qty"],
            x["current_stock"],
        )
    )
    return recommendations


def generate_weekly_forecasts(
    weeks_ahead: int = 4,
    start_date: str | None = None,
    products_snapshot: list[dict[str, Any]] | None = None,
    category_shares: dict[str, float] | None = None,
) -> dict[str, Any]:
    if not TRX_MODEL_PATH.exists() or not OMZET_MODEL_PATH.exists():
        raise RuntimeError(
            "Model forecasting belum ditemukan. Jalankan notebook Forecasting_XGBoost_LGBM_LSTM.ipynb terlebih dahulu."
        )
    if not DATA_PATH.exists():
        raise RuntimeError(f"Dataset historis tidak ditemukan di {DATA_PATH}")

    trx_bundle = joblib.load(TRX_MODEL_PATH)
    omzet_bundle = joblib.load(OMZET_MODEL_PATH)

    df = pd.read_csv(DATA_PATH)
    df["akhir_minggu"] = pd.to_datetime(df["akhir_minggu"])
    df = df.sort_values("akhir_minggu").reset_index(drop=True)

    # Default mulai live dari HARI INI (bukan 2025)
    base_start = pd.Timestamp(start_date) if start_date else pd.Timestamp(date.today())
    trx_history, omzet_history = _seed_seasonal_lags(df, base_start)

    forecasts: list[dict[str, Any]] = []
    total_pred_trx = 0
    total_pred_rev = 0

    for step in range(weeks_ahead):
        week_start = base_start + timedelta(days=7 * step)
        week_end = week_start + timedelta(days=6)
        cal = _compute_calendar_features(week_end)

        lag_1_trx = trx_history[-1]
        lag_2_trx = trx_history[-2]
        lag_4_trx = trx_history[-4]
        recent_4_trx = trx_history[-4:]
        rolling_mean_4_trx = float(np.mean(recent_4_trx))
        rolling_std_4_trx = float(np.std(recent_4_trx, ddof=1)) if len(recent_4_trx) > 1 else 0.0
        rasio_momentum_trx = lag_1_trx / (rolling_mean_4_trx + 1e-6)

        lag_1_omzet = omzet_history[-1]
        lag_2_omzet = omzet_history[-2]
        lag_4_omzet = omzet_history[-4]
        recent_4_omzet = omzet_history[-4:]
        rolling_mean_4_omzet = float(np.mean(recent_4_omzet))
        rasio_momentum_omzet = lag_1_omzet / (rolling_mean_4_omzet + 1e-6)

        feature_row = {
            **cal,
            "lag_1_trx": lag_1_trx,
            "lag_2_trx": lag_2_trx,
            "lag_4_trx": lag_4_trx,
            "rolling_mean_4_trx": rolling_mean_4_trx,
            "rolling_std_4_trx": rolling_std_4_trx,
            "rasio_momentum_trx": rasio_momentum_trx,
            "lag_1_omzet": lag_1_omzet,
            "lag_2_omzet": lag_2_omzet,
            "lag_4_omzet": lag_4_omzet,
            "rolling_mean_4_omzet": rolling_mean_4_omzet,
            "rasio_momentum_omzet": rasio_momentum_omzet,
        }

        pred_trx = int(round(_predict_single(trx_bundle, feature_row)))
        pred_rev = int(round(_predict_single(omzet_bundle, feature_row)))

        trx_history.append(float(pred_trx))
        omzet_history.append(float(pred_rev))
        total_pred_trx += pred_trx
        total_pred_rev += pred_rev

        forecasts.append(
            {
                "week_start": week_start.strftime("%Y-%m-%d"),
                "week_end": week_end.strftime("%Y-%m-%d"),
                "season_phase": cal["season_phase"],
                "predicted_transactions": pred_trx,
                "predicted_revenue": pred_rev,
            }
        )

    restock_recommendations = _compute_restock_recommendations(
        products_snapshot=products_snapshot or [],
        category_shares=category_shares or {},
        total_predicted_transactions=total_pred_trx,
    )

    return {
        "start_date": base_start.strftime("%Y-%m-%d"),
        "weeks_ahead": weeks_ahead,
        "model_transactions": trx_bundle["model_name"],
        "model_revenue": omzet_bundle["model_name"],
        "total_predicted_transactions": total_pred_trx,
        "total_predicted_revenue": total_pred_rev,
        "forecasts": forecasts,
        "restock_recommendations": restock_recommendations,
    }
