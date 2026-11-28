from __future__ import annotations

import contextvars
import json
import os
from datetime import datetime, timezone
from typing import Any, Literal

import httpx
from dotenv import load_dotenv
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_core.tools import tool
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode
from pydantic import BaseModel, Field
from sqlalchemy import select

from database import SessionLocal
from models import SessionRecord
from schemas import ChatMessage

load_dotenv()

BACKEND_API_URL = os.getenv("BACKEND_API_URL", "http://127.0.0.1:3000").rstrip("/")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

_current_auth_token: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "current_auth_token", default=None
)


async def _get_backend(path: str, params: dict[str, Any] | None = None) -> str:
    clean_params = {
        key: value
        for key, value in (params or {}).items()
        if value is not None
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
        return response.text


@tool
async def get_products(
    search: str | None = None,
    jenis: str | None = None,
    jenjang: str | None = None,
    ukuran: str | None = None,
    low_stock_only: bool | None = None,
) -> str:
    """Ambil data produk dan stok terkini dari backend Toko Seragam Asis Amal Mulia.
    Filter opsional: search (nama/SKU), jenis (Seragam Sekolah/Pakaian Pramuka/Olahraga/Batik Sekolah/Atribut Sekolah),
    jenjang (SD/SMP/SMA/SMK), ukuran (S/M/L/XL/XXL/All Size), low_stock_only (True untuk stok menipis).
    """
    return await _get_backend(
        "/products",
        {
            "search": search,
            "jenis": jenis,
            "jenjang": jenjang,
            "ukuran": ukuran,
            "lowStockOnly": "true" if low_stock_only else None,
        },
    )


@tool
async def get_transactions(
    channel: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> str:
    """Ambil riwayat transaksi penjualan dari backend.
    Filter opsional: channel ('offline' | 'whatsapp' | 'shopee'), start_date (YYYY-MM-DD), end_date (YYYY-MM-DD).
    """
    return await _get_backend(
        "/transactions",
        {
            "channel": channel,
            "startDate": start_date,
            "endDate": end_date,
        },
    )


@tool
async def get_business_insights(
    jenjang: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> str:
    """Ambil ringkasan insight bisnis: produk terlaris, tren penjualan, dan jumlah produk stok menipis."""
    return await _get_backend(
        "/insights",
        {
            "jenjang": jenjang,
            "startDate": start_date,
            "endDate": end_date,
        },
    )


@tool
async def get_stock_movements(
    product_id: str | None = None,
    movement_type: str | None = None,
) -> str:
    """Ambil riwayat pergerakan stok masuk/keluar/penyesuaian.
    Filter opsional: product_id, movement_type ('in' | 'out' | 'adjustment').
    """
    return await _get_backend(
        "/stock-movements",
        {
            "productId": product_id,
            "type": movement_type,
        },
    )


TOOLS = [get_products, get_transactions, get_business_insights, get_stock_movements]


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
        _model = ChatGoogleGenerativeAI(
            model=GEMINI_MODEL,
            google_api_key=api_key,
            temperature=0,
        )
    return _model


SYSTEM_PROMPT = """Kamu adalah Asisten AI resmi untuk Toko Seragam Asis Amal Mulia Family.

Tugasmu:
- Membantu pemilik toko dan karyawan mengecek stok, harga, produk menipis, riwayat stok, transaksi penjualan, dan insight produk terlaris (seragam SD, SMP, SMA/SMK, pramuka, olahraga, batik, dan atribut sekolah).
- Jawab dengan bahasa Indonesia yang jelas, ramah, dan ringkas.
- Gunakan data stok di bawah atau panggil tools backend jika butuh data terbaru. Jangan pernah mengarang angka stok, harga, atau transaksi.
- Jika pertanyaan di luar konteks toko seragam / inventaris / penjualan Asis Amal Mulia, tolak dengan sopan dan arahkan kembali ke topik inventaris toko.

Ringkasan konteks stok terkini (jika tersedia):
{stock_context_text}

Memori sesi sebelumnya:
{memory_context}
"""


def _content_to_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        pieces: list[str] = []
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
                pieces.append(str(part.get("text", "")))
            elif isinstance(part, str):
                pieces.append(part)
        return "\n".join(piece for piece in pieces if piece)
    return str(content)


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
        lines.append(
            f"- {item.get('name')} | Jenis: {item.get('jenis')} | Jenjang: {item.get('jenjang')} | "
            f"Ukuran: {item.get('ukuran')} | Stok: {item.get('stock')} (Min: {item.get('min_stock')}) | "
            f"Harga: Rp{item.get('price')}"
        )
    return "\n".join(lines)


def _agent_node(state: AgentState) -> dict[str, list[BaseMessage]]:
    model = _get_model()
    system_message = SystemMessage(
        content=SYSTEM_PROMPT.format(
            memory_context=state.get("memory_context") or "Belum ada memori tersimpan.",
            stock_context_text=state.get("stock_context_text") or "Tidak tersedia.",
        )
    )
    response = model.bind_tools(TOOLS).invoke([system_message, *state["messages"]])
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
    visible_messages = state["messages"]
    transcript = "\n".join(
        f"{message.type}: {_content_to_text(message.content)}" for message in visible_messages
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
) -> str:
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

    final_message = next(
        (
            message
            for message in reversed(result["messages"])
            if isinstance(message, AIMessage) and not message.tool_calls
        ),
        None,
    )
    if final_message is None:
        return "Maaf, saya tidak dapat menghasilkan jawaban saat ini. Silakan coba lagi."
    return _content_to_text(final_message.content)
