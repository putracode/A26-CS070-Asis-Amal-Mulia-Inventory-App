"""Konfigurasi Smart Insight: daftar section, bobot severity, dan threshold aturan.

Semua angka yang memengaruhi kapan sebuah insight muncul dikumpulkan di sini
agar mudah disesuaikan tanpa mengubah logika aturan.
"""

from __future__ import annotations

# Section mengikuti id chart di halaman Dasbor gabungan (frontend).
SECTION_OVERALL = "overall"
SECTIONS: tuple[str, ...] = (
    SECTION_OVERALL,
    "tren-bulanan",
    "per-jenjang",
    "produk-terlaris",
    "pergerakan-stok",
    "stok-menipis",
    "metode-pembayaran",
    "komposisi-pembeli",
)

SEVERITIES: tuple[str, ...] = ("danger", "warning", "success", "info")

# Bobot untuk skor ranking: score = bobot_severity x magnitude (0..1).
SEVERITY_WEIGHT: dict[str, float] = {
    "danger": 1.0,
    "warning": 0.75,
    "success": 0.5,
    "info": 0.35,
}

# Batas jumlah insight per section (selain overall, yang memakai options.max_insights).
SECTION_LIMIT = 3

THRESHOLDS: dict[str, float] = {
    # Tren penjualan: perubahan omzet minimal (persen) agar dianggap naik/turun.
    "trend_change_pct": 15.0,
    # Produk terlaris: jumlah produk yang disebut.
    "top_n": 3,
    # Produk naik daun: pertumbuhan minimal (persen) dan tambahan qty minimal (pcs).
    "rising_min_growth_pct": 50.0,
    "rising_min_delta_qty": 5,
    # Pergeseran porsi jenjang / metode pembayaran (poin persen).
    "share_shift_pp": 10.0,
    "payment_shift_pp": 10.0,
    # Stok tidak bergerak: hari tanpa penjualan.
    "dead_stock_days": 60,
    # Stok berlebih: stok dibanding kebutuhan 1 bulan (sama dengan cakupan stok minimum forecasting).
    "overstock_ratio": 3.0,
    "demand_horizon_days": 30,
    # Musim tahun ajaran baru (minggu relatif terhadap hari pertama sekolah, sama dengan
    # forecasting/service.py::_season_phase): menjelang -10..-3, puncak -2..+1.
    "season_pre_weeks": 10,
    "season_warn_weeks": 6,
}

# Status stok mengikuti backend (backend/src/utils/stock-status.js) dan forecasting/pipeline.py:
#   KRITIS  : stok <= floor(min_stock / 2)
#   MENIPIS : stok <= min_stock
#   AMAN    : selain itu
STATUS_KRITIS = "KRITIS"
STATUS_MENIPIS = "MENIPIS"
STATUS_AMAN = "AMAN"

# Nama metode pembayaran yang dianggap tunai (lowercase).
CASH_METHODS: frozenset[str] = frozenset({"tunai", "cash"})

DEFAULT_MAX_INSIGHTS = 6
