# AI Service (Forecasting, Smart Insight, & Chatbot) - Asis Amal Mulia Inventory App

> **Learning Path:** Next-Gen AI Engineer  
> **Program:** Capstone Asah 2026 (Led by Dicoding, Supported by GoTo) - **ID Tim:** `A26-CS070`

Layanan kecerdasan buatan berbasis **FastAPI** untuk **Toko Seragam Asis Amal Mulia Family** yang mencakup:
1. **Sales Forecasting (`ai-service/forecasting/`)**: Prediksi mingguan unit terjual pembeli umum, jumlah transaksi, dan omzet pembeli umum, plus **stok minimum & saran pesan per SKU**.
2. **Smart Insight (`ai-service/smart_insight/`)**: Aturan berbasis threshold + narasi Bahasa Indonesia yang menerjemahkan angka grafik dashboard (tren, jenjang, produk terlaris, stok, metode pembayaran) menjadi ringkasan dan kartu insight. Memakai hasil forecasting yang sudah disimpan backend, bukan memanggil model sendiri.
3. **Asisten AI / Chatbot (`ai-service/chatbot/`)**: Chatbot berbasis **Gemini API + LangGraph** yang terhubung langsung ke backend inventaris.

---

## 1. Cakupan Fitur & Hasil Kerja

| Fitur / Hasil Kerja | Kategori | Indikator Keberhasilan | PIC |
| :--- | :---: | :--- | :---: |
| **1. Prediksi Penjualan (Sales Forecasting)** | Wajib | Melakukan preprocessing dataset dari tim DS, memeriksa ketidakseimbangan rezim musim, melatih serta membandingkan minimal 2 model ML, meningkatkan kinerja via tuning, dan mendokumentasikan hasil evaluasi pada holdout test set. | Saputra |
| **2. Modul Data Insight** | Wajib | Mengolah data transaksi menjadi ringkasan produk terlaris, tren penjualan, dan pergerakan stok secara akurat tanpa perhitungan manual. | Nadia |
| **3. REST API FastAPI (Terpadu)** | Wajib | Menyajikan endpoint forecasting, insight, dan chatbot dalam 1 layanan FastAPI yang siap di-deploy online di Hugging Face Spaces. | Saputra & Nadia |
| **4. Asisten AI / Chatbot** | Tambahan | Menjawab pertanyaan stok dan produk secara cepat serta menolak pertanyaan di luar konteks toko. | Saputra & Nadia |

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

Untuk melatih ulang, jalankan semua cell `forecasting/Forecasting_XGBoost_LGBM_LSTM.ipynb` dengan kernel venv ini (±5 menit di CPU). Notebook memperbarui:
- `forecasting/models/`: `best_forecast_unit_umum.joblib`, `best_forecast_transaksi.joblib`, `best_forecast_omzet.joblib`, `lstm_*.keras`, `evaluation_summary.json`;
- `ai-service/dataset/train_mingguan.csv` dan `test_mingguan.csv`.

Endpoint `POST /forecast` tidak menyimpan data. Backend mengirim katalog dan histori mingguan pada setiap permintaan; kontraknya ada di [`docs/api-contract.md`](../docs/api-contract.md).

---

## 7. Struktur Layanan Terpadu

```text
ai-service/
├── main.py                  # Entrypoint FastAPI terpadu (GET /health)
├── requirements.txt         # termasuk tensorflow/keras (model LSTM terpilih)
├── requirements-dev.txt     # requirements.txt + pytest
├── chatbot/                 # POST /chatbot (Gemini + LangGraph)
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
