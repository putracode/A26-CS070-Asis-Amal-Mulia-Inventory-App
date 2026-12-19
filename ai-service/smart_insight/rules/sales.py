"""Aturan penjualan: tren omzet, bulan tersibuk, produk terlaris, produk naik daun."""

from __future__ import annotations

import calendar
from datetime import date

from ..metrics import (
    change_pct,
    format_month,
    format_number,
    format_pct,
    format_rupiah_short,
    format_times,
    join_names,
    share_pct,
)
from ..templates import render
from .base import Insight, InsightContext, rule


@rule("sales_trend", "tren-bulanan", "Omzet naik/turun dibanding periode pembanding melewati threshold.")
def sales_trend(ctx: InsightContext) -> list[Insight]:
    req = ctx.request
    if not ctx.has_previous or req.current.transactions == 0:
        return []
    change = change_pct(req.current.revenue, req.previous.revenue)
    if change is None:
        return []

    data = {
        "current_revenue": req.current.revenue,
        "previous_revenue": req.previous.revenue,
        "change_pct": round(change, 1),
        "qty_change_pct": _round(change_pct(req.current.qty, req.previous.qty)),
    }
    values = {
        "pct": format_pct(abs(change)),
        "change": format_pct(change, signed=True),
        "current": format_rupiah_short(req.current.revenue),
        "previous": format_rupiah_short(req.previous.revenue),
    }
    limit = ctx.thresholds["trend_change_pct"]
    if change >= limit:
        key, severity = "sales_trend.up", "success"
    elif change <= -limit:
        key, severity = "sales_trend.down", "warning"
    else:
        key, severity = "sales_trend.flat", "info"

    title, message = render(key, **values)
    magnitude = min(1.0, 0.3 + abs(change) / 100)
    return [Insight("sales_trend", "tren-bulanan", severity, title, message, magnitude=magnitude, data=data)]


def _is_partial_month(month_key: str, as_of: date) -> bool:
    """Bulan as_of yang belum selesai (mis. data Desember baru sampai tanggal 8)."""
    if month_key != f"{as_of.year:04d}-{as_of.month:02d}":
        return False
    return as_of.day < calendar.monthrange(as_of.year, as_of.month)[1]


@rule("peak_month", "tren-bulanan", "Menjelaskan grafik penjualan bulanan: bulan puncak, puncak kedua, dan bulan paling sepi.")
def peak_month(ctx: InsightContext) -> list[Insight]:
    trend = list(ctx.request.monthly_trend)
    # Grafik di Dasbor default memakai unit; bila unit tidak dikirim, pakai omzet.
    use_units = trend and all(p.total_units is not None for p in trend)
    value = (lambda p: p.total_units) if use_units else (lambda p: p.total_revenue)
    fmt = (lambda v: f"{format_number(v)} unit") if use_units else format_rupiah_short

    partial = [p for p in trend if _is_partial_month(p.month, ctx.request.as_of)]
    full = [p for p in trend if p not in partial and value(p) > 0]
    if len(full) < 2:
        return []

    avg = sum(value(p) for p in full) / len(full)
    ranked = sorted(full, key=value, reverse=True)
    peak, low = ranked[0], ranked[-1]
    ratio = value(peak) / avg if avg else 0

    # Puncak kedua: jauh di atas rata-rata dan bukan bulan di sebelah puncak utama.
    peak_idx = trend.index(peak)
    second = next(
        (p for p in ranked[1:] if value(p) >= 1.5 * avg and abs(trend.index(p) - peak_idx) > 1),
        None,
    )

    values = {
        "month": format_month(peak.month),
        "amount": fmt(value(peak)),
        "times": format_times(ratio) if ratio >= 1.5 else "di atas",
        "low_month": format_month(low.month),
        "low_amount": fmt(value(low)),
    }
    message = render("peak_month", **values)[1]
    if second is not None:
        message += render("peak_month.second", month=format_month(second.month), amount=fmt(value(second)))[1]
    message += render("peak_month.low", **values)[1]
    if partial:
        message += render("peak_month.partial", month=format_month(partial[0].month))[1]
    title = render("peak_month", **values)[0]

    data = {
        "month": peak.month,
        "metric": "units" if use_units else "revenue",
        "peak_value": value(peak),
        "average": round(avg, 1),
        "second_peak": second.month if second else None,
        "low_month": low.month,
        "partial_month": partial[0].month if partial else None,
        "revenue": peak.total_revenue,
        "transactions": peak.total_transactions,
    }
    # Caption grafik: diberi bobot tinggi agar menjadi headline section tren-bulanan.
    return [Insight("peak_month", "tren-bulanan", "info", title, message, magnitude=1.0, data=data)]


