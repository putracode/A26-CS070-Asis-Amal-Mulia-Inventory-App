from __future__ import annotations

from fastapi import APIRouter

from .schemas import InsightRequest, InsightResponse, RulesResponse
from .service import build_insights, list_rules

router = APIRouter(prefix="/insight", tags=["smart-insight"])


@router.post("/summary", response_model=InsightResponse)
def summary(request: InsightRequest) -> InsightResponse:
    """Ringkasan + kartu insight per section dari agregat penjualan & stok yang dikirim backend."""
    return build_insights(request)


@router.get("/rules", response_model=RulesResponse)
def rules() -> RulesResponse:
    """Daftar aturan, section, dan threshold yang sedang aktif."""
    return list_rules()
