# Panduan Serah-Terima Data & Usulan Skema Database (Tim A26-CS070)

Dokumen ini menjadi acuan bersama antara **Data Science**, **Full-Stack Developer**, dan **Next-Gen AI Engineer** agar struktur tabel database, nama kolom, rumus stok, dan format input/output model AI seragam saat integrasi.

**Mitra UMKM:** Toko Seragam Asis Amal Mulia Family (ITC Kebon Kelapa)  
**Sumber Data:** 100% data primer UMKM (Penjualan 2 Jan 2024 - 12 Jul 2025, Stok Gudang Agustus 2026, Daftar Harga Grosir 2026). Tidak ada data sintetis/dummy dan seluruh nama pelanggan telah disamarkan (`PG-01` s/d `PG-21`, `SEK-01` s/d `SEK-02`).

---

## 1. Peta Pembagian File di Folder `Data/Processed/`

### Untuk Tim Full-Stack (PostgreSQL / Prisma / Back-End)
| Nama File | Jumlah Baris | Kegunaan |
| :--- | :---: | :--- |
| `master_katalog_produk_seed_db.csv` | 401 | *Seed* awal tabel `products` (berisi `kode_sku`, kategori, varian, jenjang, ukuran, stok awal, batas stok minimum, harga grosir acuan) |
| `transaksi_gabungan_2024_2025_clean.csv` | 3.043 | *Seed* histori tabel `transactions` (gunakan `nominal_rp` untuk hitung omzet agar tidak terhitung ganda) |
| `rincian_item_gabungan_2024_2025_clean.csv` | 4.479 | *Seed* histori tabel `transaction_items` (untuk analitik kategori, jenjang, dan ukuran terlaris) |
| `rekomendasi_restock_prioritas.csv` | 158 | Referensi daftar SKU berstatus `KRITIS` / `MENIPIS` beserta saran jumlah *restock* |
| `data_dictionary_capstone_a26_cs070.csv` | - | Kamus lengkap nama kolom dan tipe data seluruh tabel bersih |

### Untuk Tim Next-Gen AI (FastAPI / Forecasting / Smart Insight / Chatbot)
| Nama File | Jumlah Baris | Kegunaan |
| :--- | :---: | :--- |
| `ts_mingguan_full_features.csv` | 76 | Dataset deret waktu mingguan lengkap dengan fitur musiman, *lag*, dan *rolling* |
| `ts_mingguan_train.csv` | 61 | Data latih kronologis (Feb 2024 - Apr 2025) |
| `ts_mingguan_test.csv` | 15 | Data uji kronologis (Mei - Jul 2025) beserta kolom hasil prediksi |
| `ts_mingguan_per_lini_produk.csv` | 80 | Tren permintaan mingguan per lini seragam (Atasan, Celana, Rok, Adat/Muslim, Atribut) |
| `proyeksi_4_minggu_kedepan.csv` | 4 | Hasil proyeksi 4 minggu ke depan (dapat dipakai untuk *seed* awal tabel `weekly_forecasts`) |
| `evaluasi_perbandingan_model.csv` | 8 | Ringkasan metrik MAE, RMSE, WAPE (%), dan R2 untuk 4 model |
| `kamus_fitur_forecasting_ai.csv` | 12 | Kamus fitur khusus pemodelan AI |
| `model_forecasting_transaksi.joblib` | - | Model terlatih terbaik untuk prediksi jumlah transaksi mingguan (Gradient Boosting, target `log1p`) |
| `model_forecasting_omzet.joblib` | - | Model terlatih terbaik untuk prediksi total omzet mingguan (Ridge Regression, target `log1p`) |

### Referensi Tambahan
- `stok_gudang_agustus_2026_clean.csv` (401 baris) dan `harga_grosir_2026_clean.csv` (688 baris): tabel referensi stok & harga grosir bersih (termasuk penanda `perlu_konfirmasi_umkm` dan `flag_anomali_harga`).

---

## 2. Usulan Skema Database (ERD) - 6 Tabel Inti

Rancangan ini memisahkan data master produk, riwayat mutasi stok (untuk mencegah stok minus), transaksi penjualan, dan hasil proyeksi AI agar Back-End dan AI mengakses struktur yang sama.

