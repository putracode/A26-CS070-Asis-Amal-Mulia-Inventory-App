from __future__ import annotations

import contextvars
import json
import logging
import os
import re
from datetime import datetime, timezone
from typing import Any, Literal

import httpx
from dotenv import load_dotenv
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import tool
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode
from pydantic import BaseModel, Field
from sqlalchemy import select

from database import SessionLocal
from models import SessionRecord
from schemas import ChatMessage, ProductHighlight

load_dotenv()

logger = logging.getLogger(__name__)

BACKEND_API_URL = os.getenv("BACKEND_API_URL", "http://127.0.0.1:3000").rstrip("/")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

_current_auth_token: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "current_auth_token", default=None
)

TOOL_SOURCE_LABELS = {
    "get_products": "Katalog stok",
    "get_transactions": "Riwayat penjualan",
    "get_business_insights": "Insight bisnis",
    "get_stock_movements": "Pergerakan stok",
    "get_forecasts": "Prediksi mingguan",
}


async def _get_backend_json(path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    clean_params = {
        key: value
        for key, value in (params or {}).items()
        if value is not None and value != ""
    }
    headers: dict[str, str] = {}
    token = _current_auth_token.get()
    if token:
        headers["Authorization"] = token if token.startswith("Bearer ") else f"Bearer {token}"

    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(
            f"{BACKEND_API_URL}{path}",
            params=clean_params,
            headers=headers,
        )
        response.raise_for_status()
        return response.json()


def _compact_product(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "sku_code": row.get("sku_code"),
        "full_name": row.get("full_name"),
        "category": row.get("category"),
        "variant_name": row.get("variant_name"),
        "school_level": row.get("school_level"),
        "size": row.get("size"),
        "unit": row.get("unit", "pcs"),
        "current_stock": row.get("current_stock"),
        "min_stock": row.get("min_stock"),
        "order_up_to": row.get("order_up_to"),
        "retail_price": row.get("retail_price"),
        "wholesale_price": row.get("wholesale_price"),
        "min_wholesale_qty": row.get("min_wholesale_qty"),
        "alert_status": row.get("alert_status"),
        "recommended_restock_qty": row.get("recommended_restock_qty"),
    }


@tool
async def get_products(
    search: str | None = None,
    category: str | None = None,
    school_level: str | None = None,
    size: str | None = None,
    alert_status: str | None = None,
    low_stock_only: bool | None = None,
) -> str:
    """Ambil data katalog produk (401 SKU) dan stok terkini dari backend Toko Seragam Asis Amal Mulia.
    Gunakan kata kunci singkat pada search (mis. 'Rok', 'Kemeja', 'Biru') dan pisahkan school_level serta size agar akurat.
    Filter opsional: search (nama produk/SKU/varian), category (Atasan Pendek/Atasan Panjang/Rok Panjang SD/Celana Panjang/dll),
    school_level (SD/SMP/SMA/Pramuka/Umum/Adat), size (8/9/M/L/XL/28/dll), alert_status ('KRITIS' | 'MENIPIS' | 'AMAN'),
    low_stock_only (True untuk semua produk KRITIS & MENIPIS).
    """
    payload = await _get_backend_json(
        "/products",
        {
            "search": search,
            "category": category,
            "school_level": school_level,
            "size": size,
            "alert_status": alert_status,
            "lowStockOnly": "true" if low_stock_only else None,
            "limit": 30,
        },
    )
    rows = payload.get("data") or []

    # Fallback pencarian multi-kata jika query gabungan tidak cocok secara berurutan di full_name
    if not rows and search and len(search.split()) > 1:
        fallback_payload = await _get_backend_json(
            "/products",
            {
                "category": category,
                "school_level": school_level,
                "size": size,
                "alert_status": alert_status,
                "lowStockOnly": "true" if low_stock_only else None,
                "limit": 500,
            },
        )
        all_rows = fallback_payload.get("data") or []
        tokens = [t.lower() for t in re.split(r"\s+", search.strip()) if len(t) >= 2]
        matched: list[dict[str, Any]] = []
        for row in all_rows:
            haystack = " ".join(
                str(row.get(k) or "")
                for k in ("full_name", "sku_code", "category", "variant_name", "school_level", "size")
            ).lower()
            if all(tok in haystack for tok in tokens):
                matched.append(row)
        rows = matched[:30]

    compact = [_compact_product(r) for r in rows[:30]]
    return json.dumps(
        {
            "count": len(compact),
            "products": compact,
        },
        ensure_ascii=False,
    )


@tool
async def get_transactions(
    customer_type: str | None = None,
    customer_code: str | None = None,
    payment_method: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> str:
    """Ambil riwayat transaksi penjualan terbaru dari backend (maksimal 25 transaksi terakhir per panggilan).
    Filter opsional: customer_type ('umum' untuk pembeli umum | 'mitra' untuk pesanan sekolah/mitra),
    customer_code (mis. 'UMUM' atau kode mitra seperti 'SD-01'), payment_method ('Tunai' | 'Transfer' | 'Debit' | 'QRIS'),
    start_date (YYYY-MM-DD), end_date (YYYY-MM-DD).
    """
    payload = await _get_backend_json(
        "/transactions",
        {
            "customerType": customer_type,
            "customerCode": customer_code,
            "paymentMethod": payment_method,
            "startDate": start_date,
            "endDate": end_date,
            "limit": 25,
        },
    )
    rows = payload.get("data") or []
    compact = [
        {
            "transaction_code": r.get("transaction_code"),
            "transaction_date": r.get("transaction_date"),
            "customer_code": r.get("customer_code"),
            "payment_method": r.get("payment_method"),
            "total_qty": r.get("total_qty"),
            "total_amount": r.get("total_amount"),
            "has_wholesale": r.get("has_wholesale"),
            "items_summary": r.get("items_summary"),
            "notes": r.get("notes"),
        }
        for r in rows[:25]
    ]
    return json.dumps({"count": len(compact), "transactions": compact}, ensure_ascii=False)


@tool
async def get_business_insights(
    school_level: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> str:
    """Ambil ringkasan insight bisnis: produk terlaris, tren omzet bulanan, metode pembayaran, dan jumlah SKU kritis/menipis."""
    payload = await _get_backend_json(
        "/insights",
        {
            "schoolLevel": school_level,
            "startDate": start_date,
            "endDate": end_date,
        },
    )
    return json.dumps(payload.get("data") or {}, ensure_ascii=False)


@tool
async def get_stock_movements(
    product_id: str | None = None,
    movement_type: str | None = None,
) -> str:
    """Ambil riwayat pergerakan stok masuk/keluar/penyesuaian (maksimal 25 data terakhir).
    Filter opsional: product_id, movement_type ('IN' | 'OUT' | 'ADJUSTMENT').
    """
    payload = await _get_backend_json(
        "/stock-movements",
        {
            "productId": product_id,
            "movementType": movement_type,
            "limit": 25,
        },
    )
    rows = payload.get("data") or []
    return json.dumps({"count": len(rows[:25]), "movements": rows[:25]}, ensure_ascii=False)


@tool
async def get_forecasts(limit: int = 8) -> str:
    """Ambil hasil prediksi mingguan terakhir yang tersimpan di backend: unit terjual pembeli umum, jumlah transaksi,
    dan omzet pembeli umum (predicted_revenue tidak termasuk pesanan mitra)."""
    safe_limit = min(max(int(limit or 8), 1), 20)
    payload = await _get_backend_json("/forecasts", {"limit": safe_limit})
    rows = payload.get("data") or []
    compact = [
        {
            "week_start": r.get("week_start"),
            "week_end": r.get("week_end"),
            "season_phase": r.get("season_phase"),
            "predicted_units": r.get("predicted_units"),
            "predicted_transactions": r.get("predicted_transactions"),
            "predicted_revenue": r.get("predicted_revenue"),
            "generated_at": r.get("generated_at"),
        }
        for r in rows[:safe_limit]
    ]
    return json.dumps({"count": len(compact), "forecasts": compact}, ensure_ascii=False)


TOOLS = [
    get_products,
    get_transactions,
    get_business_insights,
    get_stock_movements,
    get_forecasts,
]


class AgentState(MessagesState):
    user_id: str
    session_id: str
    memory_context: str
    stock_context_text: str


class MemoryExtraction(BaseModel):
    summary: str = Field(description="Ringkasan singkat sesi percakapan saat ini")
    memory_facts: list[str] = Field(
        default_factory=list,
        description="Fakta preferensi pengguna yang layak diingat untuk sesi berikutnya",
    )


_model: ChatGoogleGenerativeAI | None = None


def _get_model() -> ChatGoogleGenerativeAI:
    global _model
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY belum dikonfigurasi di ai-service/chatbot/.env")
    if _model is None:
        kwargs: dict[str, Any] = {
            "model": GEMINI_MODEL,
            "google_api_key": api_key,
        }
        if not GEMINI_MODEL.startswith("gemini-3"):
            kwargs["temperature"] = 0
        _model = ChatGoogleGenerativeAI(**kwargs)
    return _model


SYSTEM_PROMPT = """Kamu adalah Asisten AI resmi untuk Toko Seragam Asis Amal Mulia Family.

Tugasmu:
- Membantu pemilik toko dan karyawan mengecek stok, ukuran, harga eceran & grosir (grosir otomatis bila beli minimal jumlah grosir produk), stok minimum hasil prediksi, produk kritis/menipis, riwayat pergerakan stok, transaksi penjualan, prediksi mingguan, dan insight produk terlaris (seragam SD, SMP, SMA/SMK, pramuka, olahraga, batik, dan atribut sekolah).
- Jawab dengan bahasa Indonesia yang jelas, ramah, langsung ke inti, dan mudah dipindai di jendela chat sempit (maksimal beberapa paragraf singkat atau poin ringkas).
- Selalu panggil tools backend jika pertanyaan menanyakan produk spesifik, ukuran, penjualan, insight, atau prediksi agar angkanya akurat dari database terkini. Jangan pernah mengarang angka stok, harga, atau transaksi.
- Format rupiah dengan pemisah titik (contoh: Rp 65.000). Hindari tabel markdown lebar; gunakan daftar poin singkat agar nyaman dibaca di panel chat.
- Jika pertanyaan di luar konteks toko seragam / inventaris / penjualan Asis Amal Mulia, tolak dengan sopan dan arahkan kembali ke topik inventaris toko.

Ringkasan konteks stok prioritas terkini (60 SKU terendah):
{stock_context_text}

Memori sesi sebelumnya:
{memory_context}
"""


def _content_to_text(content: Any) -> str:
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        pieces: list[str] = []
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
                pieces.append(str(part.get("text", "")))
            elif isinstance(part, str):
                pieces.append(part)
        return "\n".join(piece for piece in pieces if piece).strip()
    return str(content).strip()


def _to_langchain_messages(messages: list[ChatMessage]) -> list[BaseMessage]:
    converted: list[BaseMessage] = []
    for message in messages:
        text = _content_to_text(message.content)
        if not text:
            continue
        if message.role == "user":
            converted.append(HumanMessage(content=text))
        elif message.role == "assistant":
            converted.append(AIMessage(content=text))
        else:
            converted.append(SystemMessage(content=text))
    return converted


def _format_stock_context(stock_context: list[dict[str, Any]] | None) -> str:
    if not stock_context:
        return "Tidak ada konteks stok yang dikirim langsung. Gunakan tool get_products untuk mengecek."
    lines = []
    for item in stock_context[:60]:
        def rupiah(v: Any) -> str:
            return f"Rp {int(v):,}".replace(",", ".") if v is not None else "-"
        lines.append(
            f"- [{item.get('sku_code')}] {item.get('full_name')} | Kategori: {item.get('category')} | "
            f"Jenjang: {item.get('school_level')} | Ukuran: {item.get('size')} | "
            f"Stok: {item.get('current_stock')} {item.get('unit', 'pcs')} "
            f"(Stok minimum: {item.get('min_stock')}, Status: {item.get('alert_status')}, "
            f"Saran pesan: {item.get('recommended_restock_qty')}) | "
            f"Eceran: {rupiah(item.get('retail_price'))} | "
            f"Grosir (>= {item.get('min_wholesale_qty')} pcs): {rupiah(item.get('wholesale_price'))}"
        )
    return "\n".join(lines)


async def _agent_node(state: AgentState) -> dict[str, list[BaseMessage]]:
    model = _get_model()
    system_message = SystemMessage(
        content=SYSTEM_PROMPT.format(
            memory_context=state.get("memory_context") or "Belum ada memori tersimpan.",
            stock_context_text=state.get("stock_context_text") or "Tidak tersedia.",
        )
    )
    response = await model.bind_tools(TOOLS).ainvoke([system_message, *state["messages"]])
    return {"messages": [response]}


def _route_after_agent(state: AgentState) -> Literal["tools", "finalize"]:
    last_message = state["messages"][-1]
    if isinstance(last_message, AIMessage) and last_message.tool_calls:
        return "tools"
    return "finalize"


def _get_session_memory(user_id: str) -> list[str]:
    db = SessionLocal()
    try:
        rows = db.scalars(
            select(SessionRecord)
            .where(SessionRecord.user_id == user_id)
            .order_by(SessionRecord.updated_at.desc())
        ).all()

        memories: list[str] = []
        for row in rows:
            try:
                values = json.loads(row.memory_json or "[]")
            except json.JSONDecodeError:
                continue
            if isinstance(values, list):
                memories.extend(str(value) for value in values if value)

        return list(dict.fromkeys(memories))
    finally:
        db.close()


def _save_session(
    *,
    session_id: str,
    user_id: str,
    summary: str,
    memory: list[str],
) -> None:
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db = SessionLocal()
    try:
        record = db.get(SessionRecord, (session_id, user_id))
        if record is None:
            record = SessionRecord(
                session_id=session_id,
                user_id=user_id,
                conversation_summary=summary,
                memory_json=json.dumps(memory, ensure_ascii=False),
                created_at=now,
                updated_at=now,
            )
            db.add(record)
        else:
            record.conversation_summary = summary
            record.memory_json = json.dumps(memory, ensure_ascii=False)
            record.updated_at = now

        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


async def _finalize_node(state: AgentState) -> dict[str, Any]:
    try:
        visible_messages = [
            msg for msg in state["messages"] if isinstance(msg, (HumanMessage, AIMessage))
        ]
        transcript = "\n".join(
            f"{message.type}: {_content_to_text(message.content)}"
            for message in visible_messages[-8:]
            if _content_to_text(message.content)
        )
        previous_memory = _get_session_memory(state["user_id"])
        memory_text = "\n".join(f"- {item}" for item in previous_memory) or "None"

        summary_model = _get_model().with_structured_output(MemoryExtraction)
        extraction = await summary_model.ainvoke(
            [
                SystemMessage(
                    content=(
                        "Ringkas sesi chatbot saat ini dan ekstrak hanya preferensi jangka panjang yang berguna. "
                        "Jangan simpan angka stok sementara atau rahasia.\n\n"
                        f"Memori sebelumnya:\n{memory_text}"
                    )
                ),
                HumanMessage(content=transcript),
            ]
        )

        merged_memory = list(dict.fromkeys([*previous_memory, *extraction.memory_facts]))
        _save_session(
            session_id=state["session_id"],
            user_id=state["user_id"],
            summary=extraction.summary,
            memory=merged_memory[-50:],
        )
        return {"memory_context": "\n".join(merged_memory[-50:])}
    except Exception as exc:
        logger.warning("Gagal menyimpan ringkasan memori sesi %s: %s", state.get("session_id"), exc)
        return {}


def _extract_turn_metadata(
    messages: list[BaseMessage],
    has_stock_context: bool,
) -> tuple[list[str], list[ProductHighlight], list[str]]:
    used_tools: list[str] = []
    highlights: list[ProductHighlight] = []
    seen_skus: set[str] = set()

    for message in messages:
        if not isinstance(message, ToolMessage):
            continue
        tool_name = getattr(message, "name", "") or ""
        if tool_name in TOOL_SOURCE_LABELS and TOOL_SOURCE_LABELS[tool_name] not in used_tools:
            used_tools.append(TOOL_SOURCE_LABELS[tool_name])

        if tool_name == "get_products":
            try:
                parsed = json.loads(_content_to_text(message.content))
            except (json.JSONDecodeError, TypeError):
                continue
            products = parsed.get("products") if isinstance(parsed, dict) else None
            if not isinstance(products, list):
                continue
            # Prioritaskan SKU kritis & menipis untuk ditampilkan sebagai kartu sorotan
            severity = {"KRITIS": 0, "MENIPIS": 1, "AMAN": 2}
            ordered = sorted(
                products,
                key=lambda item: (
                    severity.get(str(item.get("alert_status") or "AMAN").upper(), 2),
                    int(item.get("current_stock") or 0),
                ),
            )
            for row in ordered:
                sku = str(row.get("sku_code") or "").strip()
                if not sku or sku in seen_skus:
                    continue
                seen_skus.add(sku)
                highlights.append(
                    ProductHighlight(
                        sku_code=sku,
                        name=str(row.get("full_name") or sku),
                        size=str(row.get("size")) if row.get("size") is not None else None,
                        current_stock=int(row.get("current_stock") or 0),
                        min_stock=(
                            int(row["min_stock"])
                            if row.get("min_stock") is not None
                            else None
                        ),
                        unit=str(row.get("unit") or "pcs"),
                        alert_status=str(row.get("alert_status") or "AMAN").upper(),
                        retail_price=(
                            int(row["retail_price"])
                            if row.get("retail_price") is not None
                            else None
                        ),
                        wholesale_price=(
                            int(row["wholesale_price"])
                            if row.get("wholesale_price") is not None
                            else None
                        ),
                    )
                )
                if len(highlights) >= 3:
                    break

    if not used_tools and has_stock_context:
        used_tools.append("Konteks stok terkini")

    if "Katalog stok" in used_tools:
        suggestions = ["Cek ukuran lain", "Buat ringkasan restock prioritas"]
    elif "Insight bisnis" in used_tools or "Riwayat penjualan" in used_tools:
        suggestions = ["Produk apa saja yang stoknya kritis?", "Lihat prediksi minggu depan"]
    elif "Prediksi mingguan" in used_tools:
        suggestions = ["Produk apa saja yang perlu restock?", "Produk terlaris bulan ini"]
    else:
        suggestions = ["Produk stok kritis saat ini", "Ringkasan penjualan terlaris"]

    return used_tools, highlights, suggestions


_builder = StateGraph(AgentState)
_builder.add_node("agent", _agent_node)
_builder.add_node("tools", ToolNode(TOOLS))
_builder.add_node("finalize", _finalize_node)
_builder.add_edge(START, "agent")
_builder.add_conditional_edges("agent", _route_after_agent)
_builder.add_edge("tools", "agent")
_builder.add_edge("finalize", END)
graph = _builder.compile()


async def run_chat(
    *,
    messages: list[ChatMessage],
    session_id: str,
    user_id: str,
    stock_context: list[dict[str, Any]] | None = None,
    auth_token: str | None = None,
) -> dict[str, Any]:
    previous_memory = _get_session_memory(user_id)
    initial_memory = "\n".join(f"- {item}" for item in previous_memory)
    token_ctx = _current_auth_token.set(auth_token)
    try:
        result = await graph.ainvoke(
            {
                "messages": _to_langchain_messages(messages),
                "session_id": session_id,
                "user_id": user_id,
                "memory_context": initial_memory,
                "stock_context_text": _format_stock_context(stock_context),
            }
        )
    finally:
        _current_auth_token.reset(token_ctx)

    result_messages = result.get("messages") or []
    final_message = next(
        (
            message
            for message in reversed(result_messages)
            if isinstance(message, AIMessage) and not message.tool_calls
        ),
        None,
    )
    answer = (
        _content_to_text(final_message.content)
        if final_message is not None
        else "Maaf, saya belum bisa menghasilkan jawaban saat ini. Coba kirim ulang pertanyaan."
    )
    sources, highlights, suggestions = _extract_turn_metadata(
        result_messages,
        has_stock_context=bool(stock_context),
    )
    return {
        "answer": answer,
        "session_id": session_id,
        "sources": sources,
        "highlights": highlights,
        "suggestions": suggestions,
    }
