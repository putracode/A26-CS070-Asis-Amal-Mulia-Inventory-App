import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from smart_insight.app import router

from conftest import base_payload


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


def test_summary_ok(client):
    res = client.post("/insight/summary", json=base_payload())
    assert res.status_code == 200
    body = res.json()
    assert body["compare_period"] == {"start": "2025-05-14", "end": "2025-06-12"}
    assert body["as_of"] == "2025-07-12"
    assert body["metrics"]["revenue_change_pct"] == 30.0
    assert "overall" in body["sections"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"period": {"start": "2025-07-12", "end": "2025-06-13"}},                # start > end
        {"current": {"revenue": -5, "transactions": 1, "qty": 1}},               # angka negatif
        {"monthly_trend": [{"month": "2025-13", "total_revenue": 1}]},           # bulan tidak valid
        {"options": {"sections": ["tidak-ada"]}},                                # section tidak dikenal
        {"options": {"narrative_mode": "puisi"}},                                # mode tidak dikenal
    ],
)
def test_summary_rejects_invalid_payload(client, overrides):
    res = client.post("/insight/summary", json=base_payload(**overrides))
    assert res.status_code == 422


def test_rules_endpoint(client):
    res = client.get("/insight/rules")
    assert res.status_code == 200
    body = res.json()
    assert "stok-menipis" in body["sections"]
    assert body["thresholds"]["dead_stock_days"] == 60
    assert "forecast_outlook" in {r["name"] for r in body["rules"]}
