"""Smart Insight: rule-based insight engine + Natural Language Generation.

Menerima agregat penjualan dan stok dari backend, menjalankan aturan bisnis
(threshold), lalu menyusun kalimat insight dan ringkasan berbahasa Indonesia.
Modul ini tidak melatih model; aturan stok memakai hasil modul forecasting.
"""
