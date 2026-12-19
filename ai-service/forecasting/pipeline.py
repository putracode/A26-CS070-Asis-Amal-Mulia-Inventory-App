"""Pipeline forecasting permintaan & stok minimum per SKU.

Dipakai bersama oleh notebook `Forecasting_XGBoost_LGBM_LSTM.ipynb` (pelatihan & evaluasi) dan
`service.py` (API), supaya fitur, porsi SKU, dan rumus stok minimum di keduanya identik.

Alur:
  1. Deret mingguan (minggu = Senin s/d Minggu): unit terjual pembeli umum (`units_umum`),
     jumlah transaksi, dan omzet pembeli umum (`revenue`). Omzet mitra tidak diramal karena
     datang dari pesanan besar yang waktunya tidak bisa ditebak dari pola musim.
  2. Fitur hanya dari kalender (diketahui di muka) dan lag >= MIN_LAG minggu, sehingga satu model
     bisa meramal sampai MAX_HORIZON minggu ke depan tanpa memakai data yang belum terjadi.
  3. Ramalan total unit pembeli umum dibagi ke tiap SKU dengan porsi historis musim yang sama
     (top-down), karena penjualan per SKU per minggu sangat jarang (sebagian besar nol).
  4. Stok minimum per SKU = kuantil service level dari permintaan selama COVER_DAYS (1 bulan)
     (distribusi Negative Binomial), pesanan mitra tidak dihitung karena dipesan khusus.
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

# --------------------------------------------------------------------------------------
# Konstanta
# --------------------------------------------------------------------------------------
# Kalender Indonesia. Tahun 2028 masih perkiraan; perbarui setiap tahun.
SCHOOL_START = {
    2023: date(2023, 7, 17), 2024: date(2024, 7, 15), 2025: date(2025, 7, 14),
    2026: date(2026, 7, 13), 2027: date(2027, 7, 12), 2028: date(2028, 7, 17),
}
RAMADAN = [
    (date(2023, 3, 23), date(2023, 4, 21)), (date(2024, 3, 11), date(2024, 4, 9)),
    (date(2025, 3, 1), date(2025, 3, 30)), (date(2026, 2, 18), date(2026, 3, 19)),
    (date(2027, 2, 8), date(2027, 3, 9)), (date(2028, 1, 28), date(2028, 2, 25)),
]
IDUL_FITRI = [date(2023, 4, 22), date(2024, 4, 10), date(2025, 3, 31),
              date(2026, 3, 20), date(2027, 3, 10), date(2028, 2, 26)]

MIN_LAG = 13          # fitur lag paling baru = 13 minggu sebelum minggu target
MAX_HORIZON = 12      # ramalan maksimal 12 minggu ke depan (< MIN_LAG, jadi tanpa kebocoran)
SERVICE_LEVEL = 0.95
LEAD_TIME_NORMAL, LEAD_TIME_PEAK = 7, 14   # hari; musim ramai = bulan pesan Mei-Juli
PEAK_SUPPLY_MONTHS = (5, 6, 7)
REVIEW_DAYS = 7       # pemilik belanja/cek stok seminggu sekali
COVER_DAYS = 30       # stok minimum harus cukup untuk permintaan 1 bulan (keputusan pemilik)
MIN_STOCK_FLOOR = 1   # setiap SKU minimal punya 1 stok
SHARE_WINDOW_WEEKS = 104
SHARE_SEASON_WEIGHT = 0.7
SHARE_SEASON_HALFWIDTH = 4   # minggu: porsi "musim yang sama" = minggu kalender yang berjarak <= 4 minggu dari target
SHARE_PSEUDO = 0.05
DISPERSION_BLOCK_WEEKS = 4   # dispersi diestimasi pada jumlah 4 minggu, sesuai cakupan stok minimum 1 bulan
PEAK_SEASON_WEEKS = (-10, 6)  # minggu relatif terhadap awal tahun ajaran yang dianggap musim ramai

TARGETS = {
    "units_umum": "Unit terjual (pembeli umum)",
    "transactions": "Jumlah transaksi",
    "revenue": "Omzet pembeli umum (Rp)",
}
CALENDAR_FEATURES = ["woy_sin", "woy_cos", "weeks_to_school", "school_peak", "pre_school",
                     "ramadan_frac", "lebaran_frac", "closed_frac", "month"]
LAG_FEATURES = ["log_lag52", "log_lag52_s", "log_lag104_s", "log_seasonal", "log_seasonal_adj",
                "log_lag13", "level_ratio"]
FEATURES = CALENDAR_FEATURES + LAG_FEATURES

# Batas stok minimum lama (README_DATA_HANDOFF), hanya untuk pembanding di backtest.
OLD_FAST_SIZES = {"L", "M", "XL", "S", "7", "8", "9", "10", "13", "14", "15", "16", "28", "30"}


# --------------------------------------------------------------------------------------
# Data
# --------------------------------------------------------------------------------------
def monday(d) -> pd.Timestamp:
    d = pd.Timestamp(d).normalize()
    return d - pd.Timedelta(days=d.weekday())


def load_handoff(handoff_dir: str | Path) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    handoff_dir = Path(handoff_dir)
    read = lambda n: pd.read_csv(handoff_dir / f"{n}.csv", encoding="utf-8-sig")  # noqa: E731
    products, trx, items = read("products"), read("transactions"), read("transaction_items")
    trx["transaction_date"] = pd.to_datetime(trx["transaction_date"])
    return products, trx, items


def sales_lines(trx: pd.DataFrame, items: pd.DataFrame) -> pd.DataFrame:
    """Satu baris per item terjual, dengan tanggal, minggu, dan penanda pembeli umum."""
    lines = items.merge(trx[["transaction_code", "transaction_date", "customer_code"]], on="transaction_code")
    lines["week_start"] = lines["transaction_date"] - pd.to_timedelta(lines["transaction_date"].dt.weekday, unit="D")
    lines["is_umum"] = lines["customer_code"] == "UMUM"
    return lines


def weekly_totals(trx: pd.DataFrame, lines: pd.DataFrame,
                  start: pd.Timestamp | None = None, end: pd.Timestamp | None = None) -> pd.DataFrame:
    """Deret mingguan lengkap (minggu tanpa transaksi = 0)."""
    tw = trx["transaction_date"] - pd.to_timedelta(trx["transaction_date"].dt.weekday, unit="D")
    start = monday(start if start is not None else tw.min())
    end = monday(end if end is not None else tw.max())
    idx = pd.date_range(start, end, freq="7D", name="week_start")
    out = pd.DataFrame(index=idx)
    out["units_umum"] = lines[lines.is_umum].groupby("week_start")["quantity"].sum()
    out["units_mitra"] = lines[~lines.is_umum].groupby("week_start")["quantity"].sum()
    out["transactions"] = trx.groupby(tw).size()
    umum = trx["customer_code"] == "UMUM"
    out["revenue"] = trx[umum].groupby(tw[umum])["total_amount"].sum()        # omzet pembeli umum (yang diramal)
    out["revenue_mitra"] = trx[~umum].groupby(tw[~umum])["total_amount"].sum()  # hanya untuk analisis
    return out.fillna(0).astype(float)


def sku_weekly_umum(lines: pd.DataFrame) -> pd.DataFrame:
    """Penjualan pembeli umum per SKU per minggu (hanya baris bukan nol)."""
    g = lines[lines.is_umum].groupby(["sku_code", "week_start"], as_index=False)["quantity"].sum()
    return g.rename(columns={"quantity": "qty"})


def history_payload(products: pd.DataFrame, trx: pd.DataFrame, items: pd.DataFrame,
                    until: pd.Timestamp | None = None) -> dict[str, Any]:
    """Bentuk data yang sama dengan yang dikirim backend ke API (untuk uji lokal & notebook)."""
    lines = sales_lines(trx, items)
    if until is not None:
        lines = lines[lines.transaction_date <= until]
        trx = trx[trx.transaction_date <= until]
    wt = weekly_totals(trx, lines)
    sw = sku_weekly_umum(lines)
    return {
        "products": products.to_dict(orient="records"),
        "weekly_history": [
            {"week_start": d.strftime("%Y-%m-%d"), "units_umum": r.units_umum,
             "transactions": r.transactions, "revenue": r.revenue}
            for d, r in wt.iterrows()
        ],
        "sku_weekly_sales": [
            {"sku_code": r.sku_code, "week_start": r.week_start.strftime("%Y-%m-%d"), "qty": int(r.qty)}
            for r in sw.itertuples()
        ],
    }


# --------------------------------------------------------------------------------------
# Fitur
# --------------------------------------------------------------------------------------
def _weeks_to_school(ws: pd.Timestamp) -> float:
    d = ws.date()
    candidates = [s for s in SCHOOL_START.values() if abs((d - s).days) <= 200]
    if not candidates:
        return 26.0
    s = min(candidates, key=lambda x: abs((d - x).days))
    return float(np.clip((d - s).days / 7.0, -26, 26))


def is_peak_season(ws: pd.Timestamp) -> bool:
    lo, hi = PEAK_SEASON_WEEKS
    return lo <= _weeks_to_school(pd.Timestamp(ws)) <= hi


def calendar_features(weeks: pd.DatetimeIndex) -> pd.DataFrame:
    rows = []
    for ws in weeks:
        days = [ws.date() + timedelta(days=i) for i in range(7)]
        woy = ws.isocalendar().week
        wts = _weeks_to_school(ws)
        rows.append({
            "woy_sin": np.sin(2 * np.pi * woy / 52.18),
            "woy_cos": np.cos(2 * np.pi * woy / 52.18),
            "weeks_to_school": wts,
            "school_peak": float(np.exp(-0.5 * ((wts + 0.5) / 2.5) ** 2)),
            "pre_school": float(-6 <= wts <= 0),
            "ramadan_frac": sum(any(a <= d <= b for a, b in RAMADAN) for d in days) / 7,
            "lebaran_frac": sum(any(-1 <= (d - f).days <= 3 for f in IDUL_FITRI) for d in days) / 7,
            "closed_frac": sum((d.month, d.day) in {(1, 1), (12, 25)} for d in days) / 7,
            "month": float(ws.month),
        })
    return pd.DataFrame(rows, index=weeks)


def lag_features(y: pd.Series, weeks: pd.DatetimeIndex) -> pd.DataFrame:
    """Fitur lag untuk minggu target; hanya memakai nilai >= MIN_LAG minggu sebelumnya."""
    def at(lag: int) -> np.ndarray:
        return y.reindex(weeks - pd.Timedelta(weeks=lag)).to_numpy(dtype=float)

    def mean_of(lags) -> np.ndarray:
        with np.errstate(all="ignore"):
            arr = np.vstack([at(k) for k in lags])
            cnt = np.sum(~np.isnan(arr), axis=0)
            return np.where(cnt > 0, np.nansum(arr, axis=0) / np.maximum(cnt, 1), np.nan)

    lag52, lag104 = at(52), at(104)
    lag52_s, lag104_s = mean_of(range(50, 55)), mean_of(range(102, 107))
    lag104_s = np.where(np.isnan(lag104_s), lag52_s, lag104_s)
    seasonal = np.where(np.isnan(lag104_s), lag52_s, (lag52_s + lag104_s) / 2)
    recent, recent_ly = mean_of(range(MIN_LAG, MIN_LAG + 8)), mean_of(range(MIN_LAG + 52, MIN_LAG + 60))
    ratio = np.clip((recent + 1) / (recent_ly + 1), 0.5, 2.0)
    ratio = np.where(np.isnan(ratio), 1.0, ratio)
    df = pd.DataFrame({
        "lag52": lag52, "lag104": lag104,
        "log_lag52": np.log1p(np.where(np.isnan(lag52), lag52_s, lag52)),
        "log_lag52_s": np.log1p(lag52_s),
        "log_lag104_s": np.log1p(lag104_s),
        "log_seasonal": np.log1p(seasonal),
        "log_seasonal_adj": np.log1p(seasonal * ratio),
        "log_lag13": np.log1p(at(MIN_LAG)),
        "level_ratio": ratio,
        # Selisih musiman log (minggu ini vs 52 minggu sebelumnya) pada lag 13 dan 14, dipakai SARIMA.
        "sar_z13": np.log1p(at(MIN_LAG)) - np.log1p(at(MIN_LAG + 52)),
        "sar_z14": np.log1p(at(MIN_LAG + 1)) - np.log1p(at(MIN_LAG + 53)),
    }, index=weeks)
    return df


def design_matrix(y: pd.Series, weeks: pd.DatetimeIndex) -> pd.DataFrame:
    """Fitur kalender + lag. Baris tanpa histori 1 tahun (lag52 kosong) tetap ada tapi bernilai NaN."""
    return pd.concat([calendar_features(weeks), lag_features(y, weeks)], axis=1)


def seasonal_naive(X: pd.DataFrame) -> np.ndarray:
    """Pembanding: rata-rata minggu yang sama 1 dan 2 tahun sebelumnya.

    Bila minggu persis tahun lalu tidak ada di histori, dipakai rata-rata 5 minggu di sekitarnya.
    """
    both = X[["lag52", "lag104"]].to_numpy(dtype=float)
    with np.errstate(all="ignore"):
        naive = np.where(np.isnan(both[:, 1]), both[:, 0], np.nanmean(both, axis=1))
    return np.where(np.isnan(naive), np.expm1(X["log_seasonal"].to_numpy(dtype=float)), naive)


# --------------------------------------------------------------------------------------
# Metrik
# --------------------------------------------------------------------------------------
def metrics(y_true, y_pred) -> dict[str, float]:
    y = np.asarray(y_true, dtype=float)
    p = np.clip(np.asarray(y_pred, dtype=float), 0, None)
    err = np.abs(y - p)
    wape = err.sum() / max(np.abs(y).sum(), 1e-9)
    ss_res = ((y - p) ** 2).sum()
    ss_tot = ((y - y.mean()) ** 2).sum()
    nz = y > 0  # MAPE hanya untuk periode yang ada penjualannya (pembagi nol tidak terdefinisi)
    return {
        "MAE": float(err.mean()),
        "RMSE": float(np.sqrt(((y - p) ** 2).mean())),
        "MAPE (%)": float(100 * np.mean(err[nz] / y[nz])) if nz.any() else float("nan"),
        "WAPE (%)": float(100 * wape),
        "Akurasi (%)": float(100 * (1 - wape)),
        "R2": float(1 - ss_res / ss_tot) if ss_tot > 0 else float("nan"),
    }


def month_key(weeks: pd.DatetimeIndex) -> pd.PeriodIndex:
    """Bulan sebuah minggu = bulan hari Kamisnya (konvensi ISO), dipakai sama untuk aktual & ramalan."""
    return (pd.DatetimeIndex(weeks) + pd.Timedelta(days=3)).to_period("M")


def monthly(values, weeks: pd.DatetimeIndex) -> pd.Series:
    return pd.Series(np.asarray(values, dtype=float), index=month_key(weeks)).groupby(level=0).sum()


# --------------------------------------------------------------------------------------
# Model
# --------------------------------------------------------------------------------------
def predict_bundle(bundle: dict[str, Any], X: pd.DataFrame) -> np.ndarray:
    """Prediksi skala asli untuk setiap baris X (urut minggu, berurutan).

    - Model ML dengan `residual=True` meramal log1p(aktual) - log_seasonal (koreksi terhadap pola
      musiman), lalu log_seasonal ditambahkan kembali.
    - `ensemble` = rata-rata prediksi anggotanya (skala asli).
    - Untuk LSTM, baris pertama (lookback - 1) tidak punya urutan lengkap sehingga bernilai NaN;
      pemanggil harus menyertakan minggu-minggu sebelumnya bila butuh prediksi di awal.
    """
    kind = bundle["kind"]
    if kind == "ensemble":
        return np.mean([predict_bundle(m, X) for m in bundle["members"]], axis=0)
    if kind == "seasonal_naive":
        return np.clip(seasonal_naive(X), 0, None)
    if kind == "seasonal_mean":
        return np.clip(np.expm1(X["log_seasonal"].to_numpy(dtype=float)), 0, None)
    if kind == "sarima":
        return _predict_sarima(bundle, X)
    feats = bundle["features"]
    Xf = X[feats].to_numpy(dtype=float)
    if bundle.get("scaler") is not None:
        Xf = bundle["scaler"].transform(Xf)
    if kind == "lstm":
        lb = bundle["lookback"]
        model = bundle.get("_keras")
        if model is None:
            model = bundle["_keras"] = _load_keras(bundle["keras_path"])
        raw = np.full(len(Xf), np.nan)
        if len(Xf) >= lb:
            seq = np.stack([Xf[i - lb + 1: i + 1] for i in range(lb - 1, len(Xf))])
            # Panggilan langsung (bukan model.predict) agar tidak memicu tf.function retracing berulang.
            out = np.asarray(model(seq.astype("float32"), training=False)).ravel()
            raw[lb - 1:] = out * bundle["y_std"] + bundle["y_mean"]
    else:
        raw = bundle["model"].predict(Xf)
    if bundle.get("residual"):
        raw = raw + X["log_seasonal"].to_numpy(dtype=float)
    return np.clip(np.expm1(raw), 0, None)


def _predict_sarima(bundle: dict[str, Any], X: pd.DataFrame) -> np.ndarray:
    """SARIMA(p,0,0)(0,1,0)52 pada log1p, diramal MIN_LAG langkah dari minggu t - MIN_LAG.

    z_t = log1p(y_t) - log1p(y_{t-52}) dimodelkan sebagai AR(p) dengan intersep. Ramalan z
    diulang MIN_LAG langkah, lalu ditambahkan kembali ke log1p minggu yang sama tahun lalu.
    """
    ar = np.asarray(bundle["ar"], dtype=float)
    state = np.nan_to_num(X[["sar_z13", "sar_z14"]].to_numpy(dtype=float)[:, :len(ar)])
    for _ in range(MIN_LAG):
        nxt = bundle["const"] + state @ ar
        state = np.column_stack([nxt, state[:, :-1]]) if len(ar) > 1 else nxt[:, None]
    raw = X["log_lag52"].to_numpy(dtype=float) + state[:, 0]
    return np.clip(np.expm1(raw), 0, None)


def bundle_lookback(bundle: dict[str, Any]) -> int:
    if bundle["kind"] == "ensemble":
        return max(bundle_lookback(m) for m in bundle["members"])
    return int(bundle.get("lookback", 1))


def iter_bundles(bundle: dict[str, Any]):
    """Bundle beserta semua anggotanya (untuk menyimpan / memuat file Keras)."""
    yield bundle
    for m in bundle.get("members", []):
        yield from iter_bundles(m)


def _load_keras(path: str):
    from tensorflow import keras  # impor lambat: hanya bila model terpilih adalah LSTM
    return keras.models.load_model(path)


# --------------------------------------------------------------------------------------
# Porsi SKU (top-down)
# --------------------------------------------------------------------------------------
class SkuHistory:
    """Matriks penjualan pembeli umum per SKU x minggu, untuk menghitung porsi SKU."""

    def __init__(self, sku_codes: list[str], sku_weekly: pd.DataFrame, weeks: pd.DatetimeIndex):
        self.sku_codes = list(sku_codes)
        self.weeks = pd.DatetimeIndex(weeks)
        pos = {s: i for i, s in enumerate(self.sku_codes)}
        wpos = {w: j for j, w in enumerate(self.weeks)}
        Q = np.zeros((len(self.sku_codes), len(self.weeks)))
        sw = sku_weekly.copy()
        sw["week_start"] = pd.to_datetime(sw["week_start"])
        for s, w, q in zip(sw["sku_code"], sw["week_start"], sw["qty"]):
            if s in pos and w in wpos:
                Q[pos[s], wpos[w]] += q
        self.Q = Q
        self.woy = np.array([w.isocalendar().week for w in self.weeks])

    def shares(self, origin: pd.Timestamp, target_week: pd.Timestamp) -> np.ndarray:
        """Porsi tiap SKU dari total unit pembeli umum, memakai data s/d minggu `origin`.

        70% dari minggu kalender yang sama (+/- SHARE_SEASON_HALFWIDTH minggu) di tahun-tahun sebelumnya,
        30% dari seluruh jendela, supaya SKU yang kebetulan tidak terjual di periode itu tetap punya porsi.
        """
        o = self.weeks.searchsorted(pd.Timestamp(origin), side="right")
        lo = max(0, o - SHARE_WINDOW_WEEKS)
        win = self.Q[:, lo:o]
        d = np.abs(self.woy[lo:o] - pd.Timestamp(target_week).isocalendar().week) % 52
        same = np.minimum(d, 52 - d) <= SHARE_SEASON_HALFWIDTH
        q_all = win.sum(axis=1) + SHARE_PSEUDO
        q_season = win[:, same].sum(axis=1) + SHARE_PSEUDO
        return SHARE_SEASON_WEIGHT * q_season / q_season.sum() + (1 - SHARE_SEASON_WEIGHT) * q_all / q_all.sum()


# --------------------------------------------------------------------------------------
# Stok minimum (Negative Binomial)
# --------------------------------------------------------------------------------------
def lead_time_days(d) -> int:
    return LEAD_TIME_PEAK if pd.Timestamp(d).month in PEAK_SUPPLY_MONTHS else LEAD_TIME_NORMAL


def nb_quantile(mu, k: float, q: float = SERVICE_LEVEL) -> np.ndarray:
    mu = np.maximum(np.asarray(mu, dtype=float), 1e-9)
    return stats.nbinom.ppf(q, k, k / (k + mu)).astype(int)


def block_sum(matrix: np.ndarray, weeks: int = DISPERSION_BLOCK_WEEKS) -> np.ndarray:
    """Jumlahkan kolom mingguan menjadi blok `weeks` minggu (sisa di ujung dibuang)."""
    m = matrix.shape[1] // weeks * weeks
    return matrix[:, :m].reshape(matrix.shape[0], -1, weeks).sum(axis=2)


def estimate_dispersion(actual: np.ndarray, forecast: np.ndarray) -> float:
    """k Negative Binomial: Var = mu + mu^2 / k, diestimasi dari sisa ramalan (method of moments)."""
    excess = ((actual - forecast) ** 2 - forecast).sum()
    k = (forecast ** 2).sum() / max(excess, 1e-9)
    return float(np.clip(k, 0.2, 100.0))


def stock_policy(mu_cover, mu_cover_review, k: float) -> tuple[np.ndarray, np.ndarray]:
    """(stok minimum / titik pesan ulang, stok sasaran setelah pesan).

    mu_cover: rata-rata permintaan selama COVER_DAYS; mu_cover_review: selama COVER_DAYS + REVIEW_DAYS.
    """
    min_stock = np.maximum(MIN_STOCK_FLOOR, nb_quantile(mu_cover, k))
    target = np.maximum(min_stock + 1, nb_quantile(mu_cover_review, k))
    return min_stock, target


def stock_status(current, min_stock) -> np.ndarray:
    current, min_stock = np.asarray(current), np.asarray(min_stock)
    return np.where(current <= np.floor(min_stock / 2), "KRITIS",
                    np.where(current <= min_stock, "MENIPIS", "AMAN"))


def old_threshold(size: str, unit: str) -> int:
    if unit == "bks":
        return 5
    s = str(size)
    if s in OLD_FAST_SIZES:
        return 15
    if s in {"L5", "L6", "L7", "L8", "L9", "L10"} or (s.isdigit() and int(s) >= 37):
        return 5
    return 10


def simulate_policy(demand: np.ndarray, days: pd.DatetimeIndex, reorder_point: np.ndarray,
                    order_up_to: np.ndarray, initial: np.ndarray) -> dict[str, float]:
    """Simulasi stok harian (s, S) dengan belanja tiap Senin dan lead time per musim.

    demand: SKU x hari (permintaan pembeli umum aktual). reorder_point/order_up_to: SKU x hari
    (nilai yang berlaku pada hari itu; hanya hari Senin yang dipakai).
    """
    n_sku, n_day = demand.shape
    stock = initial.astype(float).copy()
    pipeline = np.zeros(n_sku)
    arrivals: dict[int, np.ndarray] = {}
    served = lost = stockout_days = 0.0
    stock_sum = np.zeros(n_sku)
    for t in range(n_day):
        if t in arrivals:
            stock += arrivals[t]
            pipeline -= arrivals.pop(t)
        if days[t].weekday() == 0:
            pos = stock + pipeline
            need = pos <= reorder_point[:, t]
            qty = np.where(need, np.maximum(order_up_to[:, t] - pos, 0), 0)
            if qty.any():
                arrive = t + lead_time_days(days[t])
                arrivals[arrive] = arrivals.get(arrive, np.zeros(n_sku)) + qty
                pipeline += qty
        d = demand[:, t]
        s = np.minimum(d, stock)
        served += s.sum()
        lost += (d - s).sum()
        stock -= s
        stockout_days += (stock <= 0).sum()
        stock_sum += stock
    return {
        "fill_rate": served / max(served + lost, 1e-9),
        "lost_units": lost,
        "stockout_sku_days_pct": stockout_days / (n_sku * n_day),
        "avg_stock_units": stock_sum.sum() / n_day,
        "avg_stock_per_sku": stock_sum.mean() / n_day,
    }
