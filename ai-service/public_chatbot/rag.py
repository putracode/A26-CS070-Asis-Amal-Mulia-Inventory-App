from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

KB_PATH = Path(__file__).resolve().parent / "knowledge" / "store_kb.json"
WA_DISPLAY = "0812-2074-3339"

DEFAULT_SUGGESTIONS = [
    "Jam buka toko?",
    "Alamat & lokasi toko?",
    "Harga seragam SD–SMA?",
    "Syarat grosir & bordir?",
]

STOCK_QUERY_RE = re.compile(
    r"\b(stok|stock|ready|sisa|tersedia berapa|masih ada berapa|ada stok|cek stok)\b",
    re.IGNORECASE,
)

GREETING_RE = re.compile(
    r"^\s*(halo|hai|hi|hello|assalamualaikum|selamat\s+(pagi|siang|sore|malam)|permisi|p)\b[\s!?.]*$",
    re.IGNORECASE,
)

THANKS_RE = re.compile(
    r"^\s*(terima\s*kasih|makasih|thanks|thank\s*you|oke\s*(sip|makasih|terima\s*kasih)?|baik\s*(makasih|terima\s*kasih)?|siap)\b[\s!?.]*$",
    re.IGNORECASE,
)

SYSTEM_PROMPT = """Kamu adalah asisten informasi pelanggan untuk Toko Seragam Asis Amal Mulia Family di ITC Kebon Kelapa, Bandung.

Aturan ketat:
1. Jawab HANYA berdasarkan KONTEKS TOKO yang diberikan. Jangan mengarang harga, promo, alamat, atau kebijakan baru.
2. Kamu TIDAK memiliki akses ke database stok real-time. Jika pelanggan menanyakan ketersediaan stok ukuran tertentu saat ini, jelaskan dengan ramah bahwa pengecekan stok real-time dilakukan admin lewat WhatsApp 0812-2074-3339.
3. Jika pertanyaan di luar topik toko seragam Asis Amal Mulia Family (misalnya politik, coding, resep masakan, matematika umum), tolak dengan sopan dan arahkan kembali ke informasi toko.
4. Jawab dalam Bahasa Indonesia yang ramah, ringkas (maksimal 3–4 kalimat), jelas, dan langsung ke inti. Jangan gunakan tanda markdown seperti **bold** atau bullet bintang; tulis dalam kalimat biasa yang rapi.
"""


class StoreKnowledgeRetriever:
    def __init__(self, kb_path: Path = KB_PATH) -> None:
        raw = json.loads(kb_path.read_text(encoding="utf-8"))
        self.docs: list[dict[str, str]] = raw
        corpus = [f"{d['title']} {d['keywords']} {d['content']}" for d in self.docs]
        self.vectorizer = TfidfVectorizer(ngram_range=(1, 2), lowercase=True)
        self.matrix = self.vectorizer.fit_transform(corpus)

    def retrieve(self, query: str, top_k: int = 3, min_score: float = 0.05) -> list[dict[str, Any]]:
        cleaned = query.strip()
        if not cleaned:
            return []
        q_vec = self.vectorizer.transform([cleaned])
        scores = cosine_similarity(q_vec, self.matrix)[0]
        ranked = sorted(enumerate(scores), key=lambda x: x[1], reverse=True)
        results: list[dict[str, Any]] = []
        for idx, score in ranked[:top_k]:
            if score >= min_score:
                results.append({**self.docs[idx], "score": float(score)})
        return results


_retriever: StoreKnowledgeRetriever | None = None


def get_retriever() -> StoreKnowledgeRetriever:
    global _retriever
    if _retriever is None:
        _retriever = StoreKnowledgeRetriever()
    return _retriever


def _follow_up_suggestions(source_ids: list[str]) -> list[str]:
    mapping = {
        "jam_buka": ["Alamat & lokasi toko?", "Cara pesan lewat WhatsApp?"],
        "lokasi_alamat": ["Jam buka toko?", "Bisa coba ukuran di toko?"],
        "katalog_sd": ["Panduan ukuran SD?", "Harga grosir sekolah?"],
        "katalog_smp": ["Panduan ukuran SMP?", "Harga grosir sekolah?"],
        "katalog_sma": ["Panduan ukuran SMA?", "Bisa bordir logo sekolah?"],
        "katalog_pramuka": ["Harga atribut & aksesoris?", "Jam buka toko?"],
        "grosir_sekolah": ["Bisa bordir logo sekolah?", "Cara pesan lewat WhatsApp?"],
    }
    for sid in source_ids:
        if sid in mapping:
            return mapping[sid]
    return DEFAULT_SUGGESTIONS[:3]


