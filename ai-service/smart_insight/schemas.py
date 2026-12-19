"""Skema request/response endpoint Smart Insight (lihat docs/api-contract.md)."""

from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from .config import DEFAULT_MAX_INSIGHTS, SECTIONS, STATUS_AMAN, STATUS_KRITIS, STATUS_MENIPIS

Severity = Literal["danger", "warning", "success", "info"]
NarrativeMode = Literal["template", "llm"]


# ---------------------------------------------------------------- request ---


class Period(BaseModel):
    start: date
    end: date

    @model_validator(mode="after")
    def _check_order(self) -> "Period":
        if self.start > self.end:
            raise ValueError("start tidak boleh setelah end")
        return self


class Totals(BaseModel):
    revenue: float = Field(default=0, ge=0)
    transactions: int = Field(default=0, ge=0)
    qty: float = Field(default=0, ge=0)


class Filters(BaseModel):
    school_level: str | None = None
    category: str | None = None


class MonthlyPoint(BaseModel):
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    total_transactions: int = Field(default=0, ge=0)
    total_units: float | None = Field(default=None, ge=0)
    total_revenue: float = Field(default=0, ge=0)


class ProductSales(BaseModel):
    sku_code: str | None = None
    item_name: str
    category: str | None = None
    school_level: str | None = None
    # Product unit: "pcs" (potong) or "bks" (bungkus). Totals across products say "unit" instead.
    unit: str = "pcs"
    total_sold: float = Field(default=0, ge=0)
    previous_sold: float = Field(default=0, ge=0)


class LevelShare(BaseModel):
    school_level: str
    qty: float = Field(default=0, ge=0)
    previous_qty: float = Field(default=0, ge=0)


class CustomerMix(BaseModel):
    """Komposisi pembeli: UMUM (pembeli umum) atau MITRA (mitra grosir / sekolah)."""

    customer_type: str
    total_units: float = Field(default=0, ge=0)
    total_transactions: int = Field(default=0, ge=0)
    previous_units: float = Field(default=0, ge=0)


class PaymentMix(BaseModel):
    payment_method: str
    total_transactions: int = Field(default=0, ge=0)
    previous_transactions: int = Field(default=0, ge=0)


class StockItem(BaseModel):
    product_id: str | None = None
    sku_code: str | None = None
    full_name: str
    category: str | None = None
    school_level: str | None = None
    size: str | None = None
    unit: str = "pcs"
    current_stock: float = Field(default=0, ge=0)
    # Stok minimum & stok sasaran hasil forecasting (kolom products.min_stock / order_up_to).
    min_stock: float = Field(default=0, ge=0)
    order_up_to: float | None = Field(default=None, ge=0)
    # Perkiraan permintaan 1 bulan dari forecasting (sku_recommendations.lead_time_demand), opsional.
    monthly_demand: float | None = Field(default=None, ge=0)
    sold_in_period: float = Field(default=0, ge=0)
    last_sold_date: date | None = None

    @property
    def key(self) -> str:
        return self.sku_code or self.product_id or self.full_name

    @property
    def status(self) -> str:
        """Sama dengan backend computeStatus() dan forecasting pipeline.stock_status()."""
        if self.current_stock <= math.floor(self.min_stock / 2):
            return STATUS_KRITIS
        if self.current_stock <= self.min_stock:
            return STATUS_MENIPIS
        return STATUS_AMAN

    @property
    def restock_qty(self) -> int:
        """Sama dengan backend computeRestockQty(): pesan sampai order_up_to bila stok <= min_stock."""
        if self.current_stock > self.min_stock:
            return 0
        target = self.order_up_to if self.order_up_to is not None else 2 * self.min_stock
        return max(int(math.ceil(target - self.current_stock)), 0)


class ForecastWeek(BaseModel):
    week_start: date
    week_end: date | None = None
    season_phase: str | None = None
    predicted_units: float = Field(default=0, ge=0)
    predicted_transactions: float = Field(default=0, ge=0)
    predicted_revenue: float = Field(default=0, ge=0)


class ForecastSnapshot(BaseModel):
    """Ramalan terakhir yang disimpan backend (tabel forecasts, hasil POST /forecast)."""

    start_date: date | None = None
    data_until: date | None = None
    weeks: list[ForecastWeek] = Field(default_factory=list)


class InsightOptions(BaseModel):
    max_insights: int = Field(default=DEFAULT_MAX_INSIGHTS, ge=1, le=20)
    narrative_mode: NarrativeMode = "template"
    sections: list[str] | None = None

    @field_validator("sections")
    @classmethod
    def _known_sections(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        unknown = [s for s in value if s not in SECTIONS]
        if unknown:
            raise ValueError(f"section tidak dikenal: {', '.join(unknown)}")
        return value


class InsightRequest(BaseModel):
    as_of: date | None = None
    period: Period
    compare_period: Period | None = None
    filters: Filters = Field(default_factory=Filters)
    current: Totals = Field(default_factory=Totals)
    previous: Totals | None = None
    monthly_trend: list[MonthlyPoint] = Field(default_factory=list)
    top_products: list[ProductSales] = Field(default_factory=list)
    level_share: list[LevelShare] = Field(default_factory=list)
    payment_methods: list[PaymentMix] = Field(default_factory=list)
    customer_mix: list[CustomerMix] = Field(default_factory=list)
    stock: list[StockItem] = Field(default_factory=list)
    forecast: ForecastSnapshot | None = None
    options: InsightOptions = Field(default_factory=InsightOptions)

    @model_validator(mode="after")
    def _fill_defaults(self) -> "InsightRequest":
        if self.compare_period is None:
            length = self.period.end - self.period.start
            prev_end = self.period.start - timedelta(days=1)
            self.compare_period = Period(start=prev_end - length, end=prev_end)
        if self.as_of is None:
            self.as_of = self.period.end
        return self


# --------------------------------------------------------------- response ---


class InsightAction(BaseModel):
    type: str
    label: str
    qty: int | None = None


class InsightOut(BaseModel):
    id: str
    rule: str
    section: str
    severity: Severity
    score: float
    title: str
    message: str
    data: dict[str, Any] = Field(default_factory=dict)
    action: InsightAction | None = None


class SectionOut(BaseModel):
    headline: str | None = None
    insights: list[InsightOut] = Field(default_factory=list)


class SummaryOut(BaseModel):
    text: str
    mode: NarrativeMode
    fallback_used: bool = False


class MetaOut(BaseModel):
    rules_evaluated: int
    rules_triggered: int
    forecast_used: bool = False
    warnings: list[str] = Field(default_factory=list)


class InsightResponse(BaseModel):
    as_of: date
    period: Period
    compare_period: Period
    generated_at: datetime
    summary: SummaryOut
    sections: dict[str, SectionOut]
    metrics: dict[str, float | None]
    meta: MetaOut


class RuleInfo(BaseModel):
    name: str
    section: str
    description: str


class RulesResponse(BaseModel):
    sections: list[str]
    rules: list[RuleInfo]
    thresholds: dict[str, float]
