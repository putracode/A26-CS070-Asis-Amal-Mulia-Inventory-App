# Dasbor Analisis Data Science (Streamlit) · A26-CS070 Asis Amal Mulia

Dasbor interaktif berbasis **Streamlit** untuk memeriksa penjualan, pola musiman, kecepatan laku produk, dan prioritas tambah stok per ukuran di Toko Seragam Sekolah **Asis Amal Mulia**.

> **Catatan data:** Seluruh angka pada paket ini berasal dari **DATA SINTETIS / SIMULASI** (401 SKU katalog, periode 2 Jan 2023 – 6 Des 2026). Nama pembeli, catatan bebas kasir (`notes`), dan kode pelanggan mentah tidak dimuat atau ditampilkan.

## Ringkasan fitur

- **Pemisahan satuan:** pakaian (`pcs` / potong) dan atribut (`bks` / bungkus) dihitung terpisah pada kartu ringkasan, grafik bulanan, daftar terlaris, dan usulan tambah stok.
- **Lima pertanyaan analisis toko:**
  1. **Produk terlaris, lambat laku, dan kelompok ABC:** menampilkan 10 varian terlaris, 15 varian paling lambat laku beserta stok yang mengendap, dan pembagian kelompok kecepatan **Cepat / Sedang / Lambat**.
  2. **Tren penjualan bulanan:** grafik per bulan yang menandai puncak tahun ajaran baru (Juli 2026 mencapai `2.383` potong pakaian).
  3. **Peringatan stok kritis dan menipis:** menyaring SKU berstatus `KRITIS` (`stok <= floor(min_stock/2)`, termasuk stok `0`) dan `MENIPIS` (`stok <= min_stock`).
  4. **Grosir dibanding eceran dan kelompok pembeli:** memisahkan porsi jenis harga (`Eceran` dan `Grosir`, hitungannya sama dengan `olah.py`) dari kelompok pembeli (`UMUM`, `PG`, `SEK`).
  5. **Batas stok minimum dan usulan tambah:** menampilkan **`"Belum perlu dipesan"`** saat `recommended_restock_qty <= 0`, dilengkapi kolom pencarian, pengurutan, tombol unduh CSV, dan rincian skor evaluasi model AI (`evaluation_summary.json`).
  6. **Prediksi risiko stok & prioritas jahit 4 minggu (Model DS):** memuat `data-science/handoff/ds_stockout_risk_predictions.json`, memperbarui tingkat risiko (`TINGGI`/`SEDANG`/`RENDAH`) terhadap stok terkini, serta menampilkan grafik & tabel ablasi *Feature Engineering* holdout 2026 (`F1 = 0,5685`, naik `+17,4` poin F1 dari baseline).
- **Filter dan pemeriksaan tanggal:** pilihan periode cepat (`Mei–Okt 2026`, `Okt 2026`, `Jul 2026 (Puncak)`, `Tahun 2026`, `Semua Data`, `Rentang Kustom`), pengecekan tanggal terbalik (`Dari > Sampai`), serta pesan **`"Belum ada data"`** bila tidak ada transaksi pada saringan yang dipilih.
- **Koneksi database dan mode cadangan:** mendukung PostgreSQL langsung (`DATABASE_URL`) dengan simpanan lokal otomatis beserta jam sinkronisasi terakhir saat koneksi database terputus. Jika `DATABASE_URL` tidak diisi, aplikasi langsung membaca berkas CSV lokal.

## Menjalankan di komputer lokal (mode CSV)

Jalankan dari folder akar repositori (`A26-CS070-Asis-Amal-Mulia-Inventory-App`):

### Windows (PowerShell)

```powershell
python -m venv .venv-streamlit
.\.venv-streamlit\Scripts\python.exe -m pip install -r data-science\dashboard\requirements.txt
.\.venv-streamlit\Scripts\python.exe -m streamlit run data-science\dashboard\app.py
```

### macOS / Linux

```bash
python3 -m venv .venv-streamlit
source .venv-streamlit/bin/activate
pip install -r data-science/dashboard/requirements.txt
streamlit run data-science/dashboard/app.py
```

Buka alamat lokal yang muncul di terminal (bawaan: `http://localhost:8501`).

Driver PostgreSQL (`psycopg` atau `psycopg2`) baru dipanggil oleh [app.py](app.py) ketika `DATABASE_URL` diatur. Untuk mode CSV biasa, lingkungan Python yang sudah memiliki `streamlit`, `pandas`, `numpy`, dan `altair` dapat langsung menjalankan perintah di atas.

## Menyambungkan ke PostgreSQL dan mode cadangan

Aplikasi dapat membaca tabel `products`, `transactions`, `transaction_items`, dan `forecasts` langsung dari database PostgreSQL backend:

### 1. Lewat variabel lingkungan (lokal)

```powershell
$env:DATABASE_URL = "postgresql://user_baca_saja:sandi@127.0.0.1:5432/asis_amal_mulia"
streamlit run data-science\dashboard\app.py
```

Gunakan akun PostgreSQL **baca-saja**. Kueri di [app.py](app.py) juga selalu dibuka dengan transaksi `REPEATABLE READ READ ONLY` serta batas waktu koneksi 5 detik dan eksekusi 10 detik.

### 2. Lewat Streamlit Secrets

