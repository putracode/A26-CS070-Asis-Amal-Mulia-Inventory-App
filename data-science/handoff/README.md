# Kontrak berkas Data Science

Tim Data Science (DS) menyediakan tiga CSV untuk data demo dan satu JSON untuk prioritas jahit per SKU. Aplikasi web mengakses hasilnya lewat [API backend](../../docs/api-contract.md#prediksi-ds-di-backend). Dasbor Streamlit dapat membaca berkas ini langsung.

## Katalog dan transaksi

| Berkas | Satu baris mewakili | Kunci dan relasi |
| --- | --- | --- |
| [products.csv](products.csv) | Satu varian produk dan ukuran | `sku_code` unik |
| [transactions.csv](transactions.csv) | Satu nota | `transaction_code` unik |
| [transaction_items.csv](transaction_items.csv) | Satu baris barang pada nota | `item_id` unik, `transaction_code` merujuk ke nota dan `sku_code` ke produk |

Ketiga CSV memakai UTF-8, pemisah koma, dan nama kolom di baris pertama. [Kamus data](../analisis/Kamus-data.csv) menjelaskan tipe, satuan, dan contoh setiap kolom. [Skrip impor backend](../../backend/scripts/seed-ds-data.js) membaca ketiganya saat `npm run seed:ds` dijalankan.

- Pertahankan `size` sebagai teks. Gunakan `unit` dari katalog untuk membedakan potong (`pcs`) dan bungkus (`bks`).
- Hitung `total_amount` sekali per nota. Untuk omzet per SKU, jumlahkan `subtotal` pada rincian barang.
- `current_stock` sudah mencerminkan saldo akhir. Jangan kurangi lagi dengan transaksi lama.

Transaksi demo berasal dari simulasi. Lihat [sumber dan batas penggunaan data](../README.md#sumber-dan-batas-penggunaan-data) sebelum menafsirkan hasilnya.

## Hasil klasifikasi per SKU

[`model_prediksi.py`](../analisis/model_prediksi.py) menghasilkan [ds_stockout_risk_predictions.json](ds_stockout_risk_predictions.json). Model memperkirakan peluang total permintaan pembeli `UMUM` mencapai **minimal dua unit** suatu SKU selama empat minggu. Untuk menentukan prioritas jahit, DS menggabungkan peluang tersebut dengan stok dan batas minimum.

| Isi JSON | Kolom |
| --- | --- |
| Tanggal dan periode prediksi | `generated_at`, `horizon_weeks`, `period_label` |
| Model, ambang klasifikasi, dan target | `selected_model`, `probability_threshold`, `target_name`, `target_definition` |
| Evaluasi dan batas penggunaan | `metrics_holdout_2026`, `feature_engineering_summary`, `model_comparison`, `synthetic_notice`, `limitations` |
| Jumlah SKU saat berkas dibuat | `summary_counts` memuat `total_sku`, `high_risk_count`, `medium_risk_count`, dan `low_risk_count` |
| Rincian | `predictions` berisi satu objek per `sku_code` |

Contoh satu objek dalam `predictions` untuk periode 7 Desember 2026 sampai 3 Januari 2027.

```json
{
  "sku_code": "SKU-0398",
  "full_name": "Atribut (Catatan Bawah) - TOPI SD GESPER (Uk. All Size)",
  "category": "Atribut (Catatan Bawah)",
  "school_level": "SD",
  "size": "All Size",
  "unit": "bks",
  "abc_class": "Cepat",
  "current_stock": 4,
  "min_stock": 6,
  "demand_prob_4w": 0.6071,
  "predicted_high_demand_4w": true,
  "risk_level": "TINGGI",
  "recommended_action": "Prioritas jahit segera (stok tipis / peluang permintaan 4 minggu tinggi)"
}
```

`current_stock` berasal dari katalog, `min_stock` dari [hasil prakiraan AI](../analisis/bukti/stok_prediksi.csv), dan `abc_class` dari [analisis kecepatan laku](../analisis/hasil/produk_dan_stok.csv). Model menghasilkan `demand_prob_4w` antara 0 dan 1. Nilai `predicted_high_demand_4w` menjadi `true` jika peluang mencapai `probability_threshold` (0,25 pada contoh).

## Prioritas jahit dan status stok

DS dan [backend](../../backend/src/services/predictions/utils/ds-risk-predictions.js) memakai aturan berikut dari atas ke bawah. Gunakan `s = current_stock`, `m = min_stock`, dan `p = demand_prob_4w` dengan empat angka desimal.

| `risk_level` | Kondisi pertama yang terpenuhi | Tindakan |
| --- | --- | --- |
| `TINGGI` | `s <= floor(m / 2)` atau (`s <= m` dan `p >= 0.35`) atau (`s <= m + 2` dan `p >= 0.65`) | Prioritaskan jahit |
| `SEDANG` | `s <= m` atau `p >= 0.40` | Pantau dan siapkan bahan |
| `RENDAH` | Selain kondisi di atas | Stok cukup |

Contohnya, stok `SKU-0398` tersisa 4 bungkus dengan batas minimum 6. [Status stok](../../backend/src/utils/stock-status.js) adalah `MENIPIS`. Prioritas jahitnya `TINGGI` karena peluang permintaan mencapai 60,71%. Jika stok naik menjadi 9 bungkus dengan batas dan peluang yang sama, status menjadi `AMAN` dan prioritas turun ke `SEDANG`.
