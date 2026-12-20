# A26-CS070 · Data Science untuk Asis Amal Mulia

**19 Desember 2026 · acuan `dev` `6179f0d` · data demo sintetis**

Pemilik perlu menentukan apa yang diproduksi dan kapan. Buku Kasir belum cukup rinci untuk menghitung kebutuhan setiap ukuran. Kami memakai data aplikasi untuk menguji alur keputusan, mencocokkan angka antarbagian sistem, dan memisahkan bukti dari buku asli.

Untuk integrasi, lihat [kontrak berkas CSV dan JSON](handoff/README.md) dan [cara backend menyajikan prediksi DS](../docs/api-contract.md#prediksi-ds-di-backend).

## Mulai di sini

1. **Dasbor Streamlit:** baca panduan di [`dashboard/README.md`](dashboard/README.md), lalu jalankan `streamlit run data-science/dashboard/app.py`. Aplikasi ini bisa membaca PostgreSQL langsung (`DATABASE_URL`) dengan mode cadangan otomatis beserta jam sinkronisasi terakhir saat koneksi putus, atau berjalan langsung dari CSV lokal tanpa database.
2. **Dasbor HTML tanpa server:** unduh folder proyek dan buka [`analisis/hasil/Dashboard.html`](analisis/hasil/Dashboard.html) dengan Chrome atau Edge dari file lokal. GitHub hanya menampilkan kode sumber HTML. Periode bawaan adalah Mei–Oktober 2026. Ubah tanggal, jenjang, atau jenis untuk menyaring penjualan. Ketik kode SKU di kolom cari untuk melihat status stok, kelompok kecepatan laku (**Cepat**, **Sedang**, **Lambat**), serta usulan tambah (tertulis **Belum perlu dipesan** bila stok cukup). Di HP (lebar 360–390 px), geser tabel ke samping untuk melihat sasaran dan tambahan.
3. **Analisis, grafik, dan model prediksi DS:** baca [`analisis/hasil/Analisis.html`](analisis/hasil/Analisis.html) atau buka [`analisis/Analisis.ipynb`](analisis/Analisis.ipynb). Lima pertanyaan EDA membahas barang cepat dan lambat laku, puncak penjualan, kehabisan stok, pembelian grosir dibanding eceran, serta jumlah tambahan per ukuran; bagian `05` menambahkan **Model Klasifikasi Risiko Permintaan & Prioritas Jahit 4 Minggu per SKU** (`analisis/model_prediksi.py`) beserta studi ablasi *Feature Engineering* dan handoff ke aplikasi web (`handoff/ds_stockout_risk_predictions.json`).
4. **Laporan satu halaman:** gunakan [`analisis/hasil/Laporan-Pemilik.pdf`](analisis/hasil/Laporan-Pemilik.pdf) untuk demo. Templat cetak tersedia di [`analisis/pemilik.html`](analisis/pemilik.html). Cetak ukuran A4 tanpa margin, aktifkan latar, dan matikan header browser.
5. **Status, kamus, log uji, dan lembar demo:** buka [`analisis/Status-DS.csv`](analisis/Status-DS.csv), [`analisis/Kamus-data.csv`](analisis/Kamus-data.csv), [`analisis/Log-Pengujian-Google-Sheets.csv`](analisis/Log-Pengujian-Google-Sheets.csv), [`analisis/Validasi.md`](analisis/Validasi.md), serta templat pencatatan permintaan tak terpenuhi [`analisis/Permintaan.csv`](analisis/Permintaan.csv).

**Ringkasan enam bulan (Mei–Oktober 2026)** — 1.644 nota, 5.193 potong pakaian (`pcs`), dan 109 bungkus atribut (`bks`). API menampilkan gabungannya sebagai 5.302 unit. Atasan Panjang SMA ukuran S (`SKU-0080`) paling laku (125 potong). Juli mencatat 2.383 potong (minggu tertinggi 29 Juni–5 Juli mencapai 884 potong) dengan porsi grosir pakaian 40,0%. Saran jumlah jahit per ukuran tetap perlu dicek stok fisiknya karena skor prediksi bulanan per SKU baru 16,3%. Skor kategori 81,2% dan total toko 88,3% berasal dari `ai-service/forecasting/models/evaluation_summary.json`. Skor dihitung sebagai 100% dikurangi WAPE untuk unit pembeli umum pada periode uji Januari–November 2026. Target layanan 95% dinilai terpisah.

## Asumsi produksi, aturan stok, dan cakupan fitur

- **Waktu tunggu konveksi:** produksi normal memakan **7 hari**, sedangkan musim ramai **Mei–Juli** memakan **14 hari**. Setelan ini sama dengan `ai-service/README.md` dan `ai-service/forecasting/pipeline.py`.
- **Aturan stok minimum dan usulan tambah:** rencana awal kami memakai rumus manual dari waktu tunggu dan stok pengaman. Saat integrasi di `dev` bersama tim AI, aturan ini diperbarui ke kebijakan **(s, S) Negative Binomial kuantil 95%** dengan `min_stock` untuk kebutuhan **30 hari** dan `order_up_to` untuk **37 hari** (uji simulasi 2026 menghasilkan tingkat pemenuhan 98,4%). Status mengikuti tiga tingkat aplikasi: `KRITIS` bila `stok <= floor(min_stock/2)` termasuk saat `stok = 0`, `MENIPIS` bila `stok <= min_stock`, dan `AMAN` di atasnya. Bila `stok <= min_stock`, sarankan tambah `max(0, order_up_to - stok)`. Bila stok cukup, tampilkan **“Belum perlu dipesan”**.
- **Catatan permintaan gagal ([`analisis/Permintaan.csv`](analisis/Permintaan.csv)):** templat CSV kosong tanpa nama atau identitas pembeli untuk mencatat tanggal, kode SKU, satuan, jumlah diminta, jumlah terpenuhi, dan kekurangan. Pencatatan ini dibutuhkan setelah demo agar tingkat layanan 95% di toko dapat dihitung dari permintaan nyata.
- **Cakupan fitur tambahan:**
  - **Kelompok kecepatan laku ABC (`Cepat`, `Sedang`, `Lambat`):** sudah terpasang di `analisis/hasil/produk_dan_stok.csv`, `analisis/hasil/Dashboard.html`, dan `dashboard/app.py`. Perhitungannya dipisah per satuan pada Mei–Oktober 2026: Cepat untuk 70% penjualan pertama, Sedang untuk 70%–90%, dan Lambat untuk 10% sisanya atau belum terjual.
  - **Unggah berkas CSV atau Excel:** tidak dimasukkan ke paket utama. Pembaruan data dilakukan lewat koneksi PostgreSQL baca-saja (`dashboard/app.py` dan `analisis/lokal.cjs`) atau penggantian berkas CSV di `handoff/`.

## Klasifikasi permintaan dan prioritas jahit

[Model DS](analisis/model_prediksi.py) memperkirakan peluang total permintaan pembeli `UMUM` mencapai dua unit atau lebih per SKU dalam empat minggu (`prioritas_jahit_4m`). Setelah klasifikasi, kami memakai stok saat ini dan batas minimum dari prakiraan AI untuk menentukan [prioritas jahit](handoff/README.md#prioritas-jahit-dan-status-stok).

Untuk 7 Desember 2026 sampai 3 Januari 2027, [hasil DS](handoff/ds_stockout_risk_predictions.json) mencatat 4 SKU berprioritas `TINGGI`, 18 `SEDANG`, dan 379 `RENDAH`. Empat SKU teratas mencakup tiga produk berstatus `KRITIS` dan satu produk berstatus `MENIPIS` (`SKU-0398`). Jumlah di dasbor web dapat berubah saat stok atau filter jenjang berubah.

### Evaluasi model

Kami membandingkan Logistic Regression, Random Forest, dan HistGradientBoosting dengan dan tanpa fitur musiman di scikit-learn (`random_state=42`). Fitur tambahan mencakup siklus mingguan, puncak Juli, permintaan tahun sebelumnya, serta pangsa penjualan dan kelompok ABC historis. Skrip menguji kebocoran data dengan mengubah data periode mendatang dan memeriksa apakah fitur sebelumnya tetap sama.

Logistic Regression dengan fitur tambahan terpilih pada validasi 2025 (F1 0,6012, ambang 0,25). [Perbandingan model](analisis/bukti/ablation_feature_engineering_ds.csv) memakai data uji 2026 yang terpisah.

| Metrik uji 2026 | Tanpa fitur musiman | Dengan fitur tambahan |
| --- | ---: | ---: |
| F1 | 0,3946 | 0,5685 |
| PR-AUC | 0,3888 | 0,6210 |
| ROC-AUC | 0,7132 | 0,8412 |

## Sumber dan batas penggunaan data

Dataset 401 SKU yang dipakai bersama oleh tim Data Science, AI, dan Full-Stack disusun melalui tahapan berikut:

1. **Katalog dan daftar harga toko (`PR #6` / `4ee7ece`, 3 Des 2026):** Master **401 SKU** (`397 pcs` pakaian dan `4 bks` atribut; 13 kategori, 15 kelompok jenjang katalog, 50 ukuran) disalin dari katalog, daftar harga grosir 2026, dan catatan gudang Toko Seragam Asis Amal Mulia Family. Seluruh **401/401** kolom identitas SKU (kode, kategori, varian, nama lengkap, jenjang, ukuran, satuan) serta **397/401** harga grosir (`wholesale_price`) sama dengan data PR #6. Hanya **4 SKU atribut (`SKU-0398`–`SKU-0401`, satuan `bks`)** yang awalnya belum memiliki harga lalu dilengkapi harga grosir `Rp 80.500–Rp 125.000` dan eceran `Rp 95.000–Rp 175.000`.
2. **Simulasi transaksi 4 tahun (`PR #18` / `c90a886`, 8 Des 2026):** Catatan kasir dari PR #6 hanya mencakup 18,5 bulan (`2 Jan 2024 – 12 Jul 2025`, 3.043 nota) dan banyak nota tidak merinci ukuran. Rentang itu terlalu pendek untuk fitur musiman tahunan (`lag 52` dan `lag 104` minggu) serta pembagian validasi 2025 dan uji 2026. Di PR #18, Saputra membuat simulasi terkalibrasi 4 tahun (`2 Jan 2023 – 6 Des 2026`, `1.315` hari aktif, `8.381` nota, `13.531` baris item, `26.779` unit = `26.105 pcs` + `674 bks`, nilai penjualan `Rp 2.714.543.750`). Berkas di `data-science/handoff/` dan `ai-service/dataset/` isinya sama persis.
3. **Angka yang tampak dari berkas CSV `handoff/`:**
   - **Harga dan aturan grosir:** harga eceran berada di rentang `Rp 67.500–Rp 245.000` (median potongan grosir `29,1%`). Aturan harga grosir tetap di minimal 11 unit per baris barang (`min_wholesale_qty = 11`, sehingga `price_type = WHOLESALE` selalu berlaku saat `quantity >= 11`). Porsi grosir mencapai `37,4%` pada `pcs` dan `9,6%` pada `bks` selama 4 tahun, serta `40,0%` pada `pcs` untuk Mei–Oktober 2026.
   - **Volume tahunan dan lonjakan tahun ajaran baru:** tahun 2023 mencatat `2.025` nota (`6.493` unit), 2024 mencatat `1.986` nota (`6.256` unit), 2025 mencatat `2.225` nota (`6.702` unit), dan 2026 sampai 6 Desember mencatat `2.145` nota (`7.328` unit). Rata-rata penjualan pakaian pada puncak Mei–Juli mencapai `1.170,5` pcs/bulan (`3,40×` rata-rata Agustus–April sebesar `343,9` pcs/bulan). Rata-rata bulan Juli mencapai `1.842,8` pcs (`5,36×` bulan biasa), sedangkan Juli 2026 mencapai `2.383` pcs (`5,91×` rata-rata September–Oktober sebesar `403,5` pcs). Toko tutup (`0` transaksi) setiap `1 Januari` dan `25 Desember`.
   - **Kode pembeli dan pembayaran:** terdapat `24` kode pembeli anonim tanpa nama, nomor telepon, atau identitas pembeli. Kode `UMUM` mencakup `8.032` nota (`95,8%` nota, `58,4%` unit, `65,7%` omzet), `PG-01`–`PG-21` mencakup 21 mitra grosir (`299` nota, `36,3%` unit, `29,9%` omzet), dan `SEK-01`–`SEK-02` mencakup 2 sekolah (`50` nota, `5,3%` unit, `4,4%` omzet; gabungan mitra menyumbang `38,8%` omzet 2026). Cara bayar terdiri dari `Tunai` (`85,1%`), `Transfer` (`5,6%`), `Debit` (`4,9%`), dan `QRIS` (`4,3%`).
   - **Stok awal:** kolom `current_stock` pada `products.csv` berkisar `1–24` unit (median `6`) sebagai posisi saldo per 6 Desember 2026.
4. **Batasan data:** Skrip pembuat transaksi 2023–2026 dikelola Saputra di luar folder `data-science/`. Berkas CSV tidak memiliki penanda baris asli atau sintetis, dan tidak ada tabel riwayat barang masuk (`stock_movements`) untuk 401 SKU ini. Paket lama `v4` (750 varian) tidak pernah digabung dan hanya dipakai terpisah pada analisis hari habis di bagian ketiga notebook. Semua angka di sini adalah data simulasi, bukan klaim hasil penjualan nyata toko.

| Sumber | Pemakaian | Batas |
|---|---|---|
| Buku kasir dan katalog toko | Acuan penyusunan 401 SKU, 397/401 harga grosir, pola musiman, dan waktu tunggu 7/14 hari | Foto katalog, transkripsi mentah, dan nilai nota asli disimpan secara privat di luar repositori. |
| Simulasi `v4` tim, Mei–Oktober 2026 | 750 varian, 4.730 nota, 10.505 mutasi (`saldo = awal + masuk − terjual + koreksi`). Di repo publik hanya ada ringkasan hari habis (`bukti/ringkasan_v4_sintetis.csv`). | Benih 20261124, asumsi masuk sekolah 13 Juli 2026, faktor skala 1,85, target 40% grosir pakaian. Khusus `v4`, tidak digabung dengan 401 SKU. |
| `handoff/` versi Putra, 2 Jan 2023 – 6 Des 2026 | Data utama aplikasi dan grafik: 401 SKU (`397 pcs`, `4 bks`), 8.381 nota, 13.531 baris item. Isinya sama persis dengan `ai-service/dataset/*.csv` dan dimuat lewat `backend/scripts/seed-ds-data.js`. | Data sintetis terkalibrasi dari katalog PR #6. Skrip generator berada di luar `data-science/`; tidak ada penanda asli/sintetis per baris maupun riwayat `stock_movements`. |
| Hasil pengujian lokal (`analisis/bukti/`) | `stok_prediksi.csv` (prediksi mulai 7 Des 2026), `uji_katalog_20.csv` (20 SKU acak), `uji_saldo_100.csv` (100 transaksi acak dan batas stok 0), `rekonsiliasi.csv`, `mutasi_api.csv`, `muat_ulang.csv`, `uji_tampilan.csv` (52 uji di 4 lebar layar). | Stok saat impor sudah berupa saldo akhir, jangan dikurangi lagi dengan penjualan lama. Semua angka adalah hasil uji demo lokal. |

Nama dalam tampilan hanya membuang singkatan “Uk.”, sedangkan kode SKU dan ukuran tetap utuh. Ambang grosir 11 mengikuti tiap produk. Catatan bebas dan kode pelanggan tidak ditampilkan di dashboard.

## Menjalankan ulang

Ekstrak atau clone proyek dengan susunan folder utuh. Mulai dari **`data-science/analisis`** dengan Python 3.11–3.14. Jalankan tanpa opsi `-O` agar semua `assert` aktif. Perintah berikut untuk Windows PowerShell:

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe olah.py
.\.venv\Scripts\python.exe model_prediksi.py
.\.venv\Scripts\python.exe tampil.py
.\.venv\Scripts\python.exe uji_katalog_20.py
.\.venv\Scripts\python.exe uji_saldo_100.py
.\.venv\Scripts\python.exe -m jupyter lab Analisis.ipynb
~~~

Untuk mengekspor ulang HTML dari notebook yang sudah dijalankan dan disimpan, jalankan `jupyter nbconvert --to html --no-input --output-dir hasil Analisis.ipynb`.

- [Data mingguan per SKU](analisis/hasil/pemisahan.csv) memakai kunci `(week_start, sku_code)` dan penanda `sumber_data = 'sintetis'`. [Data latih](analisis/hasil/train_sku_mingguan.csv.gz) mencakup 107 minggu (42.907 baris) dan [data uji](analisis/hasil/test_sku_mingguan.csv.gz) mencakup 48 minggu (19.248 baris). Agregatnya cocok dengan data mingguan di [dataset AI](../ai-service/dataset/). Jangan memakai stok saat ini sebagai fitur masa lalu.
- Untuk demo dengan PostgreSQL lokal, ikuti [panduan impor backend](../backend/README.md#tanpa-docker). Jalankan prakiraan AI setelah impor untuk memperbarui nilai awal `min_stock = 1` dan `order_up_to = 2`. Untuk memperbarui peluang permintaan DS, jalankan `model_prediksi.py` sesuai langkah di atas.
- **Dasbor Streamlit (`dashboard/app.py`):** lihat [`dashboard/README.md`](dashboard/README.md) untuk menjalankan di komputer lokal (`streamlit run data-science/dashboard/app.py`) atau menayangkan lewat HTTPS di Streamlit Community Cloud, lalu isi `VITE_STREAMLIT_URL` di frontend.
- **Dasbor HTML dengan DB lokal (`analisis/lokal.cjs`):** isi `DS_LOCAL_URL` ke PostgreSQL pada `127.0.0.1` dengan akun baca-saja, jalankan `node lokal.cjs`, dan buka `http://127.0.0.1:8765/`. Jika database lokal tidak dapat dihubungi, server tetap membalas HTTP 200 dalam **mode cadangan** (salinan terakhir atau `hasil/Dashboard.html`) lengkap dengan pesan peringatan dan jam sinkronisasi terakhir. Jalankan `node uji_lokal_fallback.cjs` untuk menguji perilaku ini. Alat lokal ini tidak memakai login, jangan dibuka ke jaringan publik.
- **Uji API (`analisis/uji_api.py`):** khusus database lokal sekali pakai dengan `DS_API` (`http://127.0.0.1:...`), `DS_TOKEN`, dan `DS_DB_SEMENTARA=YA`. Jangan menyimpan token di berkas proyek.
- **Uji tampilan (`analisis/uji_tampilan.cjs`):** pasang `playwright-core` (misalnya `npm install --no-save playwright-core` atau lewat `NODE_PATH`), lalu jalankan `node uji_tampilan.cjs` untuk memeriksa 52 skenario pada lebar **360, 390, 1280, dan 1366 piksel** serta memperbarui `bukti/uji_tampilan.csv` dan tangkapan layar.
- **Audit sumber privat (`analisis/audit_sumber.py`):** opsional, jalankan `python audit_sumber.py "<folder_nyata>" "<folder_v4>"`. Keluarannya hanya disimpan di `analisis/privat/` yang diabaikan Git.

## Status uji pemilik dan tindak lanjut

- **Demo dan penilaian pemilik ([`analisis/Validasi.md`](analisis/Validasi.md)):** berstatus **Menunggu UAT**. Tiga tugas mandiri (target waktu di bawah 1 menit dan skor minimal 4/5) serta pengecekan kewajaran pola bersama Ibu Iis dijadwalkan pada sesi demo.
- **Temuan satuan dan `VITE_STREAMLIT_URL` ([`analisis/Temuan-FS.md`](analisis/Temuan-FS.md)):** temuan 6 berkas frontend yang sebelumnya memakai label statis `pcs` pada angka gabungan `pcs + bks` telah diperbaiki menjadi `unit` pada `PR #25` (`61dad2f`); langkah penyambungan `VITE_STREAMLIT_URL` siap digunakan saat dasbor Streamlit ditayangkan online.
- **Log pengujian tim ([`analisis/Log-Pengujian-Google-Sheets.csv`](analisis/Log-Pengujian-Google-Sheets.csv)):** siap diimpor ke Google Sheets pengujian tim dan mencakup TEST-01 sampai TEST-16 (termasuk audit zero-leakage dan ablasi model prediksi DS).
