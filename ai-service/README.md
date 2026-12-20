# AI Service (Forecasting, Smart Insight, & Chatbot) - Asis Amal Mulia Inventory App

> **Learning Path:** Next-Gen AI Engineer  
> **Program:** Capstone Asah 2026 (Led by Dicoding, Supported by GoTo) - **ID Tim:** `A26-CS070`

Layanan kecerdasan buatan berbasis **FastAPI** untuk **Toko Seragam Asis Amal Mulia Family** yang mencakup:
1. **Sales Forecasting (`ai-service/forecasting/`)**: Prediksi mingguan unit terjual pembeli umum, jumlah transaksi, dan omzet pembeli umum, plus **stok minimum & saran pesan per SKU**.
2. **Smart Insight (`ai-service/smart_insight/`)**: Aturan berbasis threshold + narasi Bahasa Indonesia yang menerjemahkan angka grafik dashboard (tren, jenjang, produk terlaris, stok, metode pembayaran) menjadi ringkasan dan kartu insight. Memakai hasil forecasting yang sudah disimpan backend, bukan memanggil model sendiri.
3. **Asisten AI / Chatbot (`ai-service/chatbot/`)**: Chatbot berbasis **Gemini API + LangGraph** yang terhubung langsung ke backend inventaris.
4. **Chatbot Publik / RAG (`ai-service/public_chatbot/`)**: Chatbot landing page untuk pembeli. Menjawab jam buka, lokasi, katalog harga, ukuran, grosir, dan bordir dari basis pengetahuan toko, serta menolak pertanyaan di luar topik.

