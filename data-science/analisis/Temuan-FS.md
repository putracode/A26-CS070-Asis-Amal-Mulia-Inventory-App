# Catatan untuk Full-Stack: Label Satuan `pcs` dan `VITE_STREAMLIT_URL`

**Dapat direproduksi pada `dev` (`a751d52` dan `29e86f7`), diperbarui 18 Desember 2026 di lingkungan lokal.** Kami tidak mengubah kode di `frontend/` maupun `backend/`.

## 1. Label satuan `pcs` pada angka gabungan (`pcs` + `bks`)

### Langkah pengecekan

1. Muat tiga CSV `data-science/handoff/*.csv` ke PostgreSQL demo kosong (`npm run seed:ds`). Jalankan prediksi mulai 7 Desember 2026. Buka Dasbor pada 14 Desember 2026 waktu Jakarta, saat kartu 30 hari merangkum 15 November–14 Desember.
2. Kartu **“Unit terjual”** menampilkan **130 pcs**. Dari rincian item penjualan, isinya adalah **99 potong (`pcs`) + 31 bungkus (`bks`)**. Backend menjumlahkan `total_qty` lintas satuan untuk `meta.totalItems`, lalu halaman React menempelkan label statis `pcs`.
3. Catat penjualan 5 potong `SKU-0001` pada 8 Desember lewat API lalu muat ulang. Kartu berubah menjadi **135 pcs** (sebenarnya 104 potong + 31 bungkus), dan jumlah kritis naik dari 3 ke 4. Sesudah 20 potong masuk, jumlah kritis kembali ke 3 dan jumlah terjual tetap.
4. Bagian Analisis untuk tiga periode sudah cocok angkanya dengan hitungan kami (Mei–Oktober berisi 5.302 unit gabungan, yaitu 5.193 potong dan 109 bungkus), tetapi masih memakai label `pcs`. Lihat `bukti/react.csv`, `bukti/react_transaksi.csv`, dan `bukti/rekonsiliasi.csv`.

### Enam berkas pada lima halaman frontend yang terdampak (`dev` `29e86f7`)

Pada `PR #22`, tabel transaksi dan prediksi dipisah ke `SalesTable.jsx` serta `ForecastTable.jsx`. Label statis `pcs` untuk angka gabungan masih ditemukan pada 6 berkas berikut:

| No | Berkas frontend | Baris | Bagian yang masih menulis `pcs` |
| :---: | :--- | :--- | :--- |
| 1 | `frontend/src/pages/app/Dashboard.jsx` | `270, 501, 503` | Judul rencana restok (`Siapkan {totalUnits} pcs`), kartu `Unit terjual` (`data.now.totalItems`), dan pembanding 30 hari sebelumnya (`data.before.totalItems`). |
| 2 | `frontend/src/components/AnalysisSection.jsx` | `150, 170, 284` | Ringkasan dan `aria-label` grafik penjualan bulanan (`pcs`) serta subjudul produk terlaris (`per ukuran · pcs`). |
| 3 | `frontend/src/pages/app/Sales.jsx` | `436, 543, 859, 897` | Ringkasan keranjang, label subtotal, kartu `Item terjual` (`totalItems`), dan notifikasi potong stok (`banner.pcs`) saat keranjang memuat barang `bks`. |
| 4 | `frontend/src/components/SalesTable.jsx` | `89, 107` | Ringkasan cadangan item (`row.qtyNum pcs`) serta kolom jumlah (`qty`) pada tampilan dan ekspor riwayat transaksi. |
| 5 | `frontend/src/pages/app/Forecast.jsx` | `118, 176, 419` | Total prediksi bulanan (`totalPredictedUnits`), kalimat puncak mingguan, dan total draf pesanan (`selectedUnits`). |
| 6 | `frontend/src/pages/app/StockIn.jsx` | `798` | Ringkasan total barang masuk bulanan (`monthSummary.qty`). |

