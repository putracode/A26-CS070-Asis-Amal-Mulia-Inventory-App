# Data Science · Asis Amal Mulia

Pemilik toko perlu menentukan ukuran seragam yang harus dijahit lebih dulu. Buku kasir sering hanya mencatat total nota. Tim Data Science mengolah data per varian dan ukuran (SKU) untuk melihat pola penjualan, memeriksa stok dan menentukan prioritas produksi.

**Angka penjualan dan stok di bawah berasal dari simulasi.** Cocokkan rekomendasi dengan stok fisik, pesanan pasti dan jahitan yang masih berjalan sebelum mengambil keputusan.

| Tujuan | Berkas |
| --- | --- |
| Membaca rekomendasi dalam satu halaman | [Laporan pemilik](analisis/hasil/Laporan-Pemilik.pdf) |
| Memeriksa metode, grafik dan hasil perhitungan | [Notebook analisis](analisis/Analisis.ipynb) atau [ekspor HTML](analisis/hasil/Analisis.html) |
| Menyaring penjualan dan mencari SKU | [Dasbor HTML](analisis/hasil/Dashboard.html) |
| Menggunakan data di aplikasi | [Kamus data](analisis/Kamus-data.csv) dan [kontrak CSV dan JSON](handoff/README.md) |
| Menelusuri hasil uji | [Log pengujian](analisis/Log-Pengujian.csv) dan [panduan uji pemilik](analisis/Validasi.md) |

## Pertanyaan bisnis dan hasil analisis

Pada Mei–Oktober 2026, simulasi mencatat **1.644 nota** dengan 5.193 potong pakaian dan 109 bungkus atribut. Aplikasi menampilkan jumlah gabungannya sebagai **5.302 unit**.

| Pertanyaan | Temuan dan tindakan |
| --- | --- |
| Ukuran mana yang cepat atau lambat terjual? | Atasan panjang SMA ukuran S (`SKU-0080`) terjual 125 potong. Periksa ketersediaan 23 varian yang belum terjual sebelum memutuskan untuk menjahit lagi. |
| Kapan permintaan memuncak? | Juli mencapai 2.383 potong. Siapkan bahan sebelum lonjakan akhir Juni karena waktu produksi naik dari 7 menjadi 14 hari pada Mei–Juli. |
| Ukuran mana yang perlu diperiksa? | Pada posisi stok 6 Desember dan prakiraan mulai 7 Desember, 3 SKU berstatus kritis dan 17 menipis. Periksa dahulu `SKU-0247`, `SKU-0355` dan `SKU-0400`. |
| Berapa porsi penjualan grosir? | Sebanyak 2.075 potong pakaian (40,0%) terjual dengan harga grosir. Pisahkan alokasi pesanan besar dari stok eceran. |
| Berapa tambahan per ukuran? | Saat saldo mencapai batas minimum atau lebih rendah, tambahkan selisih menuju sasaran stok. Contohnya, `SKU-0247` tersisa 1 potong dengan sasaran 3, sehingga usul tambahannya 2 potong. |

Batas minimum dan sasaran stok mengikuti [prakiraan tim AI](../ai-service/forecasting/pipeline.py) untuk 30 dan 37 hari. Pada uji Januari–November 2026, [skor bulanan](../ai-service/forecasting/models/evaluation_summary.json) pembeli umum (100% dikurangi WAPE) mencapai 88,3% untuk total toko dan 16,3% per SKU. Gunakan angka agregat untuk merencanakan kapasitas dan cek ulang jumlah per ukuran.

## Sumber dan batas penggunaan data

