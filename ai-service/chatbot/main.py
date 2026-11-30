from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import router
from database import initialize_database


def create_app() -> FastAPI:
    initialize_database()

    app = FastAPI(
        title="Asis Amal Mulia AI Chatbot API",
        version="1.0.0",
        description="Asisten AI inventaris & stok Toko Seragam Asis Amal Mulia Family (FastAPI + LangGraph).",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(router)
    return app


app = create_app()
