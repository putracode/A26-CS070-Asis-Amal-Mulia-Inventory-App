"""Setiap aturan diuji dengan data kecil yang hasilnya bisa dihitung manual."""

from smart_insight.rules.level import level_share, level_shift
from smart_insight.rules.payment import payment_mix, payment_shift
from smart_insight.rules.sales import peak_month, rising_product, sales_trend, top_product
from smart_insight.rules.season import forecast_outlook, school_start, season_approaching
from smart_insight.rules.stock import dead_stock, low_stock, overstock, stock_critical
from smart_insight.schemas import StockItem


# ------------------------------------------------------------------ sales ---


def test_sales_trend_up(make_ctx):
    # 13 jt vs 10 jt = naik 30% (>= 15%)
    [ins] = sales_trend(make_ctx())
    assert ins.severity == "success"
    assert ins.data["change_pct"] == 30.0
    assert "naik 30%" in ins.message
    assert "dari Rp 10 juta menjadi Rp 13 juta" in ins.message


def test_sales_trend_down(make_ctx):
    [ins] = sales_trend(make_ctx(current={"revenue": 7_000_000, "transactions": 100, "qty": 300}))
    assert ins.severity == "warning"
    assert "turun 30%" in ins.message


def test_sales_trend_flat(make_ctx):
    [ins] = sales_trend(make_ctx(current={"revenue": 10_500_000, "transactions": 190, "qty": 410}))
    assert ins.severity == "info"
    assert ins.title == "Penjualan stabil"


def test_sales_trend_skipped_without_previous(make_ctx):
    assert sales_trend(make_ctx(previous=None)) == []


def test_peak_month(make_ctx):
    trend = [
        {"month": "2025-05", "total_transactions": 100, "total_revenue": 5_000_000},
        {"month": "2025-06", "total_transactions": 300, "total_revenue": 20_000_000},
        {"month": "2025-07", "total_transactions": 150, "total_revenue": 9_000_000},
    ]
    [ins] = peak_month(make_ctx(monthly_trend=trend))
    assert ins.data["month"] == "2025-06"
    assert "Juni 2025" in ins.message
    assert peak_month(make_ctx(monthly_trend=trend[:1])) == []


def test_top_product_share_and_runners(make_ctx):
    products = [
        {"item_name": "Rok SMP", "total_sold": 50},
        {"item_name": "Kemeja SD", "total_sold": 100},
        {"item_name": "Dasi SD", "total_sold": 25},
        {"item_name": "Topi", "total_sold": 5},
    ]
    [ins] = top_product(make_ctx(top_products=products))
    # 100 dari qty periode 500 = 20%
    assert ins.message.startswith("Kemeja SD paling banyak dibeli: 100 pcs, atau 20% dari semua barang terjual.")
    assert "Menyusul Rok SMP (50 pcs) dan Dasi SD (25 pcs)." in ins.message
    assert [p["item_name"] for p in ins.data["top"]] == ["Kemeja SD", "Rok SMP", "Dasi SD"]


def test_top_product_uses_each_product_unit(make_ctx):
    # Topi is sold per pack (bks); its own unit is kept instead of a fixed "pcs" (issue #24).
    products = [
        {"item_name": "Topi SD", "unit": "bks", "total_sold": 120},
        {"item_name": "Kemeja SD", "total_sold": 100},
    ]
    [ins] = top_product(make_ctx(top_products=products))
    assert ins.message.startswith("Topi SD paling banyak dibeli: 120 bks,")
    assert "Menyusul Kemeja SD (100 pcs)." in ins.message


def test_rising_product(make_ctx):
    products = [
        {"item_name": "Kemeja SD", "total_sold": 30, "previous_sold": 10},   # +200%, +20 pcs -> masuk
        {"item_name": "Rok SMP", "total_sold": 12, "previous_sold": 10},     # +20% -> tidak
        {"item_name": "Sabuk", "total_sold": 12, "previous_sold": 0},        # baru, >= 10 pcs -> masuk
        {"item_name": "Dasi", "total_sold": 6, "previous_sold": 0},          # baru tapi < 10 -> tidak
    ]
    result = rising_product(make_ctx(top_products=products))
    assert [i.key for i in result] == ["Kemeja SD", "Sabuk"]
    assert result[0].message == "Penjualan Kemeja SD naik 3 kali lipat, dari 10 menjadi 30 pcs."
    assert result[1].title == "Mulai dicari"


