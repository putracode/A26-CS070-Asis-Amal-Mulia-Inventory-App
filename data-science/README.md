# A26-CS070 · Data Science untuk Asis Amal Mulia

**14 Desember 2026 · acuan dev a751d52 · data demo sintetis**

Pemilik perlu menentukan apa yang diproduksi dan kapan. Buku kasir belum cukup rinci untuk menghitung kebutuhan setiap ukuran. Kami memakai data aplikasi untuk menguji alur keputusan dan memisahkan bukti dari buku asli.

## Mulai di sini

1. Unduh folder proyek dan buka [dashboard](analisis/hasil/Dashboard.html) dengan Chrome atau Edge dari file lokal. GitHub menampilkan kode sumber HTML. Secara bawaan periode Mei–Oktober 2026. Ubah tanggal, jenjang atau jenis untuk menyaring penjualan. Ketik kode di tabel dan pilih urutan paling mendesak atau paling lambat. Di HP, geser tabel ke samping untuk melihat sasaran dan tambahan.
2. Baca [analisis dengan grafik](analisis/hasil/Analisis.html) atau buka [notebook](analisis/Analisis.ipynb). Lima pertanyaannya mencakup barang cepat dan lambat, puncak penjualan, kehabisan stok, pembelian grosir dan jumlah tambahan per ukuran.
3. Gunakan [laporan satu halaman](analisis/hasil/Laporan-Pemilik.pdf) untuk demo. Templat cetak ada di analisis/pemilik.html. Cetak A4 tanpa margin, aktifkan latar dan matikan header browser. Angka dokumen ini khusus versi data tersebut.
4. Buka [status dan bukti](analisis/Status-DS.csv), [kamus](analisis/Kamus-data.csv) dan [lembar uji pemilik](analisis/Validasi.md). Setiap berkas bukti menjelaskan skenario yang berbeda. Kolom tanggal uji penjualan berbeda dari tanggal awal prediksi.

**Ringkasan enam bulan** — 1.644 nota, 5.193 potong pakaian, 109 bungkus. API menampilkan gabungannya sebagai 5.302 unit. Atasan panjang SMA ukuran S paling laku (125 potong). Juli mencatat 2.383 potong. Saran jumlah jahit per ukuran tetap perlu dicek karena skor prediksi bulanan per SKU hanya 16,3%. Skor kategori 81,2% dan total 88,3% berasal dari ai-service/forecasting/models/evaluation_summary.json. Skor dihitung sebagai 100% dikurangi WAPE dalam persen untuk unit pembeli umum, periode uji Januari–November 2026. Layanan 95% adalah target terpisah.

## Sumber dan batas penggunaan

| Sumber | Pemakaian | Batas |
|---|---|---|
| Buku kasir dan katalog toko | Acuan tim untuk pemeriksaan data dan asumsi | Berkas sumber, harga hasil transkripsi dan nilai nota asli disimpan secara privat. |
| Simulasi v4 tim, Mei–Oktober 2026 | 750 varian, 4.730 nota, 10.505 mutasi. Saldo = awal + masuk − terjual + koreksi fisik. Di sini hanya tersedia distribusi hari tanpa stok. | Benih 20261124, asumsi masuk sekolah 13 Juli 2026, bobot permintaan per produk dan ukuran, faktor skala 1,85, target 40% grosir pakaian. Aturan ini khusus generator v4. |
| handoff versi Putra, 2 Jan 2023 – 6 Des 2026 | 401 SKU, 8.381 nota, 13.531 baris item. Dipakai oleh FS dan AI serta grafik utama. | Data sintetis terkalibrasi berdasarkan sumber toko. Asal per baris dan proporsi campuran tidak tersedia. Jumlah di dashboard tidak digabung dengan v4 atau buku asli. |
| Hasil aplikasi lokal | stok_prediksi.csv berisi keluaran produk setelah prediksi mulai 7 Des 2026. mutasi_api.csv dan muat_ulang.csv adalah skenario uji tersendiri. | Stok saat impor sudah berupa saldo. Jangan menguranginya lagi dengan penjualan lama. Tidak ada histori stok masuk yang lengkap untuk 401 SKU. |

Nama dalam tampilan hanya membuang “Uk.”. Kode dan ukuran tetap ada. Ambang grosir 11 tetap mengikuti produk. Nilai rupiah untuk pemeriksaan keuangan internal tidak ditampilkan sebagai ramalan di dashboard. Catatan bebas dan kode pelanggan tidak tampil di dashboard. Hanya simulasi dan hasil pengujian demo yang disertakan.

