"""Layanan forecasting: ramalan mingguan + stok minimum & saran pesan per SKU.

Model dilatih oleh notebook `Forecasting_XGBoost_LGBM_LSTM.ipynb`. Histori penjualan dikirim oleh
backend pada setiap permintaan (layanan ini tidak menyimpan data), lalu diolah dengan fungsi yang
sama persis dengan notebook (`pipeline.py`).
"""

from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

try:
    from . import pipeline as P
except ImportError:  # dijalankan langsung dari folder forecasting (notebook)
    import pipeline as P

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
MODEL_FILES = {
    "units_umum": MODELS_DIR / "best_forecast_unit_umum.joblib",
    "transactions": MODELS_DIR / "best_forecast_transaksi.joblib",
    "revenue": MODELS_DIR / "best_forecast_omzet.joblib",
}
_BUNDLES: dict[str, dict[str, Any]] = {}


class ForecastInputError(ValueError):
    """Data dari backend tidak cukup untuk membuat ramalan."""


def load_bundles() -> dict[str, dict[str, Any]]:
    if not _BUNDLES:
        missing = [str(p.name) for p in MODEL_FILES.values() if not p.exists()]
        if missing:
            raise RuntimeError(
                f"Model forecasting belum ditemukan ({', '.join(missing)}). "
                "Jalankan notebook Forecasting_XGBoost_LGBM_LSTM.ipynb terlebih dahulu."
            )
        for target, path in MODEL_FILES.items():
            bundle = joblib.load(path)
            for b in P.iter_bundles(bundle):
                if b.get("kind") == "lstm":
                    b["keras_path"] = str(MODELS_DIR / Path(b["keras_path"]).name)
            _BUNDLES[target] = bundle
    return _BUNDLES


def _season_phase(row: pd.Series) -> str:
    wts = row["weeks_to_school"]
    if row["lebaran_frac"] > 0:
        return "Lebaran (toko tutup sebagian)"
    if row["ramadan_frac"] > 0:
        return "Ramadan"
    if -2 <= wts <= 1:
        return "Puncak tahun ajaran baru"
    if -10 <= wts < -2:
        return "Menjelang tahun ajaran baru"
    if 1 < wts <= 6:
        return "Awal tahun ajaran"
    return "Reguler"


def _history_frame(weekly_history: list[dict[str, Any]]) -> pd.DataFrame:
    if not weekly_history:
        raise ForecastInputError("Histori penjualan mingguan kosong.")
    df = pd.DataFrame(weekly_history)
    df["week_start"] = pd.to_datetime(df["week_start"]).map(P.monday)
    df = df.groupby("week_start")[list(P.TARGETS)].sum()
    idx = pd.date_range(df.index.min(), df.index.max(), freq="7D")
    return df.reindex(idx, fill_value=0).astype(float)


def default_start(today: date | None = None) -> pd.Timestamp:
    """Senin minggu ini bila hari ini Senin, selain itu Senin berikutnya."""
    t = pd.Timestamp(today or date.today())
    return t if t.weekday() == 0 else P.monday(t) + pd.Timedelta(days=7)


