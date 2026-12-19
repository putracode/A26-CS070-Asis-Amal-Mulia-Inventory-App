"""Kontrak aturan Smart Insight dan registry-nya."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable

from ..config import THRESHOLDS
from ..metrics import period_days
from ..schemas import InsightRequest, StockItem


@dataclass
class Insight:
    """Hasil satu aturan sebelum diberi skor dan dikelompokkan."""

    rule: str
    section: str
    severity: str
    title: str
    message: str
    key: str = "all"
    magnitude: float = 0.5  # 0..1, seberapa besar dampaknya
    data: dict[str, Any] = field(default_factory=dict)
    action: dict[str, Any] | None = None

    @property
    def id(self) -> str:
        return f"{self.rule}:{self.key}"


@dataclass
class InsightContext:
    """Semua yang dibutuhkan aturan: request, panjang periode, dan threshold."""

    request: InsightRequest
    thresholds: dict[str, float] = field(default_factory=lambda: dict(THRESHOLDS))
    warnings: list[str] = field(default_factory=list)

    @property
    def period_days(self) -> int:
        p = self.request.period
        return period_days(p.start, p.end)

    @property
    def has_previous(self) -> bool:
        prev = self.request.previous
        return prev is not None and (prev.revenue > 0 or prev.transactions > 0)

    def daily_demand(self, item: StockItem) -> tuple[float, str | None]:
        """Laju permintaan harian produk dan sumbernya ('forecast' / 'periode').

        `monthly_demand` (perkiraan 1 bulan dari forecasting) dipakai bila backend mengirimnya;
        selain itu laju penjualan nyata selama periode.
        """
        if item.monthly_demand is not None and item.monthly_demand > 0:
            return item.monthly_demand / 30.0, "forecast"
        if item.sold_in_period > 0:
            return item.sold_in_period / self.period_days, "periode"
        return 0.0, None


RuleFn = Callable[[InsightContext], list[Insight]]


@dataclass(frozen=True)
class RuleSpec:
    name: str
    section: str
    description: str
    fn: RuleFn


REGISTRY: list[RuleSpec] = []


def rule(name: str, section: str, description: str) -> Callable[[RuleFn], RuleFn]:
    """Dekorator untuk mendaftarkan fungsi aturan ke REGISTRY."""

    def decorator(fn: RuleFn) -> RuleFn:
        REGISTRY.append(RuleSpec(name=name, section=section, description=description, fn=fn))
        return fn

    return decorator
