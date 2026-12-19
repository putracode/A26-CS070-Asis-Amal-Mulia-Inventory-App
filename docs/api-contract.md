# API Contract & Integration Schema - Asis Amal Mulia Inventory App

Dokumen ini merupakan **kontrak resmi pertukaran data (JSON Request/Response, Endpoint, Kode Error, dan Aturan Fallback)** antara 3 *learning path* Tim **A26-CS070** (*Capstone Asah 2026*):

1. **Data Science (DS)** — menyediakan dataset handoff (`data-science/handoff/products.csv`, `transactions.csv`, `transaction_items.csv`) serta hasil model klasifikasi risiko stok 4 minggu ke depan (`data-science/handoff/ds_stockout_risk_predictions.json`).
2. **Full-Stack Web (Backend Express + Frontend React)** — mengekspos REST API terautentikasi JWT, menyinkronkan prediksi model DS dengan stok aktual PostgreSQL secara *real-time*, serta menampilkannya pada halaman `/dasbor` (`AnalysisSection.jsx`).
3. **AI / Gen AI Service (FastAPI)** — menyediakan peramalan agregat mingguan (`POST /forecast`), ringkasan Smart Insight (`POST /insight/summary`), chatbot inventaris (`POST /chatbot`), dan chatbot publik RAG (`POST /chatbot/public`).

## Kontrak backend (OpenAPI / Swagger)

Kontrak REST API backend didaftarkan sebagai OpenAPI 3.0 di `backend/src/docs/openapi.js` dan dapat dibaca langsung:

- Swagger UI: <http://localhost:3000/docs>
- Dokumen OpenAPI JSON: <http://localhost:3000/openapi.json>

Ketentuan autentikasi dan hak akses:

- Login: `POST /authentications` dengan `email` dan `password`; response berisi `accessToken`, `refreshToken`, dan `user`.
- Tidak ada pendaftaran mandiri. Pendaftaran akun hanya melalui `POST /users` oleh super admin (role `owner`).
- Satu akun super admin dapat mendaftarkan akun `staff` (karyawan) atau `owner` lain sesuai kebutuhan lewat `POST /users`; daftar, ubah, dan hapus akun juga khusus super admin.
- Role `staff` tidak dapat mengakses `/users` (403) maupun menghapus produk.

---

## 1. Format Respons Standar Backend Express

Seluruh endpoint REST Backend Express menggunakan amplop JSON seragam:

```json
{
  "code": 200,
  "status": "success",
  "message": "Pesan deskriptif dalam bahasa Indonesia",
  "data": {},
  "meta": {}
}
```

- `meta` bersifat opsional (digunakan pada endpoint paginasi/ringkasan seperti `GET /transactions`).
- Autentikasi menggunakan header `Authorization: Bearer <accessToken>` (JWT). Permintaan tanpa token valid mengembalikan HTTP `401`.

---

## 2. Integrasi Model Klasifikasi Risiko Stok Data Science

### 2.1 Artefak Handoff DS

Backend membaca file hasil model klasifikasi **Risiko Permintaan Aktif & Prioritas Jahit 4 Minggu ke Depan per SKU** dari urutan lokasi berikut:

1. Override environment variable `DS_RISK_PREDICTIONS_PATH` (jika diisi; digunakan untuk pengujian otomatis atau penempatan kustom).
2. `path.resolve(process.cwd(), "../data-science/handoff/ds_stockout_risk_predictions.json")` (aktif pada lokal maupun Docker `backend/Dockerfile` yang menyalin `data-science/handoff` ke `/app/data-science/handoff`).
3. Fallback relatif terhadap modul (`../../../../../data-science/handoff/ds_stockout_risk_predictions.json`).

**Aturan Fallback:** Jika file JSON belum tersedia atau tidak valid, backend mengembalikan `null` secara aman (tanpa error 500) sehingga `GET /insights` tetap beroperasi normal dengan `data.dsModelPrediction = null` dan `GET /ds-predictions` mengembalikan HTTP `200` dengan `data: null`.

### 2.2 Pengayaan Stok Aktual PostgreSQL & Aturan Risiko Bersama

