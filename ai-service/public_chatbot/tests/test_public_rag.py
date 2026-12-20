from __future__ import annotations

import asyncio
import sys
from pathlib import Path

AI_SERVICE_DIR = Path(__file__).resolve().parents[2]
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from public_chatbot.app import router
from public_chatbot.rag import _extract_text, get_retriever, run_public_rag_chat


def test_extract_text_handles_gemini_list_blocks():
    raw = [
        {"type": "text", "text": "**Buka** Senin-Sabtu 08.00-17.00.", "extras": {"signature": "abc123"}},
    ]
    assert _extract_text(raw) == "Buka Senin-Sabtu 08.00-17.00."
    assert _extract_text("Halo toko") == "Halo toko"


def test_public_rag_thanks_and_price_summary(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    thanks = asyncio.run(run_public_rag_chat("Terima kasih!"))
    assert thanks["mode"] == "template"
    assert "Sama-sama" in thanks["answer"]

    prices = asyncio.run(run_public_rag_chat("Harga seragam SD–SMA?"))
    assert "75.000" in prices["answer"]
    assert "105.000" in prices["answer"]


def test_retriever_finds_store_hours_and_address():
    retriever = get_retriever()
    hours_hits = retriever.retrieve("toko buka jam berapa hari minggu buka nggak")
    assert hours_hits
    assert hours_hits[0]["id"] == "jam_buka"

    addr_hits = retriever.retrieve("alamat lokasi itc kebon kelapa bandung")
    assert addr_hits
    assert addr_hits[0]["id"] == "lokasi_alamat"


def test_public_rag_fallback_without_gemini_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    res = asyncio.run(run_public_rag_chat("Syarat grosir sekolah minimal berapa stel?"))
    assert "20 stel" in res["answer"]
    assert "grosir_sekolah" in res["sources"]
    assert res["suggest_whatsapp"] is True
    assert res["mode"] == "rag_fallback"


def test_public_rag_redirects_realtime_stock_query(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    res = asyncio.run(run_public_rag_chat("stok seragam sd ukuran 12 sisa berapa"))
    assert "0812-2074-3339" in res["answer"]
    assert res["suggest_whatsapp"] is True


def test_public_rag_off_topic_guardrail(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    res = asyncio.run(run_public_rag_chat("tolong buatkan kode python quick sort"))
    assert res["mode"] == "guardrail"
    assert res["sources"] == []
    assert "Asis Amal Mulia" in res["answer"]


OFF_TOPIC_RETRIEVAL_GUARDRAIL = [
    "tolong buatkan kode python quick sort",
    "siapa presiden indonesia sekarang?",
    "resep nasi goreng yang enak gimana?",
    "rekomendasi film horor terbaru",
    "tuliskan puisi tentang cinta",
    "jelaskan teori relativitas einstein",
    "obat sakit kepala yang ampuh apa?",
]


@pytest.mark.parametrize("question", OFF_TOPIC_RETRIEVAL_GUARDRAIL)
def test_off_topic_questions_rejected_without_llm(monkeypatch, question):
    # Lapis 1: tanpa dokumen toko yang cocok, ditolak sebelum memanggil Gemini.
    # Hasil uji 12 pertanyaan (termasuk lapis 2 lewat Gemini) ada di README bagian 9.3.
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    res = asyncio.run(run_public_rag_chat(question))
    assert res["mode"] == "guardrail"
    assert res["sources"] == []
    assert res["answer"].startswith("Maaf, saya hanya dapat membantu")


def test_public_chatbot_endpoint_validation_and_response(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    app = FastAPI()
    app.include_router(router)
    client = TestClient(app)

    bad = client.post("/chatbot/public", json={"question": ""})
    assert bad.status_code == 422

    ok = client.post("/chatbot/public", json={"question": "Apakah ada toko di Shopee?"})
    assert ok.status_code == 200
    body = ok.json()
    assert "Shopee" in body["answer"]
    assert "kontak_kanal" in body["sources"]
