"""Aturan stok: kritis, menipis, tidak bergerak, dan berlebih.

Status KRITIS/MENIPIS memakai stok minimum hasil forecasting (`min_stock`) dengan rumus yang
sama dengan backend, sehingga insight tidak bertentangan dengan daftar "Stok menipis".
"""

from __future__ import annotations

from ..config import STATUS_KRITIS, STATUS_MENIPIS
from ..metrics import days_left, format_number, join_names
from ..schemas import StockItem
from ..templates import render
from .base import Insight, InsightContext, rule

_MAX_LISTED = 2
_MAX_DATA_ITEMS = 10


def _label(item: StockItem) -> str:
    return item.full_name


def _fill_ratio(item: StockItem) -> float:
    """Stok dibanding stok minimum (0 = habis). Dipakai untuk mengurutkan yang paling parah."""
    return item.current_stock / item.min_stock if item.min_stock > 0 else 0.0


def _stock_entry(item: StockItem) -> dict:
    return {
        "product_id": item.product_id,
        "sku_code": item.sku_code,
        "full_name": item.full_name,
        "current_stock": item.current_stock,
        "min_stock": item.min_stock,
        "recommended_order_qty": item.restock_qty,
    }


@rule("stock_critical", "stok-menipis", "Produk berstatus KRITIS: stok <= setengah stok minimum.")
def stock_critical(ctx: InsightContext) -> list[Insight]:
    # min_stock 0 = tidak ada permintaan yang diperkirakan; stok 0 di situ bukan masalah.
    critical = [i for i in ctx.request.stock if i.status == STATUS_KRITIS and i.min_stock > 0]
    critical.sort(key=lambda i: (_fill_ratio(i), -i.min_stock))

    results: list[Insight] = []
    for item in critical:
        rate, source = ctx.daily_demand(item)
        remaining = days_left(item.current_stock, rate)
        values = {"name": _label(item), "min_stock": format_number(item.min_stock), "unit": item.unit}
        if item.current_stock <= 0:
            title, message = render("stock_critical.empty", **values)
        else:
            eta = ""
            if remaining is not None:
                eta = render("stock_critical.eta", days=format_number(max(1, remaining)))[1]
            title, message = render("stock_critical", stock=format_number(item.current_stock), eta=eta, **values)

        qty = item.restock_qty
        action = None
        if qty > 0:
            _, label = render("action.restock", qty=format_number(qty), unit=item.unit)
            action = {"type": "restock", "label": label, "qty": qty}

        data = {
            **_stock_entry(item),
            "status": STATUS_KRITIS,
            "days_left": None if remaining is None else round(remaining, 1),
            "demand_source": source,
        }
        results.append(
            Insight(
                "stock_critical", "stok-menipis", "danger", title, message,
                key=item.key,
                magnitude=min(1.0, 0.7 + 0.3 * (1 - _fill_ratio(item))),
                data=data,
                action=action,
            )
        )
    return results


@rule("low_stock", "stok-menipis", "Produk berstatus MENIPIS: stok <= stok minimum (belum kritis).")
def low_stock(ctx: InsightContext) -> list[Insight]:
    low = [i for i in ctx.request.stock if i.status == STATUS_MENIPIS]
    if not low:
        return []
    low.sort(key=lambda i: (_fill_ratio(i), -i.min_stock))
    names = [f"{_label(i)} (sisa {format_number(i.current_stock)}, minimal {format_number(i.min_stock)} {i.unit})"
             for i in low[:_MAX_LISTED]]
    title, message = render("low_stock", count=format_number(len(low)), names=join_names(names))
    data = {
        "count": len(low),
        "units_to_order": sum(i.restock_qty for i in low),
        "items": [_stock_entry(i) for i in low[:_MAX_DATA_ITEMS]],
    }
    return [Insight("low_stock", "stok-menipis", "warning", title, message,
                    magnitude=0.4 + 0.3 * min(1.0, len(low) / 10), data=data)]


@rule("dead_stock", "pergerakan-stok", "Produk yang masih ada stoknya tetapi lama tidak terjual.")
def dead_stock(ctx: InsightContext) -> list[Insight]:
    items = ctx.request.stock
    if items and all(i.last_sold_date is None for i in items):
        ctx.warnings.append("dead_stock dilewati: last_sold_date tidak dikirim.")
        return []
    limit = int(ctx.thresholds["dead_stock_days"])
    as_of = ctx.request.as_of
    idle = [
        (i, (as_of - i.last_sold_date).days)
        for i in items
        if i.current_stock > 0 and i.last_sold_date is not None and (as_of - i.last_sold_date).days >= limit
    ]
    if not idle:
        return []
    idle.sort(key=lambda r: (-r[0].current_stock, -r[1]))
    names = [f"{_label(i)} (stok {format_number(i.current_stock)} {i.unit})" for i, _ in idle[:_MAX_LISTED]]
    title, message = render("dead_stock", count=format_number(len(idle)), days=limit, names=join_names(names))
    data = {
        "count": len(idle),
        "items": [
            {"sku_code": i.sku_code, "full_name": i.full_name, "current_stock": i.current_stock, "idle_days": d}
            for i, d in idle[:_MAX_DATA_ITEMS]
        ],
    }
    return [Insight("dead_stock", "pergerakan-stok", "warning", title, message,
                    magnitude=0.4 + 0.3 * min(1.0, len(idle) / 10), data=data)]


@rule("overstock", "pergerakan-stok", "Produk yang stoknya jauh melebihi kebutuhan 1 bulan.")
def overstock(ctx: InsightContext) -> list[Insight]:
    ratio_limit = ctx.thresholds["overstock_ratio"]
    horizon = ctx.thresholds["demand_horizon_days"]
    over = []
    for item in ctx.request.stock:
        rate, _ = ctx.daily_demand(item)
        need = rate * horizon
        if need > 0 and item.current_stock > ratio_limit * need:
            over.append((item, item.current_stock / need))
    if not over:
        return []
    over.sort(key=lambda r: r[1], reverse=True)
    names = [f"{_label(i)} (stok {format_number(i.current_stock)} {i.unit})" for i, _ in over[:_MAX_LISTED]]
    title, message = render(
        "overstock", count=format_number(len(over)), ratio=format_number(ratio_limit), names=join_names(names)
    )
    data = {
        "count": len(over),
        "items": [
            {"sku_code": i.sku_code, "full_name": i.full_name, "current_stock": i.current_stock,
             "stock_to_demand_ratio": round(r, 1)}
            for i, r in over[:_MAX_DATA_ITEMS]
        ],
    }
    return [Insight("overstock", "pergerakan-stok", "info", title, message, magnitude=0.3, data=data)]