@rule("top_product", "produk-terlaris", "Produk dengan penjualan (qty) tertinggi beserta porsinya.")
def top_product(ctx: InsightContext) -> list[Insight]:
    products = sorted(
        (p for p in ctx.request.top_products if p.total_sold > 0),
        key=lambda p: p.total_sold,
        reverse=True,
    )
    if not products:
        return []
    top_n = int(ctx.thresholds["top_n"])
    leader = products[0]
    total = ctx.request.current.qty or sum(p.total_sold for p in products)
    share = share_pct(leader.total_sold, total)

    runners = products[1:top_n]
    others = ""
    if runners:
        names = [f"{p.item_name} ({format_number(p.total_sold)} {p.unit})" for p in runners]
        others = render("top_product.others", names=join_names(names))[1]

    title, message = render(
        "top_product",
        name=leader.item_name,
        qty=format_number(leader.total_sold),
        unit=leader.unit,
        share=format_pct(share),
        others=others,
    )
    data = {
        "top": [
            {"item_name": p.item_name, "school_level": p.school_level, "total_sold": p.total_sold}
            for p in products[:top_n]
        ],
        "share_pct": round(share, 1),
    }
    return [Insight("top_product", "produk-terlaris", "info", title, message, magnitude=0.5, data=data)]


@rule("rising_product", "produk-terlaris", "Produk yang penjualannya naik tajam dibanding periode pembanding.")
def rising_product(ctx: InsightContext) -> list[Insight]:
    if not ctx.has_previous:
        return []
    min_growth = ctx.thresholds["rising_min_growth_pct"]
    min_delta = ctx.thresholds["rising_min_delta_qty"]

    candidates: list[tuple[float, Insight]] = []
    for p in ctx.request.top_products:
        delta = p.total_sold - p.previous_sold
        if delta < min_delta:
            continue
        growth = change_pct(p.total_sold, p.previous_sold)
        if growth is None:
            # Belum ada penjualan sebelumnya: hanya laporkan jika lonjakannya cukup besar.
            if p.total_sold < 2 * min_delta:
                continue
            title, message = render("rising_product.new", name=p.item_name, qty=format_number(p.total_sold), unit=p.unit)
            magnitude = 0.6
        elif growth >= min_growth:
            # Kenaikan besar lebih mudah dibaca sebagai "kali lipat" daripada "naik 2750%".
            ratio = p.total_sold / p.previous_sold
            title, message = render(
                "rising_product.multiple" if ratio >= 3 else "rising_product",
                name=p.item_name,
                qty=format_number(p.total_sold),
                unit=p.unit,
                pct=format_pct(growth),
                times=format_times(ratio),
                previous=format_number(p.previous_sold),
            )
            magnitude = min(1.0, 0.3 + growth / 200)
        else:
            continue
        data = {"item_name": p.item_name, "total_sold": p.total_sold, "previous_sold": p.previous_sold,
                "growth_pct": _round(growth)}
        insight = Insight("rising_product", "produk-terlaris", "success", title, message,
                          key=p.item_name, magnitude=magnitude, data=data)
        candidates.append((delta, insight))

    candidates.sort(key=lambda c: c[0], reverse=True)
    return [insight for _, insight in candidates[:2]]


def _round(value: float | None) -> float | None:
    return None if value is None else round(value, 1)
