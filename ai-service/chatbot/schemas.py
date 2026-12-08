from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: Any


class ProductHighlight(BaseModel):
    sku_code: str
    name: str
    size: str | None = None
    current_stock: int
    min_stock: int | None = None
    unit: str = "pcs"
    alert_status: str = "AMAN"
    retail_price: int | None = None
    wholesale_price: int | None = None


class ChatRequest(BaseModel):
    question: str | None = Field(default=None, min_length=1, max_length=1000)
    messages: list[ChatMessage] | None = None
    session_id: str = Field(default="default-session", min_length=1, max_length=100)
    user_id: str = Field(default="default-user", min_length=1, max_length=100)
    stock_context: list[dict[str, Any]] | None = None
    auth_token: str | None = None


class ChatResponse(BaseModel):
    answer: str
    session_id: str
    sources: list[str] = Field(default_factory=list)
    highlights: list[ProductHighlight] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