- **Katalog toko.** Daftar harga, catatan gudang dan buku kasir menjadi acuan bagi 401 SKU (397 pakaian dan 4 atribut). Tim melengkapi harga empat atribut yang kosong. Foto dan nota asli disimpan di luar repositori.
- **Transaksi simulasi.** Buku kasir mencakup 18,5 bulan dan tidak selalu merinci ukuran. Untuk mempelajari pola tahunan, tim menyusun simulasi 2 Januari 2023 hingga 6 Desember 2026 berdasarkan katalog, pola musiman dan ambang harga grosir 11 unit per baris. Tiga CSV di [handoff](handoff/) memuat 401 SKU, 8.381 nota dan 13.531 baris barang. Isinya identik dengan tiga berkas bernama sama di [dataset AI](../ai-service/dataset/). Skrip pembuat transaksi tidak disertakan.
- **Riwayat stok.** `current_stock` adalah saldo akhir. Data utama tidak memuat riwayat barang masuk. Untuk mengkaji hari tanpa stok, notebook memakai [ringkasan simulasi v4](analisis/bukti/ringkasan_v4_sintetis.csv) secara terpisah (750 varian, 4.730 nota, 10.505 mutasi, benih 20261124). Hari tanpa stok saja belum menunjukkan jumlah permintaan yang gagal terpenuhi.

## Pengolahan dan integrasi

[`olah.py`](analisis/olah.py) memeriksa kunci, nilai kosong, relasi antartabel, harga, satuan dan total nota. Skrip membentuk data mingguan per SKU, mengisi minggu tanpa penjualan dengan nol dan mencocokkan agregat dengan data tim AI. [Pembagian waktu](analisis/hasil/pemisahan.csv) mencakup [107 minggu latih](analisis/hasil/train_sku_mingguan.csv.gz) dan [48 minggu uji](analisis/hasil/test_sku_mingguan.csv.gz).

Aplikasi React menerima analisis dan prioritas jahit melalui [API backend](../docs/api-contract.md#prediksi-ds-di-backend). Backend membaca peluang permintaan dari JSON dan menghitung ulang prioritas berdasarkan stok terbaru. Perubahan stok tidak melatih ulang model.

Dua dasbor pendamping berjalan **lokal**. Unduh [Dashboard.html](analisis/hasil/Dashboard.html) dan buka langsung di peramban untuk menyaring periode, jenjang dan jenis produk. Data tersimpan di dalam HTML. [Streamlit](dashboard/README.md) menyediakan analisis tambahan dengan CSV atau PostgreSQL dan tidak di-deploy.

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

## Menjalankan ulang

Gunakan salinan repositori lengkap dan Python 3.11–3.14. Dari folder `data-science/analisis`, jalankan perintah PowerShell berikut tanpa opsi `-O` agar pemeriksaan data aktif. Skrip menulis ulang hasil analisis, model, JSON prediksi dan dasbor HTML di salinan tersebut.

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

## Pengujian

- [Uji data](analisis/hasil/uji_negatif.csv) mendeteksi lima kesalahan buatan. [Uji saldo](analisis/bukti/uji_saldo_100.csv) mencakup 100 transaksi acak dan tiga kondisi batas.
- [Rekonsiliasi](analisis/bukti/rekonsiliasi.csv) dan [hasil React](analisis/bukti/react.csv) mencakup Mei–Oktober, Juni–Agustus dan Oktober 2026.
- [52 pemeriksaan tampilan](analisis/bukti/uji_tampilan.csv) hanya mencakup `Dashboard.html` pada 360, 390, 1280 dan 1366 piksel. Untuk mengulangnya, gunakan Node.js dengan `playwright-core` dan Chrome atau Edge, lalu jalankan `node uji_tampilan.cjs`. Atur `CHROME` ke lokasi peramban jika perlu.
- [Uji API](analisis/uji_api.py) mengubah transaksi. Gunakan database lokal sekali pakai dengan `DS_API` pada `http://127.0.0.1`, `DS_TOKEN` dan `DS_DB_SEMENTARA=YA`.
- Uji penerimaan pemilik (UAT) masih menunggu demo UMKM pada 24–31 Desember 2026.

## Kontributor

Adam Himawan dan Reza Prasetiyo Syahputra mengerjakan analisis dan validasi data bersama tim Full-Stack dan Gen AI. Lihat [pembagian peran tim](../README.md) untuk rincian tanggung jawab.