def generate_forecast(
    *,
    products: list[dict[str, Any]],
    weekly_history: list[dict[str, Any]],
    sku_weekly_sales: list[dict[str, Any]],
    weeks_ahead: int = 4,
    start_date: str | None = None,
) -> dict[str, Any]:
    if not 1 <= weeks_ahead <= P.MAX_HORIZON:
        raise ForecastInputError(f"weeks_ahead harus 1 s/d {P.MAX_HORIZON}.")
    bundles = load_bundles()
    hist = _history_frame(weekly_history)
    start = P.monday(start_date) if start_date else default_start()
    last_week = hist.index.max()

    # Fitur paling baru memakai lag MIN_LAG minggu, jadi histori harus sampai minggu target terakhir - MIN_LAG.
    # Ramalan harus menutup 1 bulan stok minimum + periode review (6 minggu).
    horizon = max(weeks_ahead, -(-(P.COVER_DAYS + P.REVIEW_DAYS) // 7))
    target_weeks = pd.date_range(start, periods=horizon, freq="7D")
    if target_weeks[-1] - pd.Timedelta(weeks=P.MIN_LAG) > last_week:
        raise ForecastInputError(
            f"Histori penjualan baru sampai minggu {last_week.date()}; terlalu jauh dari tanggal mulai "
            f"{start.date()}. Ramalan hanya bisa sampai {P.MIN_LAG} minggu setelah data terakhir."
        )
    if hist.index.min() > start - pd.Timedelta(weeks=54):
        raise ForecastInputError("Histori penjualan kurang dari 1 tahun; ramalan musiman tidak bisa dibuat.")

    lookback = max(P.bundle_lookback(b) for b in bundles.values())
    weeks = pd.date_range(start - pd.Timedelta(weeks=lookback - 1), target_weeks[-1], freq="7D")
    preds: dict[str, np.ndarray] = {}
    cal = None
    for target, bundle in bundles.items():
        y = hist[target].copy()
        y = y[y.index < start]  # nilai minggu target tidak pernah dipakai
        X = P.design_matrix(y, weeks)
        if X[P.FEATURES].iloc[lookback - 1:].isna().any().any():
            raise ForecastInputError("Histori penjualan tidak lengkap untuk menghitung fitur musiman.")
        preds[target] = P.predict_bundle(bundle, X)[lookback - 1:]
        cal = X.iloc[lookback - 1:]

    # Porsi SKU dari histori s/d minggu terakhir yang ada datanya.
    prod = pd.DataFrame(products)
    if prod.empty:
        raise ForecastInputError("Daftar produk kosong.")
    sku_hist = pd.DataFrame(sku_weekly_sales or [], columns=["sku_code", "week_start", "qty"])
    sku_hist["week_start"] = pd.to_datetime(sku_hist["week_start"]).map(P.monday) if len(sku_hist) else sku_hist["week_start"]
    H = P.SkuHistory(prod["sku_code"].tolist(), sku_hist, hist.index)
    sku_week = np.column_stack([preds["units_umum"][j] * H.shares(last_week, w) for j, w in enumerate(target_weeks)])

    # Permintaan selama 1 bulan (+ periode review) dari laju harian ramalan.
    daily = np.repeat(sku_week / 7.0, 7, axis=1)
    lead = P.lead_time_days(start)
    mu_cover = daily[:, :P.COVER_DAYS].sum(axis=1)
    mu_cover_review = daily[:, :P.COVER_DAYS + P.REVIEW_DAYS].sum(axis=1)
    k = float(bundles["units_umum"]["dispersion_k"])
    min_stock, order_up_to = P.stock_policy(mu_cover, mu_cover_review, k)
    stock_col = prod["current_stock"] if "current_stock" in prod else pd.Series(0, index=prod.index)
    current = pd.to_numeric(stock_col, errors="coerce").fillna(0).astype(int).to_numpy()
    status = P.stock_status(current, min_stock)
    order_qty = np.where(current <= min_stock, np.maximum(order_up_to - current, 0), 0)

    recs = []
    for i, p in enumerate(products):
        price = p.get("wholesale_price")
        recs.append({
            "product_id": p.get("id"),
            "sku_code": p.get("sku_code"),
            "full_name": p.get("full_name"),
            "category": p.get("category"),
            "school_level": p.get("school_level"),
            "size": p.get("size"),
            "unit": p.get("unit") or "pcs",
            "current_stock": int(current[i]),
            "forecast_units": round(float(sku_week[i, :weeks_ahead].sum()), 2),
            "lead_time_demand": round(float(mu_cover[i]), 2),  # nama kolom lama; isinya permintaan 1 bulan
            "min_stock": int(min_stock[i]),
            "order_up_to": int(order_up_to[i]),
            "recommended_order_qty": int(order_qty[i]),
            "status": str(status[i]),
            "wholesale_price": int(price) if price is not None else None,
            "estimated_order_value_rp": int(order_qty[i] * int(price)) if price is not None else None,
        })
    rank = {"KRITIS": 0, "MENIPIS": 1, "AMAN": 2}
    recs.sort(key=lambda r: (rank[r["status"]], -r["recommended_order_qty"], -r["forecast_units"], r["sku_code"] or ""))

    forecasts = []
    for j in range(weeks_ahead):
        ws = target_weeks[j]
        forecasts.append({
            "week_start": ws.strftime("%Y-%m-%d"),
            "week_end": (ws + pd.Timedelta(days=6)).strftime("%Y-%m-%d"),
            "season_phase": _season_phase(cal.iloc[j]),
            "predicted_units": int(round(preds["units_umum"][j])),
            "predicted_transactions": int(round(preds["transactions"][j])),
            "predicted_revenue": int(round(preds["revenue"][j])),
        })

    return {
        "start_date": start.strftime("%Y-%m-%d"),
        "weeks_ahead": weeks_ahead,
        "data_until": (last_week + pd.Timedelta(days=6)).strftime("%Y-%m-%d"),
        "models": {
            t: {"model_name": b["model_name"], "holdout_metrics": b.get("holdout_metrics", {})}
            for t, b in bundles.items()
        },
        "policy": {
            "service_level": P.SERVICE_LEVEL,
            "lead_time_days": lead,
            "cover_days": P.COVER_DAYS,
            "review_days": P.REVIEW_DAYS,
            "min_stock_floor": P.MIN_STOCK_FLOOR,
            "dispersion_k": round(k, 4),
            "note": f"Stok minimum = kuantil 95% permintaan pembeli umum selama {P.COVER_DAYS} hari "
                    "(Negative Binomial). Pesanan mitra tidak termasuk.",
        },
        "totals": {
            "predicted_units": int(sum(f["predicted_units"] for f in forecasts)),
            "predicted_transactions": int(sum(f["predicted_transactions"] for f in forecasts)),
            "predicted_revenue": int(sum(f["predicted_revenue"] for f in forecasts)),
            "skus_to_order": int((order_qty > 0).sum()),
            "units_to_order": int(order_qty.sum()),
            "estimated_order_value_rp": int(sum(r["estimated_order_value_rp"] or 0 for r in recs)),
        },
        "forecasts": forecasts,
        "sku_recommendations": recs,
    }
