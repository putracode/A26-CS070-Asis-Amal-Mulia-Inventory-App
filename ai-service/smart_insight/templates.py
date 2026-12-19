"""Kalimat Bahasa Indonesia untuk setiap jenis insight.

Aturan hanya memilih kunci template dan mengisi nilainya; susunan kalimat
dikelola di sini agar bisa diubah tanpa menyentuh logika aturan.
"""

from __future__ import annotations

# kunci -> (judul kartu, pesan). Placeholder diisi dengan str.format(**nilai).
TEMPLATES: dict[str, tuple[str, str]] = {
    "empty": (
        "Belum ada penjualan",
        "Belum ada transaksi yang tercatat pada {period}.",
    ),
    "sales_trend.up": (
        "Penjualan naik",
        "Omzet naik {pct} dari periode sebelumnya, dari {previous} menjadi {current}.",
    ),
    "sales_trend.down": (
        "Penjualan turun",
        "Omzet turun {pct} dari periode sebelumnya, dari {previous} menjadi {current}.",
    ),
    "sales_trend.flat": (
        "Penjualan stabil",
        "Omzet {current}, tidak jauh berbeda dari periode sebelumnya ({change}).",
    ),
    "peak_month": (
        "Bulan paling ramai",
        "Penjualan paling ramai pada {month} ({amount}), {times} rata-rata bulanan.",
    ),
    "peak_month.second": (
        "",
        " Puncak berikutnya ada di {month} ({amount}).",
    ),
    "peak_month.low": (
        "",
        " Bulan paling sepi {low_month} ({low_amount}).",
    ),
    "peak_month.partial": (
        "",
        " Angka {month} belum lengkap karena bulannya belum selesai.",
    ),
    "top_product": (
        "Produk terlaris",
        "{name} paling banyak dibeli: {qty} {unit}, atau {share} dari semua barang terjual.{others}",
    ),
    "top_product.others": (
        "",
        " Menyusul {names}.",
    ),
    "rising_product": (
        "Makin dicari",
        "{name} terjual {qty} {unit}, naik {pct} dari periode sebelumnya ({previous} {unit}).",
    ),
    "rising_product.multiple": (
        "Makin dicari",
        "Penjualan {name} naik {times}, dari {previous} menjadi {qty} {unit}.",
    ),
    "rising_product.new": (
        "Mulai dicari",
        "{name} mulai laku dengan {qty} {unit} terjual, padahal sebelumnya belum ada yang membeli.",
    ),
    "level_share": (
        "Jenjang paling banyak",
        "Seragam {level} paling banyak terjual, yaitu {qty} unit ({share} dari semua penjualan).",
    ),
    "level_shift": (
        "Porsi jenjang berubah",
        "Porsi penjualan {level} {direction} {pp} poin dan sekarang menjadi {share}.",
    ),
    "payment_mix": (
        "Cara bayar",
        "Sebagian besar pembeli bayar {top} ({share} nota), sedangkan yang non-tunai {noncash}.",
    ),
    "customer_mix": (
        "Pembeli umum vs mitra",
        "Pembeli umum membeli {umum_share} barang dari {umum_nota} nota, sedangkan mitra/sekolah {mitra_share} "
        "hanya dari {mitra_nota} nota, rata-rata {per_order} unit sekali pesan.",
    ),
    "customer_mix.umum_only": (
        "Pembeli umum",
        "Semua barang pada periode ini dibeli oleh pembeli umum; belum ada pesanan mitra atau sekolah.",
    ),
    "customer_mix.shift": (
        "",
        " Porsi mitra {direction} {pp} poin dari periode sebelumnya.",
    ),
    "payment_shift": (
        "Pembayaran non-tunai",
        "Pembayaran non-tunai {direction} {pp} poin dan sekarang dipakai di {share} nota.",
    ),
    "stock_critical": (
        "Stok kritis",
        "Stok {name} tinggal {stock} {unit}, jauh di bawah minimum {min_stock} {unit}.{eta}",
    ),
    "stock_critical.eta": (
        "",
        " Dengan penjualan seperti sekarang, kira-kira habis dalam {days} hari.",
    ),
    "stock_critical.empty": (
        "Stok habis",
        "Stok {name} sudah habis, padahal minimal perlu ada {min_stock} {unit}.",
    ),
    "low_stock": (
        "Stok menipis",
        "{count} barang stoknya sudah di bawah minimum, di antaranya {names}.",
    ),
    "dead_stock": (
        "Barang tidak laku",
        "{count} barang belum terjual lagi selama lebih dari {days} hari, misalnya {names}.",
    ),
    "overstock": (
        "Stok berlebih",
        "{count} barang stoknya lebih dari {ratio} kali kebutuhan sebulan, misalnya {names}.",
    ),
    "forecast_outlook": (
        "Perkiraan {weeks} minggu ke depan",
        "Dalam {weeks_text} ({period}), pembeli umum diperkirakan membeli sekitar {units} unit "
        "dengan omzet kurang lebih {revenue}.{phase}",
    ),
    "forecast_outlook.phase": (
        "",
        " Periode ini bertepatan dengan {phase}.",
    ),
    "season.upcoming": (
        "Tahun ajaran baru sebentar lagi",
        "Sekolah mulai {date}, sekitar {weeks} minggu lagi. Ini saat yang tepat untuk menambah stok ukuran yang paling laris.",
    ),
    "season.active": (
        "Musim tahun ajaran baru",
        "Sekarang sedang musim tahun ajaran baru (sekolah mulai {date}). Cek stok setiap hari agar tidak kehabisan.",
    ),
    "action.restock": (
        "",
        "Pesan minimal {qty} {unit}",
    ),
}

# Kalimat ringkasan (narasi template). {period} sudah berupa frasa, mis. "setahun terakhir".
SUMMARY_TEMPLATES: dict[str, str] = {
    "trend.up": "{period}, omzet toko naik {pct} menjadi {revenue} dari {transactions} nota.",
    "trend.down": "{period}, omzet toko turun {pct} menjadi {revenue} dari {transactions} nota.",
    "trend.flat": "{period}, omzet toko {revenue} dari {transactions} nota, tidak jauh berbeda dari periode sebelumnya.",
    "trend.none": "{period}, omzet toko {revenue} dari {transactions} nota.",
    "top": "Barang yang paling laris adalah {name}, terjual {qty} {unit}.",
    "attention": "Yang perlu segera diperhatikan: {message}",
    "outlook": "Untuk {weeks_text}, penjualan ke pembeli umum diperkirakan sekitar {units} unit dengan omzet kurang lebih {revenue}.",
    "season": "{message}",
    "empty": "Belum ada penjualan {period}, jadi belum ada yang bisa disimpulkan.",
}


def render(key: str, **values: object) -> tuple[str, str]:
    """Kembalikan (judul, pesan) untuk kunci template yang diisi nilai."""
    title, message = TEMPLATES[key]
    return title.format(**values), message.format(**values)


def render_summary(key: str, **values: object) -> str:
    return SUMMARY_TEMPLATES[key].format(**values)
