from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

AI_SERVICE_DIR = Path(__file__).resolve().parents[2]
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from smart_insight.rules import InsightContext  # noqa: E402
from smart_insight.schemas import InsightRequest  # noqa: E402


def base_payload(**overrides: Any) -> dict[str, Any]:
    """Payload minimal yang valid; periode 30 hari berakhir 12 Juli 2025."""
    payload: dict[str, Any] = {
        "period": {"start": "2025-06-13", "end": "2025-07-12"},
        "current": {"revenue": 13_000_000, "transactions": 200, "qty": 500},
        "previous": {"revenue": 10_000_000, "transactions": 180, "qty": 400},
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def make_request():
    def _make(**overrides: Any) -> InsightRequest:
        return InsightRequest.model_validate(base_payload(**overrides))

    return _make


@pytest.fixture
def make_ctx(make_request):
    def _make(**overrides: Any) -> InsightContext:
        return InsightContext(request=make_request(**overrides))

    return _make
