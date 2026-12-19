from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PublicChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=500)


class PublicChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    history: list[PublicChatMessage] = Field(default_factory=list, max_length=6)


class PublicChatResponse(BaseModel):
    answer: str
    sources: list[str] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    mode: Literal["rag_llm", "rag_fallback", "template", "guardrail"] = "rag_fallback"
    suggest_whatsapp: bool = False
