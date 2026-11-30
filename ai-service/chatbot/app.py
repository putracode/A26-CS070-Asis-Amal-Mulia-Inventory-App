from __future__ import annotations

from fastapi import APIRouter, HTTPException

from agent import run_chat
from schemas import ChatMessage, ChatRequest, ChatResponse


router = APIRouter()


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "asis-amal-mulia-chatbot"}


@router.post("/chatbot", response_model=ChatResponse)
async def chatbot(request: ChatRequest) -> ChatResponse:
    messages: list[ChatMessage] = []
    if request.messages:
        messages = request.messages
    elif request.question:
        messages = [ChatMessage(role="user", content=request.question)]
    else:
        raise HTTPException(
            status_code=400,
            detail="Field 'question' atau 'messages' wajib diisi.",
        )

    try:
        answer = await run_chat(
            messages=messages,
            session_id=request.session_id,
            user_id=request.user_id,
            stock_context=request.stock_context,
            auth_token=request.auth_token,
        )
        return ChatResponse(answer=answer, session_id=request.session_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