```mermaid
erDiagram
    users ||--o{ stock_movements : "mencatat"
    users ||--o{ transactions : "melayani"
    products ||--o{ stock_movements : "mengalami"
    products ||--o{ transaction_items : "terjual_pada"
    transactions ||--|{ transaction_items : "memiliki"

    users {
        int id PK
        string name
        string email UK
        string password_hash
        string role "OWNER | STAFF"
        datetime created_at
    }

    products {
        int id PK
        string sku_code UK "dari kode_sku"
        string category "dari kategori_produk"
        string variant_name "dari nama_varian"
        string full_name "dari nama_produk_lengkap"
        string school_level "dari jenjang_kelompok"
        string size "dari ukuran"
        string unit "pcs | bks"
        int current_stock "dari stok_awal"
        int min_stock_threshold "dari batas_stok_minimum"
        int wholesale_price "dari harga_grosir_acuan_rp"
        datetime updated_at
    }

    stock_movements {
        int id PK
        int product_id FK
        int user_id FK
        string movement_type "IN | OUT | ADJUSTMENT"
        int quantity
        int stock_before
        int stock_after
        string notes
        datetime created_at
    }

    transactions {
        int id PK
        string transaction_code UK "dari id_transaksi"
        date transaction_date "dari tanggal"
        string transaction_category "dari kategori_transaksi"
        string payment_method "Tunai | Transfer | Debit | QRIS"
        int total_amount "dari nominal_rp"
        boolean is_no_item_detail "dari is_tanpa_rincian"
        string notes
        int user_id FK "nullable untuk histori"
    }

    transaction_items {
        int id PK
        int transaction_id FK
        int product_id FK "nullable untuk item lama di luar katalog"
        string item_name "dari nama_produk_standar"
        string category "dari kategori_katalog"
        string school_level "dari jenjang_standar"
        string size "dari ukuran_tercatat"
        int quantity "default 1 untuk histori"
    }

    weekly_forecasts {
        int id PK
        date week_start "dari awal_minggu"
        date week_end "dari akhir_minggu"
        int predicted_transactions "dari prediksi_jumlah_transaksi"
        int predicted_revenue "dari prediksi_omzet_rp"
        string model_name
        string recommendation
        datetime generated_at
    }
```

### Catatan Pemetaan Penting untuk Full-Stack & AI
1. **`transactions.user_id`** dan **`transaction_items.product_id`** disarankan `nullable` karena data histori buku lama (2024-2025) mencakup produk atribut di luar daftar stok awal dan nota tanpa rincian barang.
2. Untuk transaksi baru yang diinput lewat aplikasi web nanti, setiap transaksi barang keluar wajib otomatis menulis baris ke `stock_movements` (`movement_type = 'OUT'`) dan mengurangi `products.current_stock` dalam satu transaksi database.
3. Field `products.current_stock` tidak boleh kurang dari `0` (validasi di Back-End).

---

## 3. Rumus Baku Mutasi Stok & Low-Stock Alert (Lintas Tim)

Agar angka di Web Full-Stack, Chatbot/Smart Insight AI, dan Dasbor Streamlit konsisten 100%:

- **Mutasi saldo stok:**  
  `stok_akhir = stok_awal + total_masuk - total_keluar` (wajib `>= 0`).
- **Batas stok minimum (`min_stock_threshold`):**
  - `15 pcs`: ukuran *fast-moving* (`L, M, XL, S, 7, 8, 9, 10, 13, 14, 15, 16, 28, 30`).
  - `10 pcs`: ukuran reguler lainnya.
  - `5 unit`: ukuran jumbo (`>= 37`, `L5-L10`, `XXL+`) dan atribut satuan bungkus (`bks`).
- **Status peringatan (`alert_status`):**
  - `KRITIS`: `current_stock <= 5` ATAU `current_stock <= 0.5 * min_stock_threshold`.
  - `MENIPIS`: `5 < current_stock <= min_stock_threshold`.
  - `AMAN`: `current_stock > min_stock_threshold`.
- **Saran jumlah restock (`recommended_restock_qty`):**  
  `max(5, (2 * min_stock_threshold) - current_stock)` untuk SKU berstatus `KRITIS` atau `MENIPIS`.

---

## 4. Panduan Memuat Model `.joblib` untuk Tim AI (FastAPI)

Kedua file `.joblib` menyimpan dictionary Python dengan key `model`, `nama_model`, `fitur`, dan `transform_target` (`"log1p"`). Contoh pemakaian di FastAPI:

```python
import joblib
import numpy as np
import pandas as pd

bundle = joblib.load("model_forecasting_transaksi.joblib")
model = bundle["model"]
fitur_wajib = bundle["fitur"]

# df_input berisi 1 baris (atau lebih) dengan kolom sesuai daftar fitur_wajib
pred_log = model.predict(df_input[fitur_wajib])
pred_asli = np.clip(np.expm1(pred_log), 0, None)
```

### Contoh Kontrak Response JSON Endpoint `/forecast` (AI -> Back-End)
```json
{
  "model_transactions": "Gradient Boosting Regressor (Log)",
  "model_revenue": "Ridge Regression (Log)",
  "forecasts": [
    {
      "week_start": "2025-07-14",
      "week_end": "2025-07-20",
      "predicted_transactions": 217,
      "predicted_revenue": 93864000,
      "recommendation": "Jaga stok Atribut, Pramuka & Pangsi (fase kelengkapan murid baru)"
    }
  ]
}
```

---

## 5. Pengingat Privasi & Etika Data
- Dilarang menampilkan nama asli atau kontak pelanggan UMKM di database publik, screenshot, dasbor, maupun video demo. Gunakan kode anonim (`PG-xx`, `SEK-xx`) sesuai data yang sudah dibersihkan.
- File model `.joblib` yang diunggah ke Google Drive tim perlu diberi akses *view/download* ke `capstone@student.devacademy.id` untuk tautan di `README.md` repositori akhir.