# ------------------------------------------------------------------ level ---


def test_level_share_and_shift(make_ctx):
    levels = [
        {"school_level": "SD", "qty": 60, "previous_qty": 40},
        {"school_level": "SMP", "qty": 40, "previous_qty": 60},
    ]
    [share] = level_share(make_ctx(level_share=levels))
    assert share.data == {"school_level": "SD", "qty": 60, "share_pct": 60.0}

    shifts = level_shift(make_ctx(level_share=levels))
    # SD 40% -> 60% (+20 poin), SMP 60% -> 40% (-20 poin)
    assert {i.key: i.data["delta_pp"] for i in shifts} == {"SD": 20.0, "SMP": -20.0}
    assert "naik 20 poin dan sekarang menjadi 60%" in shifts[0].message


def test_level_shift_below_threshold(make_ctx):
    levels = [
        {"school_level": "SD", "qty": 55, "previous_qty": 50},
        {"school_level": "SMP", "qty": 45, "previous_qty": 50},
    ]
    assert level_shift(make_ctx(level_share=levels)) == []


# ---------------------------------------------------------------- payment ---


def test_payment_mix_and_shift(make_ctx):
    methods = [
        {"payment_method": "Tunai", "total_transactions": 60, "previous_transactions": 90},
        {"payment_method": "QRIS", "total_transactions": 30, "previous_transactions": 5},
        {"payment_method": "Debit", "total_transactions": 10, "previous_transactions": 5},
    ]
    [mix] = payment_mix(make_ctx(payment_methods=methods))
    assert mix.data["top_method"] == "Tunai"
    assert mix.data["noncash_share_pct"] == 40.0

    [shift] = payment_shift(make_ctx(payment_methods=methods))
    # non-tunai 10% -> 40% = naik 30 poin
    assert shift.data["delta_pp"] == 30.0
    assert "naik 30 poin" in shift.message




# ------------------------------------------------------------------ stock ---


def _item(sku, stock, minimum, order_up_to=None, sold=0, last_sold=None, monthly=None):
    return {
        "sku_code": sku,
        "full_name": sku,
        "current_stock": stock,
        "min_stock": minimum,
        "order_up_to": order_up_to,
        "sold_in_period": sold,
        "last_sold_date": last_sold,
        "monthly_demand": monthly,
    }


def test_status_matches_backend_formula():
    # min 5 -> floor(5/2) = 2: <=2 KRITIS, <=5 MENIPIS, >5 AMAN (backend computeStatus)
    status = {s: StockItem.model_validate(_item("X", s, 5)).status for s in (0, 2, 3, 5, 6)}
    assert status == {0: "KRITIS", 2: "KRITIS", 3: "MENIPIS", 5: "MENIPIS", 6: "AMAN"}
    # saran pesan = order_up_to - stok bila stok <= min_stock (backend computeRestockQty)
    assert StockItem.model_validate(_item("X", 3, 5, order_up_to=12)).restock_qty == 9
    assert StockItem.model_validate(_item("X", 6, 5, order_up_to=12)).restock_qty == 0


def test_stock_critical(make_ctx):
    stock = [
        _item("A", 2, 10, order_up_to=15, sold=30),  # KRITIS, 1/hari -> habis ±2 hari
        _item("B", 5, 10),                          # KRITIS (5 <= 5), tanpa penjualan
        _item("C", 0, 4),                           # habis
        _item("D", 6, 10),                          # MENIPIS -> bukan kritis
        _item("E", 0, 0),                           # min_stock 0 -> diabaikan
    ]
    result = stock_critical(make_ctx(stock=stock))
    assert [i.key for i in result] == ["C", "A", "B"]
    assert result[0].title == "Stok habis"
    assert result[0].action["qty"] == 8  # tanpa order_up_to: 2 x min_stock - stok
    assert result[1].message == (
        "Stok A tinggal 2 pcs, jauh di bawah minimum 10 pcs. Dengan penjualan seperti sekarang, kira-kira habis dalam 2 hari."
    )
    assert result[1].action == {"type": "restock", "label": "Pesan minimal 13 pcs", "qty": 13}
    assert result[2].message.endswith("jauh di bawah minimum 10 pcs.")
    assert result[2].data["days_left"] is None