def _fallback_answer(question: str, hits: list[dict[str, Any]], is_stock_query: bool) -> str:
    if GREETING_RE.match(question):
        return (
            "Halo! Selamat datang di Toko Seragam Asis Amal Mulia Family (ITC Kebon Kelapa, Bandung). "
            "Ada yang bisa kami bantu seputar jam buka, lokasi, katalog harga, panduan ukuran, atau pesanan grosir sekolah?"
        )

    if is_stock_query:
        extra = f" Sebagai info, {hits[0]['content']}" if hits else ""
        return (
            f"Untuk pengecekan stok real-time per ukuran, silakan hubungi admin kami lewat WhatsApp {WA_DISPLAY} "
            f"dengan menyebutkan jenjang, jenis seragam, dan ukuran yang dicari.{extra}"
        )

    if not hits:
        return (
            "Maaf, saya hanya dapat membantu informasi seputar Toko Seragam Asis Amal Mulia Family "
            "(jam buka, lokasi ITC Kebon Kelapa, katalog harga, panduan ukuran, grosir, dan bordir). "
            f"Untuk pertanyaan khusus lainnya, silakan hubungi WhatsApp {WA_DISPLAY}."
        )

    parts = [hits[0]["content"]]
    if len(hits) > 1 and hits[1]["score"] >= 0.14:
        parts.append(hits[1]["content"])
    return " ".join(parts)


def _extract_text(content: Any) -> str:
    if isinstance(content, str):
        text = content.strip()
    elif isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("type") == "text" and item.get("text"):
                parts.append(str(item["text"]))
        text = "\n".join(p.strip() for p in parts if p and p.strip()).strip()
    else:
        text = str(content or "").strip()
    return text.replace("**", "").strip()


async def _generate_with_gemini(
    question: str,
    hits: list[dict[str, Any]],
    history: list[dict[str, str]] | None = None,
) -> str | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or not hits:
        return None

    try:
        from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
        from langchain_google_genai import ChatGoogleGenerativeAI
    except Exception:
        return None

    model_name = os.getenv("GEMINI_PUBLIC_MODEL") or os.getenv("GEMINI_MODEL") or "gemini-2.5-flash"
    context_block = "\n\n".join(f"[{h['title']}]\n{h['content']}" for h in hits)

    messages: list[Any] = [
        SystemMessage(content=f"{SYSTEM_PROMPT}\n\nKONTEKS TOKO:\n{context_block}"),
    ]
    for msg in (history or [])[-4:]:
        role = msg.get("role")
        content = str(msg.get("content") or "").strip()
        if not content:
            continue
        if role == "user":
            messages.append(HumanMessage(content=content))
        elif role == "assistant":
            messages.append(AIMessage(content=content))
    messages.append(HumanMessage(content=question))

    try:
        llm = ChatGoogleGenerativeAI(
            model=model_name,
            google_api_key=api_key,
            temperature=0.2,
            max_output_tokens=300,
            timeout=15,
            max_retries=1,
        )
        res = await llm.ainvoke(messages)
        cleaned = _extract_text(res.content)
        return cleaned or None
    except Exception:
        return None


async def run_public_rag_chat(
    question: str,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    cleaned = question.strip()
    is_stock_query = bool(STOCK_QUERY_RE.search(cleaned))

    if GREETING_RE.match(cleaned):
        return {
            "answer": _fallback_answer(cleaned, [], False),
            "sources": [],
            "suggestions": DEFAULT_SUGGESTIONS,
            "mode": "template",
            "suggest_whatsapp": False,
        }

    if THANKS_RE.match(cleaned):
        return {
            "answer": (
                "Sama-sama! Jika masih ada yang ingin ditanyakan seputar seragam Asis Amal Mulia Family, "
                f"silakan tulis di sini atau hubungi WhatsApp {WA_DISPLAY}."
            ),
            "sources": [],
            "suggestions": DEFAULT_SUGGESTIONS[:3],
            "mode": "template",
            "suggest_whatsapp": False,
        }

    retriever = get_retriever()
    hits = retriever.retrieve(cleaned, top_k=3)
    source_ids = [h["id"] for h in hits]

    if not hits and not is_stock_query:
        return {
            "answer": _fallback_answer(cleaned, [], False),
            "sources": [],
            "suggestions": DEFAULT_SUGGESTIONS[:3],
            "mode": "guardrail",
            "suggest_whatsapp": True,
        }

    llm_answer = await _generate_with_gemini(cleaned, hits, history=history)
    if llm_answer:
        return {
            "answer": llm_answer,
            "sources": source_ids,
            "suggestions": _follow_up_suggestions(source_ids),
            "mode": "rag_llm",
            "suggest_whatsapp": is_stock_query or "grosir_sekolah" in source_ids or "bordir_logo" in source_ids,
        }

    return {
        "answer": _fallback_answer(cleaned, hits, is_stock_query),
        "sources": source_ids,
        "suggestions": _follow_up_suggestions(source_ids),
        "mode": "rag_fallback",
        "suggest_whatsapp": is_stock_query or "grosir_sekolah" in source_ids or "bordir_logo" in source_ids,
    }
