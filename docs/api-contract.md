# API Contract & Integration Schema - Asis Amal Mulia Inventory App

| Tim | Tanggung jawab | Acuan |
| --- | --- | --- |
| Data Science (DS) | Menyiapkan data demo dan hasil klasifikasi permintaan empat minggu per SKU | [Kontrak CSV dan JSON](../data-science/handoff/README.md) |
| Full-Stack Web | Express mengelola PostgreSQL, autentikasi, dan respons API. React menampilkan hasilnya di dasbor. | [OpenAPI backend](../backend/src/docs/openapi.js) dan [integrasi dasbor](#prediksi-ds-di-backend) |
| Next-Gen AI | FastAPI menyediakan prakiraan penjualan, rekomendasi stok, Smart Insight, dan chatbot | [Layanan AI](../ai-service/README.md) dan [OpenAPI FastAPI lokal](http://localhost:8000/docs) |

## Kontrak backend (OpenAPI / Swagger)

Kontrak REST API backend didaftarkan sebagai OpenAPI 3.0 di [`backend/src/docs/openapi.js`](../backend/src/docs/openapi.js) dan dapat dibaca langsung:

- Swagger UI: <http://localhost:3000/docs>
- Dokumen OpenAPI JSON: <http://localhost:3000/openapi.json>

Ketentuan autentikasi dan hak akses:

- Login: `POST /authentications` dengan `email` dan `password`; response berisi `accessToken`, `refreshToken`, dan `user`.
- Tidak ada pendaftaran mandiri. Pendaftaran akun hanya melalui `POST /users` oleh super admin (role `owner`).
- Satu akun super admin dapat mendaftarkan akun `staff` (karyawan) atau `owner` lain sesuai kebutuhan lewat `POST /users`; daftar, ubah, dan hapus akun juga khusus super admin.
- Role `staff` tidak dapat mengakses `/users` (403) maupun menghapus produk.

Untuk endpoint yang memerlukan login, kirim `Authorization: Bearer <accessToken>`. Token yang hilang, kedaluwarsa, atau tidak valid menghasilkan HTTP `401`.

[Respons Express](../backend/src/utils/response.js) memuat `code` (kode HTTP), `status` (`success` atau `failed`), `message`, dan `data`. Beberapa endpoint juga menyertakan `meta`, misalnya untuk paginasi.

## Prediksi DS di backend

Express menyediakan dua endpoint untuk `owner` dan `staff` yang sudah login. Keduanya membaca [hasil klasifikasi DS](../data-science/handoff/README.md#hasil-klasifikasi-per-sku). Membuka dasbor atau mengganti tanggal tidak menjalankan ulang model DS.

| Endpoint Express | Bagian respons yang memuat hasil DS |
| --- | --- |
| `GET /insights` | `data.dsModelPrediction` berisi metadata dan evaluasi model, `summary_counts`, serta `top_priority_skus`. [Dasbor React](../frontend/src/components/AnalysisSection.jsx) memakainya untuk kartu prioritas jahit. |
| `GET /ds-predictions` | `data` berisi ringkasan yang sama. Hanya endpoint ini yang menyertakan daftar `predictions` untuk melihat rincian per SKU. |

Di `GET /insights`, Express juga menyusun `summary`, `topProducts`, `monthlyTrend`, `paymentMethods`, dan `customerTypes` dari PostgreSQL. [Smart Insight](#smart-insight-ai-service) bersifat opsional.

### Stok dan urutan prioritas

[Backend](../backend/src/services/predictions/repositories/prediction-repository.js) mencocokkan setiap `sku_code` dalam JSON dengan tabel `products`. Untuk SKU yang cocok, backend memakai identitas produk dan stok terkini dari PostgreSQL. SKU yang tidak ditemukan tetap memakai nilai dari JSON. Produk baru yang belum ada di JSON belum mendapat prediksi.

Jika tabel `forecasts` masih kosong dan `products.min_stock` masih bernilai awal `1`, backend memakai `min_stock` dari JSON jika tersedia. Setelah ada hasil prakiraan, backend memakai batas minimum dari PostgreSQL.

Peluang permintaan dan periode tetap mengikuti berkas DS. Backend menghitung ulang `risk_level` dan `recommended_action` dengan [aturan prioritas jahit](../data-science/handoff/README.md#prioritas-jahit-dan-status-stok). Urutannya `TINGGI`, `SEDANG`, lalu `RENDAH`. Untuk tingkat yang sama, peluang terbesar tampil lebih dulu, lalu `sku_code` secara menaik.

### Filter dan ringkasan

| Parameter opsional | Berlaku pada | Pengaruh |
| --- | --- | --- |
| `schoolLevel` atau `jenjang` | Kedua endpoint | Mencocokkan sebagian nama jenjang tanpa membedakan huruf besar dan kecil. `SD` juga mencakup `Pramuka / SD`. |
| `riskLevel` | `GET /ds-predictions` | Menyaring `predictions` berdasarkan `TINGGI`, `SEDANG`, atau `RENDAH` tanpa membedakan huruf besar dan kecil. |
| `limit` | `GET /ds-predictions` | Membatasi jumlah baris `predictions` (1–500). Tanpa parameter ini, semua baris yang cocok dikembalikan. |
| `startDate`, `endDate` | `GET /insights` | Menentukan periode transaksi dan Smart Insight dalam format `YYYY-MM-DD`. Periode DS tetap mengikuti `period_label`. |
| `withSmartInsight`, `narrativeMode` | `GET /insights` | Mengatur [narasi AI](#smart-insight-ai-service) secara terpisah dari prediksi DS. |

Backend menghitung `summary_counts` dan memilih maksimal 12 `top_priority_skus` setelah menyaring jenjang. Filter `riskLevel` dan `limit` hanya memengaruhi `predictions`.

Contoh permintaan dengan stok awal data demo dan periode prediksi 7 Desember 2026 sampai 3 Januari 2027.

```http
GET /ds-predictions?schoolLevel=SD&riskLevel=TINGGI&limit=1
Authorization: Bearer <accessToken>
```

Hasilnya memuat satu baris `data.predictions` untuk `SKU-0398` dan 12 baris `data.top_priority_skus`. Objek `data.summary_counts` tetap mencakup seluruh 115 SKU yang cocok dengan jenjang SD.

```json
{
  "total_sku": 115,
  "high_risk_count": 2,
  "medium_risk_count": 5,
  "low_risk_count": 108
}
```

### Jika berkas DS tidak tersedia

Saat dijalankan dari `backend/`, [pembaca JSON](../backend/src/services/predictions/utils/ds-risk-predictions.js) mencari `../data-science/handoff/ds_stockout_risk_predictions.json`. Jika tidak ditemukan, backend juga memeriksa lokasi berkas relatif terhadap modul. Jika `DS_RISK_PREDICTIONS_PATH` diisi, backend hanya memeriksa lokasi tersebut.

Jika berkas hilang, JSON gagal dibaca, atau `predictions` bukan array, `GET /insights` tetap mengembalikan data dasbor dengan `data.dsModelPrediction = null`. Kartu DS tidak tampil. `GET /ds-predictions` mengembalikan HTTP `200` dengan respons berikut.

```json
{
  "code": 200,
  "status": "success",
  "message": "Hasil prediksi model Data Science belum tersedia",
  "data": null
}
```

Jika berkas tersedia tetapi tidak ada SKU yang cocok, `data.predictions` berupa `[]`. Kesalahan internal saat membaca stok dapat menghasilkan HTTP `500`.

## Prakiraan stok (AI Service)

Saat menerima `POST /forecasts/generate` (alias `POST /predictions/generate`), Express mengirim `products`, `weekly_history`, `sku_weekly_sales`, `weeks_ahead`, dan `start_date` ke [`POST /forecast` di FastAPI](../ai-service/forecasting/app.py). [Hasil prakiraan](../ai-service/forecasting/service.py) mencakup `forecasts` dan `sku_recommendations`. Express menyimpan hasilnya dan memperbarui `min_stock` serta `order_up_to` di PostgreSQL. Berkas klasifikasi DS tetap sama.

## Smart Insight (AI Service)

Jika `withSmartInsight=true`, [Express](../backend/src/services/predictions/controllers/prediction-controller.js) meminta narasi AI dan menambahkan `data.smartInsight` serta `data.smartInsightError` ke respons `GET /insights`.

- [`POST /insight/summary`](../ai-service/smart_insight/schemas.py) menerima periode, agregat penjualan, stok, hasil prakiraan terakhir jika tersedia, dan opsi narasi. FastAPI mengembalikan ringkasan, bagian analisis (`sections`), metrik, serta metadata. Jika input tidak sesuai skema, FastAPI mengembalikan HTTP `422`.
- [`GET /insight/rules`](../ai-service/smart_insight/app.py) menampilkan bagian analisis, daftar aturan, dan [ambang yang aktif](../ai-service/smart_insight/config.py).
- `narrativeMode` menggunakan `template` secara bawaan. Jika mode `llm` gagal menghasilkan narasi, layanan memakai templat dan menandai `summary.fallback_used = true`.
- Jika permintaan Smart Insight gagal, Express mengisi `data.smartInsight = null` dan menjelaskan penyebabnya di `data.smartInsightError`. Ketersediaan prediksi DS tetap bergantung pada berkasnya sendiri.
