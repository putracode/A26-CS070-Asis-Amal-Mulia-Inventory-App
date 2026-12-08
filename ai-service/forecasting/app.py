from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

try:
    from .service import ForecastInputError, generate_forecast
except ImportError:
    from service import ForecastInputError, generate_forecast


router = APIRouter()


class WeeklyHistoryRow(BaseModel):
    week_start: str
    units_umum: float = 0
    transactions: float = 0
    revenue: float = 0


class SkuWeeklySale(BaseModel):
    sku_code: str
    week_start: str
    qty: float


class ForecastRequest(BaseModel):
    weeks_ahead: int = Field(default=4, ge=1, le=12)
    start_date: str | None = None
    products: list[dict[str, Any]]
    weekly_history: list[WeeklyHistoryRow]
    sku_weekly_sales: list[SkuWeeklySale] = []


@router.post("/forecast")
def forecast(request: ForecastRequest):
    try:
        return generate_forecast(
            products=request.products,
            weekly_history=[r.model_dump() for r in request.weekly_history],
            sku_weekly_sales=[r.model_dump() for r in request.sku_weekly_sales],
            weeks_ahead=request.weeks_ahead,
            start_date=request.start_date,
        )
    except ForecastInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