Setiap kali endpoint dipanggil, backend mengambil data live dari tabel `products` (`sku_code`, `current_stock`, `min_stock`, `unit`, `full_name`, `school_level`, `category`, `size`), menggabungkannya berdasarkan `sku_code` (fallback ke field JSON bila SKU tidak ditemukan di database), lalu menghitung ulang `risk_level` dan `recommended_action` secara dinamis dengan aturan yang **identik** antara `data-science/analisis/model_prediksi.py` dan Backend Express:

Dengan `p = Number(demand_prob_4w || 0)`:

- **`TINGGI`**:
  `(current_stock <= Math.floor(min_stock / 2)) || (current_stock <= min_stock && p >= 0.35) || (p >= 0.65 && current_stock <= min_stock + 2)`
  - `recommended_action`: `"Prioritas jahit segera (stok tipis / peluang permintaan 4 minggu tinggi)"`
- **`SEDANG`**:
  Bukan `TINGGI` dan `(current_stock <= min_stock || p >= 0.40)`
  - `recommended_action`: `"Pantau & siapkan bahan jahit 4 minggu ke depan"`
- **`RENDAH`**:
  Selain kondisi di atas.
  - `recommended_action`: `"Stok mencukupi; belum perlu dijahit"`

Urutan prioritas standar: `TINGGI` → `SEDANG` → `RENDAH`, kemudian `demand_prob_4w` menurun, lalu `sku_code` menaik.

---

### 2.3 `GET /insights` (dengan `data.dsModelPrediction`)

Mengambil agregat insight bisnis untuk `/dasbor` (`AnalysisSection.jsx`) sekaligus menyematkan hasil prediksi risiko stok DS pada `data.dsModelPrediction` dalam satu panggilan jaringan.

- **Auth**: Wajib (`Authorization: Bearer <accessToken>`).
- **Query Parameters**:
  - `startDate` (`YYYY-MM-DD`, opsional)
  - `endDate` (`YYYY-MM-DD`, opsional)
  - `schoolLevel` / `jenjang` (opsional, mis. `SD`, `SMP`, `SMA`, `Pramuka`; dicocokkan *case-insensitive* substring seperti `ILIKE %schoolLevel%`, sehingga nilai gabungan seperti `Pramuka / SD` ikut tercakup)
  - `withSmartInsight` (`"true"`, opsional)
  - `narrativeMode` (`"template"` | `"llm"`, opsional)

- **Response `200 OK` (ringkasan struktur `data`)**:

```json
{
  "code": 200,
  "status": "success",
  "message": "Insight bisnis berhasil diambil",
  "data": {
    "summary": {
      "total_skus": 401,
      "total_stock": 9500,
      "kritis_count": 12,
      "menipis_count": 28,
      "total_transactions": 15000,
      "total_revenue": 2500000000,
      "last_forecast_at": "2026-12-07T00:00:00.000Z"
    },
    "topProducts": [],
    "monthlyTrend": [],
    "paymentMethods": [],
    "customerTypes": [],
    "dsModelPrediction": {
      "generated_at": "2026-12-07",
      "horizon_weeks": 4,
      "period_label": "7 Des 2026 – 3 Jan 2027",
      "selected_model": "Logistic Regression",
      "probability_threshold": 0.25,
      "target_name": "prioritas_jahit_4m",
      "target_definition": "Permintaan kumulatif pembeli umum (UMUM) 4 minggu ke depan >= 2 unit per SKU (prevalensi positif: 16,7% pada latih 2024–2025, 17,7% pada validasi 2025, dan 17,9% pada uji holdout 2026).",
      "synthetic_notice": "Prediksi dilatih pada data transaksi simulasi terkalibrasi (2023–2025) dan diuji pada holdout 2026; tetap konfirmasi stok fisik gudang sebelum menjahit.",
      "metrics_holdout_2026": {
        "f1": 0.5685,
        "precision": 0.502,
        "recall": 0.6553,
        "pr_auc": 0.621,
        "roc_auc": 0.8412,
        "baseline_no_fe_f1": 0.3946,
        "baseline_no_fe_pr_auc": 0.3888,
        "baseline_no_fe_roc_auc": 0.7132,
        "f1_gain_from_fe": 0.1739,
        "pr_auc_gain_from_fe": 0.2322,
        "roc_auc_gain_from_fe": 0.128
      },
      "feature_engineering_summary": [
        {
          "feature_group": "Kalender Siklikal Mingguan",
          "description": "Transformasi sinus & kosinus minggu dalam tahun (sin_week, cos_week) pada titik tengah horizon 4 minggu [t..t+3]."
        }
      ],
      "model_comparison": [
        {
          "model": "Logistic Regression",
          "feature_set": "Dengan Feature Engineering DS",
          "val_f1": 0.6012,
          "test_f1": 0.5685,
          "test_precision": 0.502,
          "test_recall": 0.6553,
          "test_pr_auc": 0.621,
          "test_roc_auc": 0.8412
        }
      ],
      "limitations": [
        "Model dilatih pada data transaksi simulasi terkalibrasi (2023–2025) dan diuji pada holdout 2026; hasil belum mewakili performa transaksi kasir nyata sebelum UAT toko."
      ],
      "summary_counts": {
        "total_sku": 401,
        "high_risk_count": 4,
        "medium_risk_count": 18,
        "low_risk_count": 379
      },
      "top_priority_skus": [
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
      ]
    }
  }
}
```

