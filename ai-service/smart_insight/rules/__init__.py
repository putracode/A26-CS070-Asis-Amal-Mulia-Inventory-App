"""Registry aturan Smart Insight. Mengimpor modul aturan akan mendaftarkannya."""

from . import customer, level, payment, sales, season, stock  # noqa: F401  (registrasi lewat dekorator)
from .base import REGISTRY, Insight, InsightContext, RuleSpec

__all__ = ["REGISTRY", "Insight", "InsightContext", "RuleSpec"]
