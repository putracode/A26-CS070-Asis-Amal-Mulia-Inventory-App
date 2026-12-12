from datetime import date

import pytest

from smart_insight.metrics import (
    change_pct,
    days_left,
    format_month,
    format_number,
    format_pct,
    format_period,
    format_rupiah,
    join_names,
    period_days,
    share_delta_pp,
    share_pct,
)


def test_change_pct():
    assert change_pct(130, 100) == pytest.approx(30.0)
    assert change_pct(80, 100) == pytest.approx(-20.0)
    assert change_pct(50, 0) is None
    assert change_pct(50, None) is None


def test_share_and_delta():
    assert share_pct(25, 100) == pytest.approx(25.0)
    assert share_pct(5, 0) == 0.0
    # 30/100 sekarang vs 20/100 sebelumnya -> naik 10 poin
    assert share_delta_pp(30, 100, 20, 100) == pytest.approx(10.0)
    assert share_delta_pp(30, 100, 0, 0) is None


def test_days_left():
    assert days_left(30, 3) == pytest.approx(10.0)
    assert days_left(0, 3) == 0.0
    assert days_left(30, 0) is None


def test_period_days_inclusive():
    assert period_days(date(2025, 6, 13), date(2025, 7, 12)) == 30


def test_formatting():
    assert format_number(1284) == "1.284"
    assert format_rupiah(1_250_000) == "Rp 1.250.000"
    assert format_pct(32.04) == "32%"
    assert format_pct(4.26) == "4,3%"
    assert format_pct(5.0) == "5%"
    assert format_pct(12.0, signed=True) == "+12%"
    assert format_month("2025-06") == "Juni 2025"
    assert format_period(date(2025, 6, 13), date(2025, 7, 12)) == "13 Jun – 12 Jul 2025"


def test_join_names():
    assert join_names(["A"]) == "A"
    assert join_names(["A", "B"]) == "A dan B"
    assert join_names(["A", "B", "C"]) == "A, B, dan C"
    assert join_names([]) == ""