- `top_priority_skus` berisi maksimal **12 SKU** prioritas teratas setelah filter `schoolLevel`.
- `summary_counts` dihitung ulang untuk himpunan SKU yang lolos filter `schoolLevel`.
- Field `unit` selalu mengikuti satuan asli tiap SKU (`pcs` atau `bks`).

---

### 2.4 `GET /ds-predictions`

Endpoint khusus untuk mengakses hasil prediksi klasifikasi risiko stok model Data Science secara lengkap (dengan pengayaan stok live PostgreSQL serta dukungan filter `schoolLevel`, `riskLevel`, dan `limit`).

- **Auth**: Wajib (`Authorization: Bearer <accessToken>`).
- **Query Parameters**:
  - `schoolLevel` / `jenjang` (opsional): filter jenjang (mis. `SD`, `SMP`, `SMA`, `Pramuka`).
  - `riskLevel` (opsional): filter tingkat risiko (`TINGGI`, `SEDANG`, `RENDAH`, *case-insensitive*).
  - `limit` (opsional): batas jumlah baris pada array `data.predictions` (`1` s.d. `500`). Jika tidak diisi, seluruh SKU yang cocok dikembalikan.

- **Response `200 OK` (saat artefak tersedia)**:
  Struktur `data` identik dengan `dsModelPrediction` pada `GET /insights`, ditambah properti `predictions` (array SKU hasil filter `schoolLevel`, `riskLevel`, dan `limit`):

```json
{
  "code": 200,
  "status": "success",
  "message": "Hasil prediksi risiko stok model Data Science berhasil diambil",
  "data": {
    "generated_at": "2026-12-07",
    "horizon_weeks": 4,
    "period_label": "7 Des 2026 – 3 Jan 2027",
    "selected_model": "Logistic Regression",
    "probability_threshold": 0.25,
    "target_name": "prioritas_jahit_4m",
    "target_definition": "...",
    "synthetic_notice": "...",
    "metrics_holdout_2026": {},
    "feature_engineering_summary": [],
    "model_comparison": [],
    "limitations": [],
    "summary_counts": {
      "total_sku": 120,
      "high_risk_count": 18,
      "medium_risk_count": 32,
      "low_risk_count": 70
    },
    "top_priority_skus": [],
    "predictions": []
  }
}
```

- **Response `200 OK` (saat artefak JSON belum tersedia)**:

```json
{
  "code": 200,
  "status": "success",
  "message": "Hasil prediksi model Data Science belum tersedia",
  "data": null
}
```

- **Kode Error**:
  - `401 Unauthorized`: token autentikasi tidak ada, tidak valid, atau kedaluwarsa.
  - `500 Internal Server Error`: kesalahan tak terduga pada koneksi database.
