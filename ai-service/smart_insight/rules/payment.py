"""Aturan metode pembayaran (pengganti chart kanal, karena data kanal tidak tersedia)."""

from __future__ import annotations

from ..config import CASH_METHODS
from ..metrics import format_number, format_pct, share_delta_pp, share_pct
from ..templates import render
from .base import Insight, InsightContext, rule


# Nama metode di dalam kalimat: "bayar tunai", "bayar lewat QRIS".
_METHOD_PHRASE = {"tunai": "tunai", "transfer": "lewat transfer", "debit": "pakai kartu debit", "qris": "lewat QRIS"}


def _method_phrase(method: str) -> str:
    return _METHOD_PHRASE.get(method.strip().lower(), f"dengan {method}")


def _split(methods, attr: str) -> tuple[float, float]:
    total = sum(getattr(m, attr) for m in methods)
    noncash = sum(getattr(m, attr) for m in methods if m.payment_method.strip().lower() not in CASH_METHODS)
    return noncash, total


@rule("payment_mix", "metode-pembayaran", "Metode pembayaran paling sering dipakai dan porsi non-tunai.")
def payment_mix(ctx: InsightContext) -> list[Insight]:
    methods = [m for m in ctx.request.payment_methods if m.total_transactions > 0]
    noncash, total = _split(methods, "total_transactions")
    if total <= 0:
        return []
    top = max(methods, key=lambda m: m.total_transactions)
    title, message = render(
        "payment_mix",
        top=_method_phrase(top.payment_method),
        share=format_pct(share_pct(top.total_transactions, total)),
        noncash=format_pct(share_pct(noncash, total)),
    )
    data = {
        "top_method": top.payment_method,
        "top_share_pct": round(share_pct(top.total_transactions, total), 1),
        "noncash_share_pct": round(share_pct(noncash, total), 1),
    }
    return [Insight("payment_mix", "metode-pembayaran", "info", title, message, magnitude=0.2, data=data)]


@rule("payment_shift", "metode-pembayaran", "Porsi pembayaran non-tunai bergeser melewati threshold.")
def payment_shift(ctx: InsightContext) -> list[Insight]:
    methods = ctx.request.payment_methods
    cur_noncash, cur_total = _split(methods, "total_transactions")
    prev_noncash, prev_total = _split(methods, "previous_transactions")
    delta = share_delta_pp(cur_noncash, cur_total, prev_noncash, prev_total)
    if delta is None or abs(delta) < ctx.thresholds["payment_shift_pp"]:
        return []
    share = share_pct(cur_noncash, cur_total)
    title, message = render(
        "payment_shift",
        direction="naik" if delta > 0 else "turun",
        pp=format_number(abs(delta)),
        share=format_pct(share),
    )
    data = {"noncash_share_pct": round(share, 1), "delta_pp": round(delta, 1)}
    return [Insight("payment_shift", "metode-pembayaran", "info", title, message,
                    magnitude=min(1.0, abs(delta) / 30), data=data)]