Buat berkas `.streamlit/secrets.toml` (jangan dimasukkan ke Git) atau isi melalui menu **App Settings → Secrets** di Streamlit Community Cloud:

```toml
DATABASE_URL = "postgresql://user_baca_saja:sandi@host-db:5432/nama_db?sslmode=require"
```

### Perilaku saat database gagal dihubungi

1. Setiap pembacaan PostgreSQL yang berhasil disimpan ke berkas cadangan terkompresi (`last_live_sync.json.gz` di folder sementara sistem) beserta jam sinkronisasi WIB.
2. Saat database mati, habis waktu tunggu, atau driver belum terpasang:
   - Aplikasi tetap terbuka dan memakai **salinan terakhir dari database** disertai peringatan kuning dan jam sinkronisasi terakhir (`WIB`).
   - Bila sebelumnya belum pernah tersambung ke database, aplikasi beralih ke berkas CSV lokal ([../handoff/products.csv](../handoff/products.csv) dan [../analisis/hasil/produk_dan_stok.csv](../analisis/hasil/produk_dan_stok.csv)) disertai catatan waktu berkasnya.
3. Isi `DATABASE_URL` dan kata sandi disamarkan bila muncul pesan galat koneksi.

## Menayangkan secara online lewat HTTPS (Streamlit Community Cloud)

Untuk menayangkan dasbor lewat HTTPS agar bisa dibuka dari HP (`360 px`) maupun laptop (`1366 px`):

1. Pastikan kode terbaru sudah berada di branch GitHub tujuan (`main` untuk rilis akhir atau `dev` saat pengujian).
2. Buka [share.streamlit.io](https://share.streamlit.io/) dan pilih **Create app → Deploy a public app from GitHub**.
3. Isi pengaturan aplikasi:
   - **Repository:** `putracode/A26-CS070-Asis-Amal-Mulia-Inventory-App`
   - **Branch:** `main` *(atau `dev` selama masa uji)*
   - **Main file path:** `data-science/dashboard/app.py`
4. Streamlit Community Cloud akan memasang paket dari [requirements.txt](requirements.txt) serta menerapkan tema terang bawaan dari [app.py](app.py) dan [.streamlit/config.toml](.streamlit/config.toml).
5. *(Opsional)* Buka **Advanced settings → Secrets** dan isi `DATABASE_URL = "postgresql://..."` bila ingin tersambung ke PostgreSQL online. Bila dikosongkan, aplikasi berjalan dari CSV repositori.
6. Klik **Deploy!** lalu salin alamat HTTPS aplikasi (misalnya `https://asis-amal-mulia-ds.streamlit.app`).

> **Catatan saat repositori diubah ke `Private`:** Jika repositori GitHub disetel `Private`, deploy di Streamlit Community Cloud perlu dijalankan dari akun GitHub kolaborator yang memiliki akses ke repositori tersebut (akun gratis Streamlit mengizinkan satu aplikasi dari repositori privat).

### Menyambungkan tombol di halaman web React

Komponen [AnalysisSection.jsx](../../frontend/src/components/AnalysisSection.jsx) memiliki tombol **"Dasbor lengkap (Streamlit)"** yang membaca `VITE_STREAMLIT_URL`. Setelah alamat HTTPS Streamlit aktif, tambahkan baris berikut pada `frontend/.env` dan pengaturan environment hosting frontend:

```env
VITE_STREAMLIT_URL=https://asis-amal-mulia-ds.streamlit.app
```

## Patokan angka periode bawaan (Mei–Oktober 2026)

Angka pada periode bawaan di dasbor Streamlit sama dengan hitungan [olah.py](../analisis/olah.py) dan `Dashboard.html`:

| Ukuran ringkasan (Mei–Okt 2026) | Nilai |
| :--- | :---: |
| Nota unik | `1.644` |
| Pakaian terjual (`pcs`) | `5.193` potong |
| Atribut terjual (`bks`) | `109` bungkus |
| Porsi grosir pakaian (`pcs`, `price_type = WHOLESALE`) | `40,0%` (`2.075` grosir / `3.118` eceran) |
| Bulan puncak pakaian | `Jul 2026` (`2.383` potong) |
| Varian terlaris | `SKU-0080` — `Atasan Panjang - SMA (S)` (`125` potong) |
| Status stok katalog (401 SKU) | `3` KRITIS (`SKU-0247`, `SKU-0355`, `SKU-0400`) · `17` MENIPIS · `381` AMAN |
| Kelompok kecepatan laku ABC | `114` Cepat · `110` Sedang · `177` Lambat |
| SKU bertuliskan `"Belum perlu dipesan"` | `381` SKU (`recommended_restock_qty <= 0`) |

## Isi folder

- [app.py](app.py) — Kode aplikasi Streamlit, pembacaan PostgreSQL/CSV, simpanan cadangan, dan perhitungan ringkasan.
- [requirements.txt](requirements.txt) — Daftar paket Python untuk lingkungan lokal dan Streamlit Community Cloud.
- [.streamlit/config.toml](.streamlit/config.toml) — Pengaturan warna tema terang dan server headless.
- [README.md](README.md) — Panduan menjalankan lokal, koneksi database, dan deploy HTTPS.

Lihat juga dokumentasi utama Data Science di [../README.md](../README.md) serta hasil evaluasi model AI di [../../ai-service/forecasting/models/evaluation_summary.json](../../ai-service/forecasting/models/evaluation_summary.json).
