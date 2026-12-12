"""Aturan musim tahun ajaran baru dan ringkasan ramalan dari modul forecasting.

Tidak mengimpor modul forecasting: hari pertama sekolah dihitung dengan rumus yang menghasilkan
tanggal yang sama dengan `forecasting/pipeline.py::SCHOOL_START` (Senin pertama mulai 11 Juli),
dan batas fasenya sama dengan `forecasting/service.py::_season_phase`.
"""

from __future__ import annotations

import math
from datetime import date, timedelta

from ..config import SECTION_OVERALL
from ..metrics import format_date, format_number, format_period, format_rupiah_short
from ..templates import render
from .base import Insight, InsightContext, rule

PEAK_WEEKS = (-2, 1)   # puncak: 2 minggu sebelum s/d 1 minggu setelah hari pertama sekolah


def school_start(year: int) -> date:
    """Hari pertama tahun ajaran: Senin pertama pada atau setelah 11 Juli.

    Cocok dengan kalender forecasting 2023-2028 (17/7/2023, 15/7/2024, 14/7/2025,
    13/7/2026, 12/7/2027, 17/7/2028).
    """
    d = date(year, 7, 11)
    return d + timedelta(days=(7 - d.weekday()) % 7)


def weeks_to_school(as_of: date) -> tuple[float, date]:
    """Jarak (minggu) ke hari pertama sekolah terdekat; negatif = sebelum sekolah mulai."""
    candidates = [school_start(as_of.year - 1), school_start(as_of.year), school_start(as_of.year + 1)]
    start = min(candidates, key=lambda s: abs((as_of - s).days))
    return (as_of - start).days / 7.0, start


@rule("season_approaching", SECTION_OVERALL, "Musim tahun ajaran baru sedang puncak atau sudah dekat.")
def season_approaching(ctx: InsightContext) -> list[Insight]:
    wts, start = weeks_to_school(ctx.request.as_of)
    data = {"school_start": start.isoformat(), "weeks_to_school": round(wts, 1)}

    if PEAK_WEEKS[0] <= wts <= PEAK_WEEKS[1]:
        title, message = render("season.active", date=format_date(start))
        return [Insight("season_approaching", SECTION_OVERALL, "warning", title, message,
                        key="active", magnitude=0.7, data=data)]

    if -ctx.thresholds["season_pre_weeks"] <= wts < PEAK_WEEKS[0]:
        weeks = math.ceil(-wts)
        severity = "warning" if weeks <= ctx.thresholds["season_warn_weeks"] else "info"
        title, message = render("season.upcoming", date=format_date(start), weeks=weeks)
        return [Insight("season_approaching", SECTION_OVERALL, severity, title, message,
                        key="upcoming", magnitude=0.6, data=data)]
    return []


@rule("forecast_outlook", "tren-bulanan", "Ringkasan ramalan beberapa minggu ke depan dari modul forecasting.")
def forecast_outlook(ctx: InsightContext) -> list[Insight]:
    forecast = ctx.request.forecast
    weeks = sorted(forecast.weeks, key=lambda w: w.week_start) if forecast else []
    if not weeks:
        return []

    first, last = weeks[0], weeks[-1]
    end = last.week_end or (last.week_start + timedelta(days=6))
    units = sum(w.predicted_units for w in weeks)
    revenue = sum(w.predicted_revenue for w in weeks)
    transactions = sum(w.predicted_transactions for w in weeks)

    phases = [w.season_phase for w in weeks if w.season_phase and w.season_phase != "Reguler"]
    phase = ""
    if phases:
        phase = render("forecast_outlook.phase", phase=phases[0][0].lower() + phases[0][1:])[1]

    title, message = render(
        "forecast_outlook",
        weeks=len(weeks),
        weeks_text="minggu depan" if len(weeks) == 1 else f"{len(weeks)} minggu ke depan",
        period=format_period(first.week_start, end),
        units=format_number(units),
        revenue=format_rupiah_short(revenue),
        transactions=format_number(transactions),
        phase=phase,
    )
    data = {
        "start": first.week_start.isoformat(),
        "end": end.isoformat(),
        "predicted_units": units,
        "predicted_transactions": transactions,
        "predicted_revenue": revenue,
        "season_phase": phases[0] if phases else None,
        "data_until": forecast.data_until.isoformat() if forecast.data_until else None,
    }
    return [Insight("forecast_outlook", "tren-bulanan", "info", title, message, magnitude=0.45, data=data)]
