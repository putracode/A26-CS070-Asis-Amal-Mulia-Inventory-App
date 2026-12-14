# Label satuan pada kartu jumlah terjual

**Dapat direproduksi pada dev a751d52, 14 Desember 2026, lingkungan lokal.** Tidak ada perubahan pada kode aplikasi.

## Langkah pengecekan

1. Muat tiga CSV handoff ke PostgreSQL demo kosong. Jalankan prediksi dengan awal 7 Desember. Buka Dasbor pada 14 Desember 2026 waktu Jakarta. Kartu 30 hari merangkum 15 November–14 Desember.
2. Kartu “Unit terjual” menampilkan **130 pcs**. Dari item penjualan, **99 potong + 31 bungkus**. Backend menjumlahkan total_qty untuk meta.totalItems. Dashboard.jsx membubuhkan label pcs pada nilai gabungan.
3. Catat penjualan 5 potong SKU-0001 pada 8 Desember lewat API lalu muat ulang. Kartu menjadi 135 pcs, sebenarnya 104 potong + 31 bungkus. Jumlah kritis naik dari 3 ke 4. Sesudah 20 potong masuk, jumlah kritis kembali 3 dan jumlah terjual tetap.
4. Bagian Analisis dengan filter semua jenjang cocok secara numerik untuk tiga periode. Mei–Oktober berisi 5.302 unit campuran. Rinciannya 5.193 potong dan 109 bungkus. Lihat bukti/react.csv, bukti/react_transaksi.csv dan bukti/rekonsiliasi.csv.

## Usulan untuk FS

Untuk nilai gabungan, gunakan label “unit” dan tampilkan rincian berdasarkan satuan. Jangan mengonversi bungkus menjadi potong tanpa data isi per bungkus. Cek juga pembanding 30 hari sebelumnya dan kalimat Smart Insight yang menggunakan pcs. Angka pembeli mitra tidak bisa dipakai sebagai angka grosir karena kelompok pelanggan dan harga adalah dua atribut berbeda.

~~~sql
SELECT p.unit, SUM(ti.quantity) AS terjual
FROM transaction_items ti
JOIN transactions t ON t.id=ti.transaction_id
JOIN products p ON ti.product_id=p.id
WHERE t.transaction_date BETWEEN DATE '2026-11-15' AND DATE '2026-12-14'
GROUP BY p.unit;
~~~

Kriteria penerimaan pada data awal adalah “130 unit” beserta rincian 99 potong dan 31 bungkus. Setelah penjualan harus terlihat 104 potong dan 31 bungkus. Kartu ringkasan memakai 30 hari berjalan, filter tanggal hanya untuk bagian Analisis. Di server lokal DS, semua kartu penjualan memakai tanggal yang dipilih.
