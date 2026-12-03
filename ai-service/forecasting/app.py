from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

try:
    from .service import generate_weekly_forecasts
except ImportError:
    from service import generate_weekly_forecasts


router = APIRouter()


class ForecastRequest(BaseModel):
    weeks_ahead: int = Field(default=4, ge=1, le=12)
    start_date: str | None = None
    products_snapshot: list[dict[str, Any]] | None = None
    category_shares: dict[str, float] | None = None


@router.post("/forecast")
def forecast(request: ForecastRequest):
    try:
        return generate_weekly_forecasts(
            weeks_ahead=request.weeks_ahead,
            start_date=request.start_date,
            products_snapshot=request.products_snapshot,
            category_shares=request.category_shares,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