def test_low_stock_only_menipis(make_ctx):
    stock = [_item("A", 5, 10), _item("B", 6, 10), _item("C", 9, 10), _item("D", 50, 10)]
    [ins] = low_stock(make_ctx(stock=stock))
    assert ins.data["count"] == 2
    assert [i["sku_code"] for i in ins.data["items"]] == ["B", "C"]
    assert ins.data["units_to_order"] == 14 + 11
    assert ins.message.startswith("2 barang stoknya sudah di bawah minimum, di antaranya B (sisa 6, minimal 10 pcs)")


def test_dead_stock(make_ctx):
    stock = [
        _item("A", 20, 5, last_sold="2025-03-01"),  # 133 hari -> tidak bergerak
        _item("B", 0, 5, last_sold="2025-03-01"),   # stok 0 -> abaikan
        _item("C", 20, 5, last_sold="2025-07-01"),  # baru terjual
    ]
    [ins] = dead_stock(make_ctx(stock=stock))
    assert ins.data["count"] == 1
    assert ins.data["items"][0]["idle_days"] == 133


def test_dead_stock_skipped_without_dates(make_ctx):
    ctx = make_ctx(stock=[_item("A", 20, 5)])
    assert dead_stock(ctx) == []
    assert ctx.warnings


def test_overstock(make_ctx):
    # 3 terjual / 30 hari = 0,1/hari -> kebutuhan 30 hari = 3; stok 50 > 3 x 3
    stock = [_item("A", 50, 5, sold=3), _item("B", 5, 5, sold=3)]
    [ins] = overstock(make_ctx(stock=stock))
    assert [i["sku_code"] for i in ins.data["items"]] == ["A"]


def test_monthly_demand_preferred_over_period_rate(make_ctx):
    # monthly_demand 60 -> 2/hari; stok 4 -> habis ±2 hari
    ctx = make_ctx(stock=[_item("A", 4, 10, order_up_to=20, sold=1, monthly=60)])
    [ins] = stock_critical(ctx)
    assert ins.data["demand_source"] == "forecast"
    assert ins.data["days_left"] == 2.0
    assert ins.action["qty"] == 16


# ----------------------------------------------------------------- season ---


def test_school_start_matches_forecasting_calendar():
    from forecasting.pipeline import SCHOOL_START

    assert {y: school_start(y) for y in SCHOOL_START} == SCHOOL_START


def test_season_peak(make_ctx):
    # sekolah mulai 14 Jul 2025; 12 Jul = -0,3 minggu -> puncak
    [ins] = season_approaching(make_ctx(as_of="2025-07-12"))
    assert ins.key == "active"
    assert ins.severity == "warning"
    assert "14 Jul 2025" in ins.message


def test_season_upcoming(make_ctx):
    [near] = season_approaching(make_ctx(as_of="2025-06-02"))   # 6 minggu lagi
    assert (near.key, near.severity, near.data["weeks_to_school"]) == ("upcoming", "warning", -6.0)
    assert "sekitar 6 minggu lagi" in near.message
    [far] = season_approaching(make_ctx(as_of="2025-05-12"))    # 9 minggu lagi
    assert far.severity == "info"


def test_season_quiet(make_ctx):
    assert season_approaching(make_ctx(as_of="2025-01-31")) == []
    assert season_approaching(make_ctx(as_of="2025-07-25")) == []  # sudah lewat puncak


# --------------------------------------------------------------- forecast ---


def test_forecast_outlook(make_ctx):
    forecast = {
        "data_until": "2025-07-13",
        "weeks": [
            {"week_start": "2025-07-21", "week_end": "2025-07-27", "season_phase": "Awal tahun ajaran",
             "predicted_units": 120, "predicted_transactions": 80, "predicted_revenue": 9_000_000},
            {"week_start": "2025-07-14", "week_end": "2025-07-20", "season_phase": "Puncak tahun ajaran baru",
             "predicted_units": 300, "predicted_transactions": 150, "predicted_revenue": 21_000_000},
        ],
    }
    [ins] = forecast_outlook(make_ctx(forecast=forecast))
    assert ins.title == "Perkiraan 2 minggu ke depan"
    assert ins.message == (
        "Dalam 2 minggu ke depan (14 Jul – 27 Jul 2025), pembeli umum diperkirakan membeli sekitar 420 unit "
        "dengan omzet kurang lebih Rp 30 juta. Periode ini bertepatan dengan puncak tahun ajaran baru."
    )
    assert forecast_outlook(make_ctx()) == []


