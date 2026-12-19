"""Penyusun paragraf ringkasan: template (default) atau Gemini dengan fallback ke template."""

from __future__ import annotations

import logging
import os
from datetime import date
from typing import Any

from .config import SECTION_OVERALL, THRESHOLDS
from .metrics import describe_period, format_number, format_pct, format_period, format_rupiah_short
from .schemas import InsightRequest, SectionOut, SummaryOut
from .templates import render_summary

logger = logging.getLogger(__name__)

LLM_TIMEOUT_SECONDS = 20
_ATTENTION = ("danger", "warning")

PROMPT = """Kamu menulis ringkasan insight bisnis untuk pemilik Toko Seragam Asis Amal Mulia Family.
Tulis 3 kalimat pendek dalam Bahasa Indonesia yang luwes dan sopan: enak dibaca, langsung ke inti, tidak kaku
seperti laporan resmi, tetapi juga tanpa bahasa gaul (hindari "udah", "banget", "nih", "ludes", "gawat").
Dasarkan HANYA pada data di bawah.
Aturan:
- Gunakan HANYA angka yang ada di data. Jangan menambah, membulatkan ulang, atau mengarang angka.
- Dahulukan hal yang perlu tindakan (severity danger/warning), lalu tren penjualan.
- Tanpa salam pembuka, tanpa poin/bullet, tanpa markdown.
- Jangan menyapa pembaca (tanpa "Bu", "Pak", "Kak", dan sejenisnya) dan jangan menebak siapa pembacanya.

Periode: {period}
Ringkasan template (fakta yang sudah benar): {template}
Insight:
{insights}
"""


def _trend_sentence(req: InsightRequest, metrics: dict[str, float | None], period: str) -> str:
    values: dict[str, Any] = {
        "period": period,
        "revenue": format_rupiah_short(req.current.revenue),
        "transactions": format_number(req.current.transactions),
    }
    change = metrics.get("revenue_change_pct")
    if change is None:
        return render_summary("trend.none", **values)
    values["pct"] = format_pct(abs(change))
    limit = THRESHOLDS["trend_change_pct"]
    key = "trend.up" if change >= limit else "trend.down" if change <= -limit else "trend.flat"
    return render_summary(key, **values)


def _capitalize(text: str) -> str:
    return text[:1].upper() + text[1:]


def _lower_first_word(text: str) -> str:
    """'Ada 20 barang...' -> 'ada 20 barang...'; nama produk dibiarkan apa adanya."""
    return "ada" + text[3:] if text.startswith("Ada ") else text


def build_template_summary(
    req: InsightRequest, sections: dict[str, SectionOut], metrics: dict[str, float | None]
) -> str:
    period = describe_period(req.period.start, req.period.end, req.as_of)
    # "dalam setahun terakhir" / "pada 13 Jun – 12 Jul 2025"
    phrase = period if period.startswith("pada ") else f"dalam {period}"
    if req.current.transactions == 0 and req.current.revenue == 0:
        return render_summary("empty", period=phrase)

    sentences = [_trend_sentence(req, metrics, _capitalize(phrase))]

    top = next(
        (p for p in sorted(req.top_products, key=lambda p: p.total_sold, reverse=True) if p.total_sold > 0),
        None,
    )
    if top is not None:
        sentences.append(render_summary("top", name=top.item_name, qty=format_number(top.total_sold), unit=top.unit))

    overall = sections.get(SECTION_OVERALL, SectionOut()).insights
    attention = next(
        (i for i in overall if i.severity in _ATTENTION and i.rule != "season_approaching"), None
    )
    if attention is not None:
        sentences.append(render_summary("attention", message=_lower_first_word(attention.message)))

    trend_section = sections.get("tren-bulanan", SectionOut()).insights
    outlook = next((i for i in trend_section if i.rule == "forecast_outlook"), None)
    if outlook is not None:
        d = outlook.data
        weeks = round(((date.fromisoformat(d["end"]) - date.fromisoformat(d["start"])).days + 1) / 7)
        sentences.append(
            render_summary(
                "outlook",
                weeks_text="minggu depan" if weeks <= 1 else f"{weeks} minggu ke depan",
                units=format_number(d["predicted_units"]),
                revenue=format_rupiah_short(d["predicted_revenue"]),
            )
        )

    season = next((i for i in overall if i.rule == "season_approaching"), None)
    if season is not None:
        sentences.append(render_summary("season", message=season.message))

    return " ".join(sentences)


def _llm_summary(req: InsightRequest, sections: dict[str, SectionOut], template_text: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY belum dikonfigurasi")

    from langchain_google_genai import ChatGoogleGenerativeAI

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    kwargs: dict[str, Any] = {"model": model_name, "google_api_key": api_key, "timeout": LLM_TIMEOUT_SECONDS}
    if not model_name.startswith("gemini-3"):
        kwargs["temperature"] = 0
    model = ChatGoogleGenerativeAI(**kwargs)

    lines = [
        f"- [{i.severity}] {i.title}: {i.message}"
        for i in sections.get(SECTION_OVERALL, SectionOut()).insights
    ]
    prompt = PROMPT.format(
        period=format_period(req.period.start, req.period.end),
        template=template_text,
        insights="\n".join(lines) or "- (tidak ada)",
    )
    reply = model.invoke(prompt)
    content = reply.content
    if isinstance(content, list):
        content = " ".join(part.get("text", "") if isinstance(part, dict) else str(part) for part in content)
    text = str(content).strip()
    if not text:
        raise RuntimeError("Gemini mengembalikan teks kosong")
    return text


def build_summary(
    req: InsightRequest,
    sections: dict[str, SectionOut],
    metrics: dict[str, float | None],
    warnings: list[str],
) -> SummaryOut:
    template_text = build_template_summary(req, sections, metrics)
    if req.options.narrative_mode != "llm":
        return SummaryOut(text=template_text, mode="template")

    try:
        return SummaryOut(text=_llm_summary(req, sections, template_text), mode="llm")
    except Exception as exc:  # Gemini gagal apa pun sebabnya: kembali ke template.
        logger.warning("Narasi Gemini gagal, memakai template: %s", exc)
        warnings.append(f"Narasi Gemini tidak tersedia ({exc.__class__.__name__}); memakai template.")
        return SummaryOut(text=template_text, mode="template", fallback_used=True)