## Menjalankan ulang

Ekstrak paket dengan susunan folder utuh. Mulai dari **data-science/analisis** dengan Python 3.11–3.14. Gunakan lingkungan virtual baru. Perintah berikut untuk Windows PowerShell.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe tampil.py
.\.venv\Scripts\python.exe -m jupyter lab Analisis.ipynb
~~~

Pilih kernel dari lingkungan ini dan jalankan semua sel. Untuk mengekspor ulang HTML dari notebook yang sudah dijalankan dan disimpan, gunakan `jupyter nbconvert --to html --no-input --output-dir hasil Analisis.ipynb`. Pemeriksaan memakai assert. Jalankan tanpa opsi optimasi -O. Narasi dan angka pembanding disusun untuk versi ini. Jika dataset diganti, tinjau kembali bukti, narasi serta ambang tanggal.

- **AI** — gunakan hasil/train_sku_mingguan.csv.gz dan hasil/test_sku_mingguan.csv.gz dengan pandas.read_csv. Kunci gabungan week_start dan sku_code. Senin 18 Des 2023 hingga 29 Des 2025 untuk latih dan 5 Jan hingga 30 Nov 2026 untuk uji. Awal 2023 menyediakan riwayat tambahan. Jangan memakai kolom stok saat ini sebagai fitur masa lalu. Salinan ai-service/dataset memuat dua berkas mingguan yang diperlukan. Ketiga CSV dasar dibandingkan dengan padanannya di repo penuh ketika tersedia.
- **FS** — pada salinan proyek lengkap gunakan PostgreSQL lokal kosong khusus demo dan konfigurasi backend/.env.example. Dari backend jalankan npm ci, npm run migrate up, lalu npm run seed:ds. Periksa jumlah baris sesuai tabel. Jalankan AI dan backend sesuai README masing-masing. Jalankan prediksi setelah impor karena batas awal 1 dan sasaran 2 masih bawaan. Tabel aplikasi membaca harga dari produk. Hindari menjalankan pengujian mutasi di data bersama.
- **Dashboard tersambung** — dari analisis, gunakan Node dengan pg dari backend atau npm install --no-save pg. Tetapkan DS_LOCAL_URL ke alamat PostgreSQL demo pada 127.0.0.1 dengan akun baca saja melalui lingkungan lokal. Jalankan `node lokal.cjs`, buka http://127.0.0.1:8765/ dan pilih tanggal yang mencakup transaksi. Muat ulang untuk data baru. Hentikan dengan Ctrl+C. Ini alat demo lokal tanpa login, jangan buka ke jaringan. Mode HTML biasa memakai data tetap dan dapat dibuka tanpa server.
- **Uji API** — uji_api.py membutuhkan basis data sekali pakai pada seed baru, backend lokal dengan layanan AI, DS_API berisi URL backend pada 127.0.0.1, DS_TOKEN berisi token sesi uji, DS_DB_SEMENTARA bernilai YA. Skrip menulis hasil prediksi, satu penjualan dan satu stok masuk serta memperbarui CSV bukti. Jangan menyimpan token di berkas proyek. Panggil dengan python uji_api.py hanya untuk mengulang skenario tersebut.
- **Audit sumber opsional** — python audit_sumber.py "direktori nyata" "direktori paket data_v4" memakai transkripsi privat dan paket lama. Keluaran audit disimpan di analisis/privat yang diabaikan Git. Jalankan notebook publik tanpa data privat. Nominal penjualan di API transaksi berlaku sesuai periode, sedangkan summary pada /insights berisi angka global. Bandingkan periode dengan meta transaksi dan smartInsight.metrics. Untuk jenjang, dashboard DS memakai label persis, sedangkan API produk terlaris dapat memakai pencocokan sebagian.

Koordinasi dengan Putra dan tim Full-Stack sudah dilakukan. Validasi pola bersama pemilik dan penilaian UAT direncanakan saat demo. Pengujian di sini dilakukan secara lokal.

## Bukti tambahan

- [Temuan satuan di aplikasi React](analisis/Temuan-FS.md). Sudah diuji di React lokal untuk tiga periode, termasuk transaksi baru setelah muat ulang. Label pcs pada nilai campuran perlu ditinjau FS. Lihat bukti/react.csv dan bukti/react_transaksi.csv.
- Uji tampilan lokal dapat diulang dengan npm install --no-save playwright-core lalu node uji_tampilan.cjs dari folder analisis. Jika lokasi Chrome berbeda, tetapkan CHROME ke lokasi executable. Perintah ini memperbarui bukti tampilan.
