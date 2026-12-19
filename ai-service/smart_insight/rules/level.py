"""Aturan porsi penjualan per jenjang sekolah."""

from __future__ import annotations

from ..metrics import format_number, format_pct, share_delta_pp, share_pct
from ..templates import render
from .base import Insight, InsightContext, rule


@rule("level_share", "per-jenjang", "Jenjang dengan porsi penjualan terbesar.")
def level_share(ctx: InsightContext) -> list[Insight]:
    levels = [lv for lv in ctx.request.level_share if lv.qty > 0]
    total = sum(lv.qty for lv in levels)
    if total <= 0:
        return []
    top = max(levels, key=lambda lv: lv.qty)
    share = share_pct(top.qty, total)
    title, message = render(
        "level_share", level=top.school_level, share=format_pct(share), qty=format_number(top.qty)
    )
    data = {"school_level": top.school_level, "qty": top.qty, "share_pct": round(share, 1)}
    return [Insight("level_share", "per-jenjang", "info", title, message, magnitude=0.3, data=data)]


@rule("level_shift", "per-jenjang", "Porsi suatu jenjang bergeser melewati threshold (poin persen).")
def level_shift(ctx: InsightContext) -> list[Insight]:
    levels = ctx.request.level_share
    cur_total = sum(lv.qty for lv in levels)
    prev_total = sum(lv.previous_qty for lv in levels)
    limit = ctx.thresholds["share_shift_pp"]

    results: list[Insight] = []
    for lv in levels:
        delta = share_delta_pp(lv.qty, cur_total, lv.previous_qty, prev_total)
        if delta is None or abs(delta) < limit:
            continue
        share = share_pct(lv.qty, cur_total)
        title, message = render(
            "level_shift",
            level=lv.school_level,
            direction="naik" if delta > 0 else "turun",
            pp=format_number(abs(delta)),
            share=format_pct(share),
        )
        data = {"school_level": lv.school_level, "share_pct": round(share, 1), "delta_pp": round(delta, 1)}
        results.append(
            Insight("level_shift", "per-jenjang", "info", title, message,
                    key=lv.school_level, magnitude=min(1.0, abs(delta) / 30), data=data)
        )
    return results