### Usulan perbaikan

- Untuk nilai gabungan lintas satuan, pakai label **“unit”** dan tampilkan rincian `potong` serta `bungkus`. Jangan mengubah `bks` menjadi `pcs` tanpa data isi per bungkus.
- Cek juga kalimat Smart Insight yang menulis `pcs` pada total gabungan.
- Jangan menyamakan angka pembeli mitra (`PG-xx` dan `SEK-xx`) dengan angka grosir (`WHOLESALE`), karena kelompok pelanggan dan jenis harga dicatat terpisah.

~~~sql
SELECT p.unit, SUM(ti.quantity) AS terjual
FROM transaction_items ti
JOIN transactions t ON t.id=ti.transaction_id
JOIN products p ON ti.product_id=p.id
WHERE t.transaction_date BETWEEN DATE '2026-11-15' AND DATE '2026-12-14'
GROUP BY p.unit;
~~~

**Patokan uji ulang:** pada data awal 15 November–14 Desember 2026 tampil **“130 unit”** dengan rincian **99 potong dan 31 bungkus**. Sesudah penjualan 5 potong `SKU-0001`, angka naik menjadi **135 unit** (104 potong dan 31 bungkus).

## 2. Draf laporan bug GitHub

Salin draf berikut saat membuat GitHub Issue di repositori tim:

- **Title:** `[Frontend][Bug] Label statis "pcs" pada agregat satuan campuran (pcs + bks) di 6 berkas pada 5 halaman frontend`
- **Labels:** `bug`, `priority: medium`, `frontend`
- **Deskripsi:**
  Enam berkas pada lima halaman frontend (dicek pada `dev` `29e86f7`) menempelkan label statis `pcs` pada total kuantitas gabungan yang mencampur `pcs` (pakaian) dan `bks` (atribut/topi, 4 SKU: `SKU-0398`–`SKU-0401`). Pada periode 15 Nov–14 Des 2026, kartu Dasbor menampilkan `130 pcs`, padahal rincian sebenarnya adalah `99 potong + 31 bungkus`.
- **Berkas terdampak:**
  - `frontend/src/pages/app/Dashboard.jsx` (L270, L501, L503)
  - `frontend/src/components/AnalysisSection.jsx` (L150, L170, L284)
  - `frontend/src/pages/app/Sales.jsx` (L436, L543, L859, L897)
  - `frontend/src/components/SalesTable.jsx` (L89, L107)
  - `frontend/src/pages/app/Forecast.jsx` (L118, L176, L419)
  - `frontend/src/pages/app/StockIn.jsx` (L798)
- **Kriteria selesai:**
  - Angka gabungan lintas satuan memakai label `unit` (disertai rincian `potong` dan `bungkus` bila ruang mencukupi).
  - Baris per SKU tetap memakai satuan asli produk (`pcs` atau `bks`).
  - Pengecekan ulang tiga periode (`bukti/react.csv` dan `bukti/react_transaksi.csv`) cocok tanpa label satuan yang tercampur.

## 3. Penyambungan `VITE_STREAMLIT_URL` ke dasbor Streamlit

- `frontend/src/components/AnalysisSection.jsx` (baris `11` dan `438–453`, tombol di `L443–449` dan label di `L445`) sudah memiliki tombol **“Dasbor lengkap (Streamlit)”** yang membaca `VITE_STREAMLIT_URL`.
- Aplikasi Streamlit sudah siap di **`data-science/dashboard/app.py`** dengan panduan di `data-science/dashboard/README.md`. Aplikasi ini bisa berjalan dengan PostgreSQL langsung beserta mode cadangan otomatis maupun dari berkas CSV lokal.
- Saat deploy frontend, tambahkan `VITE_STREAMLIT_URL` ke `.env.example` atau `frontend/.env.example`, lalu isi dengan alamat HTTPS Streamlit Community Cloud supaya tombol di halaman Analisis langsung aktif.
