"""Fungsi hitung murni untuk Smart Insight (tanpa I/O, mudah diuji)."""

from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

MONTHS_ID = (
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
)
MONTHS_ID_SHORT = ("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")


def change_pct(current: float, previous: float | None) -> float | None:
    """Persentase perubahan current terhadap previous; None jika previous kosong/nol."""
    if previous is None or previous <= 0:
        return None
    return (current - previous) / previous * 100.0


def share_pct(part: float, total: float) -> float:
    """Porsi part terhadap total dalam persen; 0 jika total nol."""
    if total <= 0:
        return 0.0
    return part / total * 100.0


def share_delta_pp(cur_part: float, cur_total: float, prev_part: float, prev_total: float) -> float | None:
    """Selisih porsi (poin persen) antara periode ini dan pembanding; None jika pembanding kosong."""
    if prev_total <= 0 or cur_total <= 0:
        return None
    return share_pct(cur_part, cur_total) - share_pct(prev_part, prev_total)


def days_left(stock: float, daily_rate: float) -> float | None:
    """Perkiraan hari sampai stok habis; None jika tidak ada laju penjualan."""
    if daily_rate <= 0:
        return None
    return max(0.0, stock / daily_rate)


def period_days(start: date, end: date) -> int:
    """Jumlah hari inklusif dalam periode."""
    return (end - start).days + 1


def _group_thousands(value: int) -> str:
    return f"{value:,}".replace(",", ".")


def format_number(value: float) -> str:
    """1284 -> '1.284' (pemisah ribuan gaya Indonesia)."""
    return _group_thousands(int(round(value)))


def format_rupiah(value: float) -> str:
    """1250000 -> 'Rp 1.250.000'."""
    return f"Rp {_group_thousands(int(round(value)))}"


def format_pct(value: float, signed: bool = False) -> str:
    """32.04 -> '32%'; 4.25 -> '4,3%'. Satu desimal hanya untuk nilai < 10."""
    magnitude = abs(value)
    text = f"{magnitude:.1f}".replace(".", ",") if magnitude < 10 else f"{magnitude:.0f}"
    if text.endswith(",0"):
        text = text[:-2]
    if signed:
        sign = "+" if value > 0 else ("−" if value < 0 else "")
        return f"{sign}{text}%"
    return f"{'−' if value < 0 else ''}{text}%"


def format_month(month_key: str) -> str:
    """'2025-06' -> 'Juni 2025'."""
    year, month = month_key.split("-")
    return f"{MONTHS_ID[int(month) - 1]} {year}"


def format_date(value: date) -> str:
    """date(2025, 7, 12) -> '12 Jul 2025'."""
    return f"{value.day} {MONTHS_ID_SHORT[value.month - 1]} {value.year}"


def format_period(start: date, end: date) -> str:
    """Label periode singkat, misalnya '13 Jun – 12 Jul 2025'."""
    if start == end:
        return format_date(start)
    if start.year == end.year:
        return f"{start.day} {MONTHS_ID_SHORT[start.month - 1]} – {format_date(end)}"
    return f"{format_date(start)} – {format_date(end)}"


def join_names(names: list[str]) -> str:
    """['A', 'B', 'C'] -> 'A, B, dan C'."""
    names = [n for n in names if n]
    if not names:
        return ""
    if len(names) == 1:
        return names[0]
    if len(names) == 2:
        return f"{names[0]} dan {names[1]}"
    return f"{', '.join(names[:-1])}, dan {names[-1]}"


def format_rupiah_short(value: float) -> str:
    """Rupiah yang mudah dibaca: 746855500 -> 'Rp 746,9 juta'; di bawah 1 juta tetap lengkap."""
    for size, word in ((1_000_000_000, "miliar"), (1_000_000, "juta")):
        if abs(value) >= size:
            short = Decimal(str(value)) / size
            text = f"{short.quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)}".replace(".", ",").removesuffix(",0")
            return f"Rp {text} {word}"
    return format_rupiah(value)


def describe_period(start: date, end: date, as_of: date | None = None) -> str:
    """Periode dalam bahasa sehari-hari: 'sebulan terakhir', 'setahun terakhir', atau rentang tanggal."""
    if as_of is not None and end == as_of:
        days = (end - start).days + 1
        for low, high, label in (
            (6, 8, "seminggu terakhir"),
            (28, 31, "sebulan terakhir"),
            (89, 92, "3 bulan terakhir"),
            (180, 184, "6 bulan terakhir"),
            (364, 367, "setahun terakhir"),
        ):
            if low <= days <= high:
                return label
        return f"{days} hari terakhir"
    return f"pada {format_period(start, end)}"


def format_times(ratio: float) -> str:
    """28.5 -> 'hampir 29 kali lipat'; 3.0 -> '3 kali lipat'; 3.4 -> 'lebih dari 3 kali lipat'."""
    whole = int(ratio)
    frac = ratio - whole
    if frac >= 0.75:
        return f"hampir {whole + 1} kali lipat"
    if frac >= 0.25:
        return f"lebih dari {whole} kali lipat"
    return f"{whole} kali lipat"
