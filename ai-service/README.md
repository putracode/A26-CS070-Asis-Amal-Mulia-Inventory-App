# AI Service (Forecasting, Smart Insight, & Chatbot) - Asis Amal Mulia Inventory App

> **Learning Path:** Next-Gen AI Engineer  
> **Program:** Capstone Asah 2026 (Led by Dicoding, Supported by GoTo) - **ID Tim:** `A26-CS070`

Layanan kecerdasan buatan berbasis **FastAPI** untuk **Toko Seragam Asis Amal Mulia Family** yang mencakup:
1. **Sales Forecasting (`ai-service/forecasting/`)**: Prediksi jumlah transaksi mingguan dan total omzet mingguan beserta rekomendasi operasional menjelang musim tahun ajaran baru.
2. **Modul Data Insight / Smart Insight**: Pengolahan ringkasan produk terlaris, tren penjualan, dan prioritas restock.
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

## 2. Pemeriksaan Keseimbangan Data Antarkelas & Penanganannya

Dataset deret waktu mingguan dari tim Data Science (`data-science/processed/ts_mingguan_train.csv`, 65 minggu: Feb 2024 - Apr 2025; `ts_mingguan_test.csv`, 11 minggu: Mei - Jul 2025) diperiksa keseimbangannya berdasarkan **kelas rezim musim (`indeks_musim_sekolah`)** dan kemencengan distribusi target (*skewness*):

