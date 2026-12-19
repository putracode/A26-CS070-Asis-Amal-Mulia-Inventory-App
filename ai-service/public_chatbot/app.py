from __future__ import annotations

from fastapi import APIRouter

from public_chatbot.rag import run_public_rag_chat
from public_chatbot.schemas import PublicChatRequest, PublicChatResponse

router = APIRouter()


@router.post("/chatbot/public", response_model=PublicChatResponse)
async def public_chatbot(request: PublicChatRequest) -> PublicChatResponse:
    history = [{"role": m.role, "content": m.content} for m in request.history]
    result = await run_public_rag_chat(question=request.question, history=history)
    return PublicChatResponse(**result)