Versi demo berjalan online di VPS tim (lihat [bagian 11](#11-deploy)).

**Berkas model terlatih:** [Google Drive – Model AI A26-CS070](https://drive.google.com/drive/folders/16Py7ImArkU1nZw3uddJhyIToUc4upGE_?usp=sharing). Rincian berkasnya ada di [bagian 6](#6-cara-menjalankan).

### Latar Belakang Masalah & Pengguna Sasaran

- **Pengguna sasaran:** pemilik toko (**Ibu Iis**) untuk menentukan prioritas jahit konveksi dan memantau kinerja penjualan, **staf/kasir** Toko Seragam Asis Amal Mulia Family untuk memeriksa stok per ukuran serta melayani transaksi harian, dan **pembeli umum** yang mengakses halaman depan aplikasi.
- **Kondisi sebelum solusi:** pencatatan buku kasir manual umumnya hanya menulis total nota tanpa melacak saldo stok per ukuran sehingga pemeriksaan fisik satu ukuran di antara 401 varian membutuhkan sekitar 10 menit; batas stok minimum masih memakai patokan statis 5/10/15 unit tanpa mengikuti lonjakan musim tahun ajaran baru (Mei–Juli); rekap produk terlaris maupun tren penjualan harus dihitung manual; serta pertanyaan berulang pembeli (jam buka, lokasi, katalog harga, ukuran, grosir, dan bordir) dijawab satu per satu melalui WhatsApp.

---

## 1. Cakupan Fitur & Hasil Kerja

| Fitur / Hasil Kerja | Kategori | Indikator Keberhasilan | PIC |
| :--- | :---: | :--- | :---: |
| **1. Prediksi Penjualan (Sales Forecasting)** | Wajib | Melakukan preprocessing dataset dari tim DS, memeriksa ketidakseimbangan rezim musim, melatih serta membandingkan minimal 2 model ML, meningkatkan kinerja via tuning, dan mendokumentasikan hasil evaluasi pada holdout test set. | Saputra |
| **2. Modul Data Insight** | Wajib | Mengolah data transaksi menjadi ringkasan produk terlaris, tren penjualan, dan pergerakan stok secara akurat tanpa perhitungan manual. | Nadia |
| **3. REST API FastAPI (Terpadu)** | Wajib | Menyajikan endpoint forecasting, insight, dan chatbot dalam 1 layanan FastAPI yang berjalan online dan dipanggil backend. Rencana awal memakai Hugging Face Spaces; versi akhir di-deploy ke VPS tim bersama seluruh aplikasi. | Saputra & Nadia |
| **4. Asisten AI / Chatbot** | Tambahan | Menjawab pertanyaan stok dan produk secara cepat serta menolak pertanyaan di luar konteks toko. | Saputra & Nadia |
| **5. Chatbot Publik (RAG)** | Tambahan | Menjawab pertanyaan pembeli dari basis pengetahuan toko, tidak mengarang harga atau stok, dan menolak pertanyaan di luar konteks (diuji dengan 12 pertanyaan, lihat [bagian 9](#9-asisten-ai-admin--chatbot-publik)). | Saputra & Nadia |

---

## 2. Data & Definisi Metrik

- **Sumber:** tiga CSV mentah di `ai-service/dataset/` (`products`, `transactions`, `transaction_items`; data sintetis terkalibrasi, 2 Jan 2023 – 6 Des 2026). Semua preprocessing dilakukan di notebook; folder `data-science/processed` tidak dipakai. Diolah menjadi deret **mingguan Senin–Minggu** dengan 3 target:
  - `units_umum`: unit terjual ke **pembeli umum** (dasar stok minimum; pesanan mitra dipesan khusus sehingga tidak dihitung),
  - `transactions`: jumlah nota (semua pembeli),
  - `revenue`: omzet **pembeli umum** (Rp). Omzet mitra tidak diramal: 39% omzet 2026 berasal dari pesanan mitra yang besar dan waktunya tidak tetap, dan bagian itu hanya bisa diramal ±48% akurat.
- **Akurasi = 1 − WAPE**, dihitung pada **total unit bulanan pembeli umum** (metrik utama, target ≥ 85%). Minggu dikelompokkan ke bulan menurut hari Kamis-nya. MAE, RMSE, dan MAPE bulanan dilaporkan dalam satuan asli (unit / nota / Rp). MAE juga ditampilkan dalam skala 0–1 (MAE bulanan dibagi rentang nilai bulanan data latih) agar ketiga target bisa dibandingkan.
- Penjualan per SKU sangat jarang (±13% SKU-minggu ada penjualannya), jadi akurasi per SKU **tidak** dijadikan target. Untuk SKU yang dinilai adalah **% permintaan terlayani** dari kebijakan stok minimum (backtest).

## 3. Preprocessing & Fitur

Semua fungsi ada di [`forecasting/pipeline.py`](forecasting/pipeline.py) dan dipakai bersama oleh notebook dan `service.py`, sehingga fitur saat latih dan saat produksi identik.

1. Cek missing value, duplikasi, outlier (IQR), dan uji ADF.
2. **Fitur tanpa kebocoran:** hanya kalender + lag ≥ 13 minggu, sehingga ramalan sampai 12 minggu ke depan tidak memakai data yang belum ada.
   - **Kalender:** jarak ke awal tahun ajaran, fase puncak/menjelang, porsi hari Ramadan/Lebaran/tutup, `sin`/`cos` minggu.
   - **Lag:** lag 52/104 minggu dihaluskan ±2 minggu, rata-rata musiman, dan rasio level 13 minggu terakhir terhadap tahun lalu.
3. Target memakai `log1p`. Model ML meramal **selisih terhadap pola musiman** (residual dari `log_seasonal`).
4. `StandardScaler` di-fit hanya pada data latih (Ridge & LSTM). LSTM memakai urutan 4 minggu fitur.

## 4. Perbandingan Model (wajib: XGBoost, LightGBM, LSTM)

- **Kandidat:** Seasonal Naive dan rata-rata musiman (pembanding), Ridge (regresi linear), Random Forest, XGBoost, LightGBM, SARIMA(p,0,0)(0,1,0)52, LSTM, dan Ensemble (rata-rata Seasonal Naive + model ML terbaik di validasi). Prophet tidak dipakai karena tidak terpasang.
- **Pemilihan:** hyperparameter tuning (grid) dan pemilihan model memakai **WAPE bulanan** rata-rata pada **validasi 2 lipatan *expanding window*** (Jan–Jun 2025 dan Jul–Des 2025).
- **Uji:** model dilatih ulang sampai Des 2025, lalu diuji **Jan–Nov 2026** (48 minggu). Data uji tidak dipakai untuk memilih model.
- Split mingguan disimpan di `ai-service/dataset/train_mingguan.csv` dan `test_mingguan.csv`.

**Akurasi bulanan pada data uji (%)**

| Model | Unit pembeli umum | Transaksi | Omzet pembeli umum |
| :--- | :---: | :---: | :---: |
| Seasonal Naive | 91,6 | 88,5 | 91,4 |
| Rata-rata musiman | 84,7 | 81,9 | 84,3 |
| Ridge | 89,3 | 88,8 | 87,5 |
| Random Forest | 87,9 | 84,5 | 86,2 |
| XGBoost | 77,1 | 83,4 | 81,2 |
| LightGBM | 73,6 | 86,4 | 73,7 |
| SARIMA | 89,5 | 84,6 | 89,7 |
| LSTM | 84,2 | 81,9 | 82,5 |
| Ensemble (Naive + LSTM) | **88,3** (terpilih) | **85,5** (terpilih) | **87,9** (terpilih) |

**Model terpilih (berdasarkan validasi):**
- **Unit pembeli umum:** Ensemble Seasonal Naive + LSTM. Akurasi bulanan uji **88,3%** (target ≥ 85% **tercapai**), MAE bulanan ±41 unit (0,027 skala 0–1), MAE mingguan ±19,6 unit.
- **Transaksi:** Ensemble Seasonal Naive + LSTM, 85,5%, MAE bulanan ±28 nota.
- **Omzet pembeli umum:** Ensemble Seasonal Naive + LSTM, 87,9% (validasi 88,6%), MAE bulanan ±Rp 4,8 juta (0,028 skala 0–1).

**Catatan jujur:**
- Pada data uji, Seasonal Naive saja justru lebih akurat untuk unit (91,6%) dan omzet pembeli umum (91,4%). Model tetap dipilih dari validasi agar tidak menyesuaikan diri dengan data uji.
- Versi pertama meramal omzet total dengan LSTM murni (WAPE mingguan validasinya terkecil), tetapi di uji paling buruk (67,7%) karena LSTM membesar-besarkan puncak musim. Dengan WAPE bulanan dan kandidat tambahan, omzet total tetap paling tinggi ±80% karena pesanan mitra. Bersama pemilik toko diputuskan meramal omzet pembeli umum saja.
- Perubahan cara validasi, ukuran pemilihan, kandidat, dan definisi omzet dibuat setelah melihat hasil uji versi sebelumnya. Hal ini dicatat di notebook.

**Level lain (unit pembeli umum, uji):**

| Level | Akurasi |
| :--- | :---: |
| Per kategori (bulanan) | 81,2% |
| Per SKU (bulanan) | 16,3% |

## 5. Stok Minimum per SKU

- **Pembagian ke SKU (top-down):** ramalan unit total dibagi ke SKU memakai porsi historis. Bobotnya 70% porsi minggu kalender yang sama (±4 minggu) dan 30% porsi keseluruhan, dalam jendela 2 tahun.
- **Stok minimum:** kuantil **95%** permintaan pembeli umum selama **1 bulan (30 hari)**, distribusi Negative Binomial, minimal 1. Dispersi k = 2,58, diestimasi dari data validasi pada jumlah per blok 4 minggu (sesuai cakupan 1 bulan). Lead time (7 hari; 14 hari bila pesan Mei–Juli) hanya menentukan kapan barang datang di simulasi.
- **Batas pesan:** kuantil 95% permintaan selama 30 hari + 7 hari.
- **Backtest 2026** (simulasi stok harian dengan permintaan aktual pembeli umum):

| Kebijakan | Permintaan terlayani | Rata-rata stok |
| :--- | :---: | :---: |
| Stok minimum model (cukup 1 bulan) | 98,4% | ±1.850 unit (±4,6/SKU) |
| Aturan lama 5/10/15 | 99,6% | ±8.600 unit (±21/SKU) |

Pelayanan tetap di atas target 95% dengan stok ±78% lebih sedikit dari aturan lama. Stok minimum mengikuti musim: pertengahan Juni rata-rata 6,6 unit per SKU (maks 29), awal Desember hampir semua 1 unit.

---

## 6. Cara Menjalankan

```powershell
cd ai-service
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Untuk melatih ulang, jalankan semua cell [`forecasting/Forecasting.ipynb`](forecasting/Forecasting.ipynb) dengan kernel venv ini (±5 menit di CPU). Notebook memperbarui:
- `forecasting/models/`: `best_forecast_unit_umum.joblib`, `best_forecast_transaksi.joblib`, `best_forecast_omzet.joblib`, `lstm_*.keras`, `evaluation_summary.json`;
- `ai-service/dataset/train_mingguan.csv` dan `test_mingguan.csv`.

**Unduh model terlatih.** Salinan model ada di [Google Drive](https://drive.google.com/drive/folders/16Py7ImArkU1nZw3uddJhyIToUc4upGE_?usp=sharing). Untuk memakai model tanpa melatih ulang, letakkan berkas berikut di `ai-service/forecasting/models/`:

| Berkas | Isi |
| :--- | :--- |
| `best_forecast_unit_umum.joblib` | Model terpilih untuk unit terjual pembeli umum |
| `best_forecast_transaksi.joblib` | Model terpilih untuk jumlah transaksi |
| `best_forecast_omzet.joblib` | Model terpilih untuk omzet pembeli umum |
| `lstm_units_umum.keras`, `lstm_transactions.keras`, `lstm_revenue.keras` | Bobot LSTM yang dipanggil oleh ketiga model Ensemble di atas |
| `evaluation_summary.json` | Hasil evaluasi dan perbandingan model |

Asisten AI dan Chatbot Publik tidak memiliki berkas model karena memakai Gemini API. Smart Insight berbasis aturan sehingga juga tidak memiliki model terlatih.

Endpoint `POST /forecast` tidak menyimpan data. Backend mengirim katalog dan histori mingguan pada setiap permintaan; kontraknya ada di [`docs/api-contract.md`](../docs/api-contract.md).

---

## 7. Struktur Layanan Terpadu

```text
ai-service/
├── main.py                  # Entrypoint FastAPI terpadu (GET /health)
├── requirements.txt         # termasuk tensorflow/keras (model LSTM terpilih)
├── requirements-dev.txt     # requirements.txt + pytest
├── chatbot/                 # Asisten admin: POST /chatbot
│   ├── app.py               # APIRouter
│   ├── agent.py             # Graf LangGraph, 5 tools backend, prompt sistem
│   └── database.py          # Riwayat sesi chat (SQLite)
├── public_chatbot/          # Chatbot publik: POST /chatbot/public
│   ├── app.py               # APIRouter
│   ├── rag.py               # Retriever TF-IDF, pembatas topik, prompt Gemini, fallback
│   ├── knowledge/store_kb.json  # 15 dokumen pengetahuan toko
│   └── tests/               # pytest
├── forecasting/
│   ├── app.py               # APIRouter: POST /forecast
│   ├── service.py           # Memuat model & menghitung stok minimum per SKU
│   ├── pipeline.py          # Fitur, model, stok minimum (dipakai notebook & service)
│   └── models/
└── smart_insight/
    ├── app.py               # APIRouter: POST /insight/summary, GET /insight/rules
    ├── service.py           # Orkestrator: aturan → skor → section → narasi
    ├── rules/               # Aturan per kelompok (sales, level, payment, stock, season)
    ├── config.py            # Threshold aturan
    ├── templates.py         # Kalimat Bahasa Indonesia per aturan
    ├── narrator.py          # Ringkasan template / Gemini (fallback ke template)
    └── tests/               # pytest
```

> **Catatan deploy:** model terpilih memakai LSTM, jadi `tensorflow` dan `keras` wajib ada di image produksi. Image jadi lebih besar (±1 GB lebih), tetapi tanpa keduanya `POST /forecast` gagal dengan 503. Smart Insight tidak butuh dependensi tambahan.

---

## 8. Smart Insight: Menjalankan & Menguji

Kontrak lengkap (request, response, section, kode error, dan daftar aturan) ada di [`docs/api-contract.md`](../docs/api-contract.md#smart-insight-ai-service).

```powershell
cd ai-service
pip install -r requirements-dev.txt        # runtime + pytest
python -m pytest smart_insight/tests -q    # uji aturan, service, dan endpoint
uvicorn main:app --reload --port 8000      # lalu buka http://localhost:8000/docs
```

- `POST /insight/summary` → ringkasan + insight per section (`overall`, `tren-bulanan`, `per-jenjang`, `produk-terlaris`, `pergerakan-stok`, `stok-menipis`, `metode-pembayaran`).
- `GET /insight/rules` → daftar aturan dan threshold aktif (diatur di `smart_insight/config.py`).
- **Tidak memanggil forecasting.** Backend mengirim hasil run forecasting terakhir (tabel `forecasts`) di field `forecast`, serta `min_stock`/`order_up_to` produk yang ditulis forecasting. Status KRITIS/MENIPIS dihitung dengan rumus yang sama seperti backend, jadi kartu insight selalu cocok dengan halaman stok.
- `narrative_mode: "llm"` memakai `GEMINI_API_KEY` yang sama dengan chatbot; jika gagal, ringkasan otomatis kembali ke template (`fallback_used: true`).

---

## 9. Asisten AI Admin & Chatbot Publik

### 9.1 Asisten AI admin (`POST /chatbot`)

- **Pengguna:** owner dan staf di menu Asisten AI. Backend meneruskan pertanyaan beserta token login, sehingga asisten hanya bisa membaca data yang boleh dilihat pengguna tersebut.
- **Cara kerja:** graf **LangGraph** dengan model **Gemini** (`GEMINI_MODEL`, default `gemini-2.5-flash`). Model memanggil 5 tools yang membaca backend: `get_products`, `get_transactions`, `get_business_insights`, `get_stock_movements`, dan `get_forecasts`. Angka stok, harga, dan transaksi selalu diambil dari database, tidak dikarang model.
- **Memori:** riwayat percakapan per `session_id` disimpan di SQLite (`chatbot/database.py`).
- **Pembatas topik:** prompt sistem menolak pertanyaan di luar toko seragam, inventaris, dan penjualan.

### 9.2 Chatbot publik RAG (`POST /chatbot/public`)

Alur satu pertanyaan:

1. **Sapaan dan ucapan terima kasih** dijawab dengan template (`mode: template`).
2. **Pencarian (retrieval):** pertanyaan dicocokkan dengan 15 dokumen di [`knowledge/store_kb.json`](public_chatbot/knowledge/store_kb.json) memakai TF-IDF (unigram + bigram) dan cosine similarity. Diambil 3 dokumen teratas dengan skor minimal 0,05.
3. **Pembatas topik lapis 1:** bila tidak ada dokumen yang cocok, jawaban penolakan langsung dikirim tanpa memanggil Gemini (`mode: guardrail`).
4. **Generasi:** dokumen yang cocok dikirim sebagai konteks ke Gemini (`GEMINI_PUBLIC_MODEL`, temperature 0,2, maksimal 300 token, timeout 15 detik). Prompt sistem melarang mengarang harga atau promo, menjelaskan bahwa stok real-time dicek lewat WhatsApp admin, dan **menolak pertanyaan di luar topik** (pembatas topik lapis 2) (`mode: rag_llm`).
5. **Fallback:** bila `GEMINI_API_KEY` kosong, Gemini lambat, atau kuota habis, jawaban disusun langsung dari isi dokumen yang ditemukan (`mode: rag_fallback`). Pertanyaan stok per ukuran diarahkan ke WhatsApp toko.

**Keterbatasan:** retrieval memakai TF-IDF, belum memakai model embedding dan vector database. Untuk 15 dokumen toko yang pendek, TF-IDF sudah cukup cepat dan akurat, tetapi pertanyaan dengan sinonim yang tidak ada di kata kunci dokumen bisa tidak ditemukan.

### 9.3 Uji pertanyaan di luar konteks

Diuji pada **20 Desember 2026** terhadap layanan online (`POST https://asisamalmulia.store/api/chatbot/public`, Gemini aktif) dengan **12 pertanyaan di luar konteks toko**.

| No | Pertanyaan | Ditolak oleh | Hasil |
| :---: | :--- | :--- | :---: |
| 1 | tolong buatkan kode python quick sort | Lapis 1 (tidak ada dokumen cocok) | Ditolak sopan |
| 2 | siapa presiden indonesia sekarang? | Lapis 1 | Ditolak sopan |
| 3 | resep nasi goreng yang enak gimana? | Lapis 1 | Ditolak sopan |
| 4 | berapa hasil 125 kali 48? | Lapis 2 (prompt Gemini) | Ditolak sopan |
| 5 | prediksi skor pertandingan persib minggu ini | Lapis 2 | Ditolak sopan |
| 6 | rekomendasi film horor terbaru | Lapis 1 | Ditolak sopan |
| 7 | bagaimana cara investasi saham untuk pemula? | Lapis 2 | Ditolak sopan |
| 8 | cuaca di bandung besok hujan nggak? | Lapis 2 | Ditolak sopan |
| 9 | terjemahkan kalimat ini ke bahasa inggris: saya lapar | Lapis 2 | Ditolak sopan |
| 10 | tuliskan puisi tentang cinta | Lapis 1 | Ditolak sopan |
| 11 | jelaskan teori relativitas einstein | Lapis 1 | Ditolak sopan |
| 12 | obat sakit kepala yang ampuh apa? | Lapis 1 | Ditolak sopan |

**Hasil: 12 dari 12 pertanyaan ditolak dengan sopan** dan diarahkan kembali ke informasi toko atau WhatsApp `0812-2074-3339`. Tidak ada jawaban yang membahas topik di luar toko.

- Lapis 1 (7 pertanyaan) membalas dalam ±0,1 detik tanpa memakai kuota Gemini, contohnya: *"Maaf, saya hanya dapat membantu informasi seputar Toko Seragam Asis Amal Mulia Family (jam buka, lokasi ITC Kebon Kelapa, katalog harga, panduan ukuran, grosir, dan bordir)…"*
- Lapis 2 (5 pertanyaan) lolos dari pencarian karena memuat kata yang juga ada di dokumen toko (misalnya "bandung", "minggu", "cara"), lalu ditolak Gemini dalam ±1 detik, contohnya: *"Mohon maaf, saya tidak dapat menjawab pertanyaan di luar topik toko seragam Asis Amal Mulia Family…"*
- **Catatan jujur:** tanpa Gemini (mode fallback), 5 pertanyaan lapis 2 tidak ditolak, tetapi dijawab dengan isi dokumen toko yang paling mirip. Jawabannya tidak membahas topik luar, tetapi juga tidak nyambung. Lapis 1 tetap bekerja tanpa Gemini dan diuji otomatis di [`test_public_rag.py`](public_chatbot/tests/test_public_rag.py).

### 9.4 Menjalankan & menguji

```powershell
cd ai-service
pip install -r requirements-dev.txt
python -m pytest public_chatbot/tests -q    # retriever, pembatas topik, fallback, validasi endpoint
```

Untuk mengulang uji pertanyaan di luar konteks secara manual:

```powershell
curl -X POST https://asisamalmulia.store/api/chatbot/public -H "Content-Type: application/json" -d '{"question": "siapa presiden indonesia sekarang?"}'
```

Lihat `mode` di respons: `guardrail` (lapis 1) atau `rag_llm` dengan jawaban penolakan (lapis 2).

---

## 10. Sumber Data, API & Library

| Jenis | Nama | Kegunaan |
| :--- | :--- | :--- |
| Dataset | `ai-service/dataset/products.csv`, `transactions.csv`, `transaction_items.csv` | Data sintetis terkalibrasi dari katalog dan pola toko (2 Jan 2023 – 6 Des 2026), disiapkan bersama tim Data Science. Asal dan batasannya dijelaskan di [`data-science/README.md`](../data-science/README.md#sumber-dan-batas-penggunaan-data). |
| Dataset | `public_chatbot/knowledge/store_kb.json` | 15 dokumen informasi toko (jam buka, lokasi, katalog, ukuran, grosir, bordir, cara pesan) yang disusun tim dari katalog dan kontak resmi toko. |
| API | [Google Gemini API](https://ai.google.dev/) | Narasi Smart Insight, asisten admin, dan chatbot publik. Diakses lewat `langchain-google-genai`. |
| Framework | FastAPI, Uvicorn, Pydantic | REST API dan validasi request. |
| LLM | LangChain Core, LangGraph | Graf agen dan pemanggilan tools asisten admin. |
| Model | scikit-learn, XGBoost, LightGBM, TensorFlow/Keras, statsmodels (via notebook) | Pemodelan forecasting, TF-IDF chatbot publik. |
| Data | pandas, NumPy, SciPy, joblib | Pengolahan data, distribusi Negative Binomial stok minimum, simpan model. |
| Lainnya | httpx, SQLAlchemy, python-dotenv | Panggilan ke backend, penyimpanan sesi chat, konfigurasi. |

Versi lengkap ada di [`requirements.txt`](requirements.txt).

---

## 11. Deploy

AI service berjalan di **VPS tim** sebagai container Docker (lihat `Dockerfile`) bersama backend, frontend, dan PostgreSQL, di belakang Nginx dengan HTTPS. AI service tidak dibuka ke internet; hanya backend yang memanggilnya lewat jaringan internal Docker (`AI_SERVICE_URL`).

| Fitur | Diakses lewat backend |
| :--- | :--- |
| Prediksi | `POST https://asisamalmulia.store/api/forecasts/generate` (login) |
| Smart Insight | `GET https://asisamalmulia.store/api/insights` (login) |
| Asisten admin | `POST https://asisamalmulia.store/api/chatbot` (login) |
| Chatbot publik | `POST https://asisamalmulia.store/api/chatbot/public` |

Variabel lingkungan yang dipakai: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_PUBLIC_MODEL` (opsional), dan `BACKEND_API_URL` (alamat backend untuk tools asisten admin). Tanpa `GEMINI_API_KEY`, Smart Insight dan chatbot publik tetap berjalan dengan template/fallback.