# ---------------------------------------------------------------- wording ---


def test_friendly_formatters():
    from datetime import date

    from smart_insight.metrics import describe_period, format_rupiah_short

    assert format_rupiah_short(746_855_500) == "Rp 746,9 juta"
    assert format_rupiah_short(13_000_000) == "Rp 13 juta"
    assert format_rupiah_short(1_250_000_000) == "Rp 1,3 miliar"
    assert format_rupiah_short(850_000) == "Rp 850.000"
    end = date(2026, 12, 8)
    assert describe_period(date(2025, 12, 8), end, end) == "setahun terakhir"
    assert describe_period(date(2026, 11, 8), end, end) == "sebulan terakhir"
    assert describe_period(date(2026, 9, 9), end, end) == "3 bulan terakhir"
    assert describe_period(date(2025, 6, 13), date(2025, 7, 12), end) == "pada 13 Jun – 12 Jul 2025"


def test_format_times():
    from smart_insight.metrics import format_times

    assert format_times(3.0) == "3 kali lipat"
    assert format_times(3.4) == "lebih dari 3 kali lipat"
    assert format_times(28.5) == "lebih dari 28 kali lipat"
    assert format_times(28.8) == "hampir 29 kali lipat"


def test_payment_mix_reads_naturally(make_ctx):
    from smart_insight.rules.payment import payment_mix

    methods = [{"payment_method": "Tunai", "total_transactions": 79}, {"payment_method": "QRIS", "total_transactions": 21}]
    [ins] = payment_mix(make_ctx(payment_methods=methods))
    assert ins.message == "Sebagian besar pembeli bayar tunai (79% nota), sedangkan yang non-tunai 21%."


# ------------------------------------------------------- chart captions ---


def test_trend_caption_describes_chart(make_ctx):
    # 12 bulan seperti grafik Dasbor; Desember 2026 belum selesai (as_of 8 Des).
    units = {"2025-12": 143, "2026-01": 249, "2026-02": 1012, "2026-03": 163, "2026-04": 365, "2026-05": 350,
             "2026-06": 1151, "2026-07": 2418, "2026-08": 560, "2026-09": 338, "2026-10": 485, "2026-11": 194,
             "2026-12": 43}
    trend = [{"month": m, "total_units": u, "total_revenue": u * 100_000, "total_transactions": 10}
             for m, u in units.items()]
    ctx = make_ctx(monthly_trend=trend, period={"start": "2025-12-08", "end": "2026-12-08"}, as_of="2026-12-08")
    [ins] = peak_month(ctx)
    assert ins.message == (
        "Penjualan paling ramai pada Juli 2026 (2.418 unit), hampir 4 kali lipat rata-rata bulanan. "
        "Puncak berikutnya ada di Februari 2026 (1.012 unit). Bulan paling sepi Desember 2025 (143 unit). "
        "Angka Desember 2026 belum lengkap karena bulannya belum selesai."
    )
    assert ins.data["partial_month"] == "2026-12"


def test_customer_mix(make_ctx):
    from smart_insight.rules.customer import customer_mix

    mix = [
        {"customer_type": "UMUM", "total_units": 3963, "total_transactions": 2098, "previous_units": 3000},
        {"customer_type": "MITRA", "total_units": 3508, "total_transactions": 85, "previous_units": 1000},
    ]
    [ins] = customer_mix(make_ctx(customer_mix=mix))
    assert ins.message == (
        "Pembeli umum membeli 53% barang dari 2.098 nota, sedangkan mitra/sekolah 47% hanya dari 85 nota, "
        "rata-rata 41 unit sekali pesan. Porsi mitra naik 22 poin dari periode sebelumnya."
    )
    only_umum = customer_mix(make_ctx(customer_mix=mix[:1]))
    assert only_umum[0].title == "Pembeli umum"
    assert customer_mix(make_ctx()) == []
