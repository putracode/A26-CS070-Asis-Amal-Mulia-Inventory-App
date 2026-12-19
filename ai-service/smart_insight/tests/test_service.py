from smart_insight.config import SECTIONS
from smart_insight.service import build_insights, list_rules


def _full_payload():
    return {
        "monthly_trend": [
            {"month": "2025-06", "total_transactions": 120, "total_revenue": 8_000_000},
            {"month": "2025-07", "total_transactions": 80, "total_revenue": 5_000_000},
        ],
        "top_products": [
            {"item_name": "Kemeja SD", "total_sold": 100, "previous_sold": 40},
            {"item_name": "Rok SMP", "total_sold": 60, "previous_sold": 50},
        ],
        "level_share": [
            {"school_level": "SD", "qty": 300, "previous_qty": 150},
            {"school_level": "SMP", "qty": 200, "previous_qty": 250},
        ],
        "payment_methods": [
            {"payment_method": "Tunai", "total_transactions": 150, "previous_transactions": 160},
            {"payment_method": "QRIS", "total_transactions": 50, "previous_transactions": 20},
        ],
        "stock": [
            {"sku_code": "A", "full_name": "Rok SMP L", "current_stock": 3, "min_stock": 10,
             "order_up_to": 25, "sold_in_period": 30, "last_sold_date": "2025-07-10"},
            {"sku_code": "B", "full_name": "Topi SMA", "current_stock": 40, "min_stock": 5,
             "last_sold_date": "2025-03-01"},
        ],
    }


def test_all_sections_present_with_headlines(make_request):
    res = build_insights(make_request(**_full_payload()))
    assert list(res.sections) == list(SECTIONS)
    for name, section in res.sections.items():
        if section.insights:
            assert section.headline == section.insights[0].message, name
        scores = [i.score for i in section.insights]
        assert scores == sorted(scores, reverse=True), name


def test_overall_has_trend_and_most_severe(make_request):
    res = build_insights(make_request(**_full_payload()))
    overall = res.sections["overall"].insights
    rules = [i.rule for i in overall]
    assert "sales_trend" in rules
    assert overall[0].rule == "stock_critical"          # danger di urutan pertama
    assert len(rules) == len(set(rules))                 # satu insight per aturan
    assert len(overall) <= 6


def test_max_insights_and_section_filter(make_request):
    res = build_insights(make_request(**_full_payload(),
                                      options={"max_insights": 2,
                                               "sections": ["stok-menipis"]}))
    assert list(res.sections) == ["overall", "stok-menipis"]
    assert len(res.sections["overall"].insights) <= 2
    # hanya aturan milik section yang diminta (dan overall) yang dijalankan
    assert {i.section for i in res.sections["overall"].insights} <= {"overall", "stok-menipis"}


def test_empty_period(make_request):
    res = build_insights(make_request(current={"revenue": 0, "transactions": 0, "qty": 0}))
    overall = res.sections["overall"]
    assert any(i.rule == "empty" for i in overall.insights)
    assert res.summary.text.startswith("Belum ada penjualan")
    assert res.sections["tren-bulanan"].headline is None


def test_template_summary_content(make_request):
    res = build_insights(make_request(**_full_payload()))
    text = res.summary.text
    assert res.summary.mode == "template"
    assert text.startswith("Dalam sebulan terakhir, omzet toko naik 30% menjadi Rp 13 juta dari 200 nota.")
    assert "Barang yang paling laris adalah Kemeja SD, terjual 100 pcs." in text
    assert "Yang perlu segera diperhatikan: Stok Rok SMP L tinggal 3 pcs" in text


def test_llm_mode_without_key_falls_back(make_request, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    res = build_insights(make_request(options={"narrative_mode": "llm"}))
    assert res.summary.mode == "template"
    assert res.summary.fallback_used is True
    assert any("Gemini" in w for w in res.meta.warnings)


def test_forecast_from_backend_snapshot(make_request):
    forecast = {"data_until": "2025-07-13", "weeks": [
        {"week_start": "2025-07-14", "week_end": "2025-07-20", "season_phase": "Puncak tahun ajaran baru",
         "predicted_units": 300, "predicted_transactions": 150, "predicted_revenue": 21_000_000},
    ]}
    res = build_insights(make_request(**_full_payload(), forecast=forecast))
    assert res.meta.forecast_used is True
    rules = [i.rule for i in res.sections["tren-bulanan"].insights]
    assert "forecast_outlook" in rules
    assert "Untuk minggu depan, penjualan ke pembeli umum diperkirakan sekitar 300 unit dengan omzet kurang lebih Rp 21 juta." in res.summary.text


def test_forecast_not_used_without_snapshot(make_request):
    res = build_insights(make_request(**_full_payload()))
    assert res.meta.forecast_used is False
    assert all(i.rule != "forecast_outlook" for s in res.sections.values() for i in s.insights)


def test_failing_rule_does_not_break_response(make_request, monkeypatch):
    from smart_insight.rules import base

    def boom(ctx):
        raise ValueError("rusak")

    broken = base.RuleSpec(name="broken", section="tren-bulanan", description="", fn=boom)
    monkeypatch.setattr(base, "REGISTRY", [*base.REGISTRY, broken])
    monkeypatch.setattr("smart_insight.service.REGISTRY", base.REGISTRY)
    res = build_insights(make_request())
    assert any("broken" in w for w in res.meta.warnings)
    assert res.sections["tren-bulanan"].insights


def test_list_rules():
    info = list_rules()
    names = {r.name for r in info.rules}
    assert {"sales_trend", "stock_critical", "season_approaching", "payment_shift"} <= names
    assert all(r.section in SECTIONS for r in info.rules)
