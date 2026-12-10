"""Aturan komposisi pembeli (pembeli umum vs mitra/sekolah) untuk grafik donut di Dasbor."""

from __future__ import annotations

from ..metrics import format_number, format_pct, share_delta_pp, share_pct
from ..templates import render
from .base import Insight, InsightContext, rule

SECTION = "komposisi-pembeli"


@rule("customer_mix", SECTION, "Porsi barang terjual ke pembeli umum dan ke mitra/sekolah.")
def customer_mix(ctx: InsightContext) -> list[Insight]:
    rows = {r.customer_type.strip().upper(): r for r in ctx.request.customer_mix}
    umum, mitra = rows.get("UMUM"), rows.get("MITRA")
    total = sum(r.total_units for r in rows.values())
    if total <= 0:
        return []

    if mitra is None or mitra.total_units <= 0:
        title, message = render("customer_mix.umum_only")
        return [Insight("customer_mix", SECTION, "info", title, message, magnitude=0.5,
                        data={"umum_share_pct": 100.0, "mitra_share_pct": 0.0})]

    umum_units = umum.total_units if umum else 0
    umum_nota = umum.total_transactions if umum else 0
    mitra_share = share_pct(mitra.total_units, total)
    per_order = mitra.total_units / mitra.total_transactions if mitra.total_transactions else 0

    title, message = render(
        "customer_mix",
        umum_share=format_pct(share_pct(umum_units, total)),
        umum_nota=format_number(umum_nota),
        mitra_share=format_pct(mitra_share),
        mitra_nota=format_number(mitra.total_transactions),
        per_order=format_number(per_order),
    )

    prev_total = sum(r.previous_units for r in rows.values())
    delta = share_delta_pp(mitra.total_units, total, mitra.previous_units, prev_total)
    if delta is not None and abs(delta) >= ctx.thresholds["share_shift_pp"]:
        message += render(
            "customer_mix.shift", direction="naik" if delta > 0 else "turun", pp=format_number(abs(delta))
        )[1]

    data = {
        "umum_share_pct": round(100 - mitra_share, 1),
        "mitra_share_pct": round(mitra_share, 1),
        "mitra_units_per_order": round(per_order, 1),
        "mitra_share_delta_pp": None if delta is None else round(delta, 1),
    }
    return [Insight("customer_mix", SECTION, "info", title, message, magnitude=0.5, data=data)]