| Rezim Musim (`indeks_musim_sekolah`) | Train (Minggu) | Train (%) | Test (Minggu) | Test (%) | Bobot Sampel (`alpha=0.5`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `0` - Puasa / Lebaran | 13 | 20.0% | 0 | 0.0% | `1.214` |
| `1` - Reguler | 39 | 60.0% | 4 | 36.4% | `0.701` |
| `2` - Transisi | 9 | 13.8% | 3 | 27.3% | `1.459` |
| `3` - Puncak Ajaran Baru | 4 | 6.2% | 4 | 36.4% | `2.188` |

**Temuan Ketidakseimbangan:**
- Rasio kelas mayoritas (`Reguler`: 39 minggu) dibanding kelas minoritas (`Puncak Ajaran Baru`: 4 minggu) mencapai **9.75 : 1**, sedangkan pada data uji Mei - Jul 2025 sebesar **63.6%** berada pada fase Transisi dan Puncak.
- Distribusi target sangat menceng ke kanan (*right-skewed*): skewness transaksi = `3.494` (median 26, maksimum 271 nota) dan skewness omzet = `3.169` (median Rp 5,06 juta, maksimum Rp 113,28 juta).

**Penanganan yang Diterapkan:**
- Oversampling acak seperti SMOTE **tidak digunakan** karena dapat merusak urutan kronologis deret waktu dan memicu *data leakage*.
- Sebagai gantinya, diterapkan:
  1. **Regime-Balanced Sample Weighting**: pembobotan terbalik terhadap frekuensi kelas `indeks_musim_sekolah` dengan pangkat damping `alpha = 0.5` (dinormalisasi rata-rata = `1.0`) agar penalti kesalahan pada minggu puncak/transisi lebih proporsional tanpa membuat model *overfit*.
  2. **Transformasi Target `log1p` (`np.log1p` saat latih, `np.expm1` saat prediksi)**: menstabilkan varians lonjakan musiman dan menurunkan skewness target transaksi dari `3.494` menjadi `-0.862`.

---

## 3. Tahapan Preprocessing Data

Seluruh tahapan preprocessing terdokumentasi di [`forecasting/Forecasting_XGBoost_LGBM_LSTM.ipynb`](forecasting/Forecasting_XGBoost_LGBM_LSTM.ipynb):
1. **Validasi Split Kronologis & Bebas Leakage**: memastikan tanggal maksimum latih (`2025-04-27`) < tanggal minimum uji (`2025-05-04`), serta membuang kolom aktual minggu berjalan (`hari_aktif_buka`, `jumlah_baris_item_mingguan`) dari fitur input.
2. **Pengecekan Missing Value**: terverifikasi `0` missing value pada train dan test.
3. **Uji Stasioneritas (Augmented Dickey-Fuller / ADF Test)**:
   - `jumlah_transaksi_mingguan`: skala asli `p = 0.0075`, skala `log1p` `p = 0.0392` (stasioner, `p < 0.05`).
   - `total_omzet_mingguan_rp`: skala asli `p = 0.0241`, skala `log1p` `p = 0.0001` (stasioner, `p < 0.05`).
4. **Seleksi Fitur**:
   - **Target Transaksi (12 fitur)**: `sin_minggu`, `cos_minggu`, `is_pekan_lebaran`, `is_puncak_ajaran_baru`, `indeks_musim_sekolah`, `skor_jelang_puncak_juli`, `lag_1_trx`, `lag_2_trx`, `lag_4_trx`, `rolling_mean_4_trx`, `rolling_std_4_trx`, `rasio_momentum_trx`.
   - **Target Omzet (13 fitur)**: 6 fitur kalender/domain + `lag_1_omzet`, `lag_2_omzet`, `lag_4_omzet`, `rolling_mean_4_omzet`, `rasio_momentum_omzet`, `lag_1_trx`, `rolling_mean_4_trx`.
5. **Standarisasi (`StandardScaler`)**: di-`fit` **hanya pada data latih** lalu di-`transform` ke data uji untuk Ridge Regression dan LSTM. Untuk LSTM dibentuk tensor 3D `(samples, lookback=4, n_features)`.

---

## 4. Perbandingan Model & Pengaruh Peningkatan Kinerja (Holdout Test Set: 11 Minggu)

Evaluasi dilakukan pada **data uji yang disisihkan (`ts_mingguan_test.csv`, 11 minggu: 2025-05-04 s/d 2025-07-13)** menggunakan metrik regresi peramalan: **MAE**, **RMSE**, **WAPE (%)**, dan **R2**. Teknik peningkatan kinerja yang diterapkan adalah **Hyperparameter Tuning (`GridSearchCV` + `TimeSeriesSplit(n_splits=4)`)** dikombinasikan dengan **Regime-Balanced Sample Weighting**.

### A. Target 1: Jumlah Transaksi Mingguan (Nota)

| Model | Tahap | MAE (Nota) | RMSE (Nota) | WAPE (%) | R2 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Baseline Naive (Lag-1) | Baseline | 18.73 | 31.26 | 35.09% | 0.6852 |
| **XGBoost Regressor** | Default | 16.25 | 21.94 | 30.45% | 0.8450 |
| **XGBoost Regressor** | **Tuned + Weighted** | **8.16** | **12.10** | **15.29%** | **0.9528** |
| LightGBM Regressor | Default | 21.74 | 34.60 | 40.74% | 0.6144 |
| LightGBM Regressor | Tuned + Weighted | 9.62 | 13.07 | 18.03% | 0.9449 |
| Ridge Regression | Default | 12.95 | 19.53 | 24.27% | 0.8772 |
| Ridge Regression | Tuned + Weighted | 10.37 | 15.63 | 19.44% | 0.9213 |
| Gradient Boosting Regressor | Default | 12.87 | 19.18 | 24.11% | 0.8815 |
| Gradient Boosting Regressor | Tuned + Weighted | 11.05 | 15.77 | 20.70% | 0.9199 |
| LSTM (Lookback=4) | Default | 16.23 | 29.48 | 30.41% | 0.7201 |
| LSTM (Lookback=4) | Weighted | 18.59 | 29.98 | 34.84% | 0.7105 |

**Pengaruh Tuning & Sample Weighting (Target Transaksi):**
- Pada **XGBoost**, penyetelan hyperparameter (`max_depth=2`, `n_estimators=120`, `learning_rate=0.1`, `reg_lambda=5.0`) + bobot rezim musim menurunkan **MAE sebesar 49.8%** (dari `16.25` menjadi `8.16` nota), menurunkan WAPE dari `30.45%` menjadi `15.29%`, dan menaikkan R2 dari `0.8450` menjadi `0.9528`.
- Pada **LightGBM**, regularisasi pohon dangkal (`max_depth=3`, `num_leaves=4`, `min_child_samples=3`, `reg_lambda=2.0`) menurunkan MAE dari `21.74` menjadi `9.62` (WAPE turun dari `40.74%` ke `18.03%`).
- **Alasan Pemilihan Model Terbaik:** **XGBoost (Tuned + Weighted)** dipilih untuk produksi karena memiliki MAE terendah (`8.16`), RMSE terendah (`12.10`), WAPE terendah (`15.29%`), R2 tertinggi (`0.9528`), serta ukuran file `.joblib` sangat ringan untuk serving di FastAPI.

### B. Target 2: Total Omzet Mingguan (Rupiah)

| Model | Tahap | MAE (Rp) | RMSE (Rp) | WAPE (%) | R2 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Baseline Naive (Lag-1) | Baseline | 10.570.136 | 13.929.828 | 43.51% | 0.6328 |
| **Gradient Boosting Regressor** | Default | 7.545.483 | 10.412.902 | 31.06% | 0.7948 |
| **Gradient Boosting Regressor** | **Tuned + Weighted** | **7.542.037** | **10.723.855** | **31.04%** | **0.7824** |
| Ridge Regression | Default | 8.864.915 | 12.573.035 | 36.49% | 0.7008 |
| Ridge Regression | Tuned + Weighted | 7.897.459 | 10.758.749 | 32.51% | 0.7809 |
| LSTM (Lookback=4) | Default | 11.304.362 | 15.114.004 | 46.53% | 0.5677 |
| LSTM (Lookback=4) | Weighted | 8.200.696 | 9.794.106 | 33.75% | 0.8185 |
| XGBoost Regressor | Default | 10.493.568 | 13.794.189 | 43.19% | 0.6399 |
| XGBoost Regressor | Tuned + Weighted | 8.376.548 | 11.914.803 | 34.48% | 0.7313 |
| LightGBM Regressor | Default | 11.279.523 | 14.353.741 | 46.43% | 0.6101 |
| LightGBM Regressor | Tuned + Weighted | 14.696.659 | 22.328.215 | 60.49% | 0.0565 |

**Pengaruh Tuning & Sample Weighting (Target Omzet):**
- Pembobotan rezim musim + tuning menurunkan MAE **XGBoost** dari Rp 10,49 juta menjadi Rp 8,38 juta, **Ridge** dari Rp 8,86 juta menjadi Rp 7,90 juta, dan **LSTM** dari Rp 11,30 juta menjadi Rp 8,20 juta.
- **Alasan Pemilihan Model Terbaik:** **Gradient Boosting Regressor (Tuned + Weighted)** (`max_depth=3`, `n_estimators=120`, `learning_rate=0.05`, `min_samples_leaf=2`) dipilih untuk produksi karena mencapai **MAE terendah (Rp 7,54 juta)** dan **WAPE terendah (31.04%)**, jauh mengungguli baseline Naive (WAPE 43.51%), serta ringan dijalankan tanpa dependensi TensorFlow saat deploy.

### C. Hasil Proyeksi 4 Minggu ke Depan (Artefak Produksi)

| Periode Minggu | Fase Musim | Prediksi Transaksi | Prediksi Omzet (Rp) |
| :--- | :--- | :---: | :---: |
| `2025-07-14` s/d `2025-07-20` | Puncak Tahun Ajaran Baru | 167 | 44.737.686 |
| `2025-07-21` s/d `2025-07-27` | Transisi Masuk Sekolah (Jun - Agu) | 135 | 41.921.162 |
| `2025-07-28` s/d `2025-08-03` | Transisi Masuk Sekolah (Jun - Agu) | 85 | 37.083.451 |
| `2025-08-04` s/d `2025-08-10` | Transisi Masuk Sekolah (Jun - Agu) | 70 | 37.083.451 |

Grafik evaluasi tersimpan pada:
- Timeline penuh 2024 - 2025 (train + test aktual + prediksi): [`forecasting/outputs/evaluasi_timeline_penuh_2024_2025.png`](forecasting/outputs/evaluasi_timeline_penuh_2024_2025.png)
- Zoom holdout test set (Mei - Juli 2025): [`forecasting/outputs/evaluasi_forecasting.png`](forecasting/outputs/evaluasi_forecasting.png)

---

## 5. Cara Menjalankan Modul Forecasting dengan `venv`

```powershell
cd ai-service\forecasting
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```
Lalu jalankan seluruh cell pada `Forecasting_XGBoost_LGBM_LSTM.ipynb` dengan kernel `ai-service/forecasting/venv` untuk melatih ulang dan memperbarui artefak model di `ai-service/forecasting/models/`.

---

## 6. Menyatukan Forecasting, Smart Insight, & Chatbot dalam 1 Layanan FastAPI saat Deploy

Saat deploy (misalnya ke **Hugging Face Spaces**), gunakan pola **Modular Router (`APIRouter`)** agar seluruh layanan AI berjalan di 1 proses FastAPI dan 1 URL (`AI_SERVICE_URL` di backend):

```text
ai-service/
├── main.py                  # Entrypoint FastAPI terpadu (menggabungkan semua router)
├── requirements.txt         # Dependensi runtime deploy (TANPA tensorflow/matplotlib)
├── Dockerfile               # Untuk Hugging Face Spaces (port 7860)
├── chatbot/
│   ├── app.py               # APIRouter: POST /chatbot
│   └── agent.py
├── forecasting/
│   ├── router.py            # APIRouter: POST /forecast
│   ├── service.py           # Memuat best_forecast_*.joblib
│   └── models/
│       ├── best_forecast_transaksi.joblib
│       └── best_forecast_omzet.joblib
└── smart_insight/
    └── router.py            # APIRouter: POST /smart-insight
```

Contoh `ai-service/main.py`:
```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from chatbot.app import router as chatbot_router
from forecasting.router import router as forecasting_router
# from smart_insight.router import router as insight_router

app = FastAPI(title="Asis Amal Mulia Unified AI Service", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health():
    return {"status": "ok", "services": ["forecasting", "chatbot", "smart-insight"]}

app.include_router(chatbot_router)
app.include_router(forecasting_router)
# app.include_router(insight_router)
```

> **Catatan Deploy Penting:** Karena model produksi terpilih adalah **XGBoost** dan **Gradient Boosting** (`.joblib`), file `requirements.txt` produksi saat deploy ke Hugging Face Spaces **tidak perlu menginstall `tensorflow`, `matplotlib`, atau `ipykernel`**—cukup `fastapi`, `uvicorn`, `scikit-learn`, `xgboost`, `pandas`, `numpy`, `joblib`, `langchain-google-genai`, `langgraph`, `httpx`, dan `SQLAlchemy`. Image Docker menjadi jauh lebih kecil dan cold-start jauh lebih cepat.
