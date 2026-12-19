"""Orkestrator Smart Insight: aturan → skor & dedupe → section → narasi.

Modul ini tidak memanggil forecasting. Hasil forecasting yang sudah disimpan backend
(ramalan mingguan dan `min_stock`/`order_up_to` per produk) dikirim di dalam request.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from .config import SECTION_LIMIT, SECTION_OVERALL, SECTIONS, SEVERITY_WEIGHT, THRESHOLDS
from .metrics import change_pct, format_period
from .narrator import build_summary
from .rules import REGISTRY, Insight, InsightContext
from .schemas import (
    InsightAction,
    InsightOut,
    InsightRequest,
    InsightResponse,
    MetaOut,
    RuleInfo,
    RulesResponse,
    SectionOut,
)
from .templates import render

logger = logging.getLogger(__name__)

WIB = timezone(timedelta(hours=7))


def _forecast_used(req: InsightRequest) -> bool:
    has_weeks = req.forecast is not None and bool(req.forecast.weeks)
    has_demand = any(item.monthly_demand for item in req.stock)
    return has_weeks or has_demand


def _is_empty(req: InsightRequest) -> bool:
    return req.current.transactions == 0 and req.current.revenue == 0


def _to_out(insight: Insight) -> InsightOut:
    score = round(SEVERITY_WEIGHT[insight.severity] * max(0.0, min(1.0, insight.magnitude)), 3)
    return InsightOut(
        id=insight.id,
        rule=insight.rule,
        section=insight.section,
        severity=insight.severity,
        score=score,
        title=insight.title,
        message=insight.message,
        data=insight.data,
        action=InsightAction(**insight.action) if insight.action else None,
    )


def _dedupe(items: list[InsightOut]) -> list[InsightOut]:
    best: dict[str, InsightOut] = {}
    for item in items:
        if item.id not in best or item.score > best[item.id].score:
            best[item.id] = item
    return list(best.values())


def _group(items: list[InsightOut], wanted: tuple[str, ...], max_insights: int) -> dict[str, SectionOut]:
    ordered = sorted(items, key=lambda i: i.score, reverse=True)
    sections: dict[str, SectionOut] = {}

    for name in wanted:
        if name == SECTION_OVERALL:
            continue
        chosen = [i for i in ordered if i.section == name][:SECTION_LIMIT]
        sections[name] = SectionOut(headline=chosen[0].message if chosen else None, insights=chosen)

    # Overall: insight milik overall (musim, data kosong) + tren penjualan + skor tertinggi lainnya,
    # maksimal satu insight per aturan agar panel ringkasan beragam.
    overall = [i for i in ordered if i.section == SECTION_OVERALL or i.rule == "sales_trend"]
    used_rules = {i.rule for i in overall}
    for item in ordered:
        if len(overall) >= max_insights:
            break
        if item.rule not in used_rules:
            overall.append(item)
            used_rules.add(item.rule)
    overall = sorted(overall[:max_insights], key=lambda i: i.score, reverse=True)
    result = {SECTION_OVERALL: SectionOut(headline=overall[0].message if overall else None, insights=overall)}
    result.update(sections)
    return result


def _metrics(req: InsightRequest) -> dict[str, float | None]:
    prev = req.previous

    def pct(cur: float, attr: str) -> float | None:
        value = change_pct(cur, getattr(prev, attr)) if prev else None
        return None if value is None else round(value, 1)

    return {
        "revenue": req.current.revenue,
        "transactions": req.current.transactions,
        "qty": req.current.qty,
        "revenue_change_pct": pct(req.current.revenue, "revenue"),
        "transactions_change_pct": pct(req.current.transactions, "transactions"),
        "qty_change_pct": pct(req.current.qty, "qty"),
    }


def build_insights(req: InsightRequest) -> InsightResponse:
    ctx = InsightContext(request=req, thresholds=dict(THRESHOLDS))
    wanted = tuple(req.options.sections or SECTIONS)
    if SECTION_OVERALL not in wanted:
        wanted = (SECTION_OVERALL, *wanted)

    raw: list[Insight] = []
    evaluated = 0
    for spec in REGISTRY:
        if spec.section not in wanted:
            continue
        evaluated += 1
        try:
            raw.extend(spec.fn(ctx))
        except Exception as exc:  # satu aturan gagal tidak boleh menggagalkan seluruh insight
            logger.exception("Aturan %s gagal", spec.name)
            ctx.warnings.append(f"Aturan {spec.name} gagal dijalankan ({exc.__class__.__name__}).")

    if _is_empty(req):
        title, message = render("empty", period=format_period(req.period.start, req.period.end))
        raw.append(Insight("empty", SECTION_OVERALL, "info", title, message, magnitude=1.0))

    items = _dedupe([_to_out(i) for i in raw])
    sections = _group(items, wanted, req.options.max_insights)
    metrics = _metrics(req)
    summary = build_summary(req, sections, metrics, ctx.warnings)

    return InsightResponse(
        as_of=req.as_of,
        period=req.period,
        compare_period=req.compare_period,
        generated_at=datetime.now(WIB),
        summary=summary,
        sections=sections,
        metrics=metrics,
        meta=MetaOut(
            rules_evaluated=evaluated,
            rules_triggered=len({i.rule for i in items}),
            forecast_used=_forecast_used(req),
            warnings=ctx.warnings,
        ),
    )


def list_rules() -> RulesResponse:
    return RulesResponse(
        sections=list(SECTIONS),
        rules=[RuleInfo(name=s.name, section=s.section, description=s.description) for s in REGISTRY],
        thresholds=dict(THRESHOLDS),
    )
