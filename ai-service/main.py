from __future__ import annotations

import sys
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

AI_SERVICE_DIR = Path(__file__).resolve().parent
CHATBOT_DIR = AI_SERVICE_DIR / "chatbot"
FORECASTING_DIR = AI_SERVICE_DIR / "forecasting"

# Muat .env dari root ai-service maupun folder chatbot
load_dotenv(AI_SERVICE_DIR / ".env")
load_dotenv(CHATBOT_DIR / ".env")

if str(CHATBOT_DIR) not in sys.path:
    sys.path.insert(0, str(CHATBOT_DIR))

from chatbot.app import router as chatbot_router
from database import initialize_database
from forecasting.app import router as forecasting_router
from public_chatbot.app import router as public_chatbot_router
from smart_insight.app import router as smart_insight_router


def create_app() -> FastAPI:
    initialize_database()

    app = FastAPI(
        title="Asis Amal Mulia Unified AI Service",
        version="1.0.0",
        description="Layanan AI terpadu FastAPI (Forecasting, Smart Insight & Chatbot Gemini) untuk Toko Seragam Asis Amal Mulia Family.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service": "asis-amal-mulia-unified-ai",
            "modules": ["chatbot", "public_chatbot", "forecasting", "smart_insight"],
        }

    app.include_router(chatbot_router)
    app.include_router(public_chatbot_router)
    app.include_router(forecasting_router)
    app.include_router(smart_insight_router)
    return app


app = create_app()
