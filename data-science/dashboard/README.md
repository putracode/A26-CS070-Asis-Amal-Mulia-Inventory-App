# Dasbor Streamlit lokal

Dasbor ini berjalan di komputer pengguna. Tim tidak menayangkannya sebagai layanan terpisah. Untuk melihat data tanpa memasang Python, unduh [dasbor HTML](../analisis/hasil/Dashboard.html) dan buka langsung di peramban.

## Menjalankan dengan CSV

Unduh repositori lengkap agar aplikasi dapat menemukan [data simulasi](../handoff/README.md), hasil analisis dan prediksi per SKU. Jalankan perintah berikut dari akar repositori.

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

## Memeriksa hasil

1. Pilih **Mei–Oktober 2026**. Data simulasi mencakup 1.644 nota, 5.193 potong pakaian dan 109 bungkus atribut.
2. Periksa grafik bulanan dan porsi grosir. Penjualan pakaian mencapai puncak pada Juli dengan 2.383 potong. Harga grosir berlaku untuk 40,0% pakaian terjual selama enam bulan tersebut.
3. Cari `SKU-0247`. Pada data contoh, stok tersisa satu potong dan usulan tambahan dua potong.
4. Bandingkan kelompok kecepatan laku, status stok dan prioritas jahit. [Aturan prioritas](../handoff/README.md#prioritas-jahit-dan-status-stok) menggabungkan stok dan peluang permintaan selama empat minggu.

## Membaca PostgreSQL secara lokal

Untuk menggunakan data aplikasi, atur `DATABASE_URL` di lingkungan lokal atau di `.streamlit/secrets.toml` pada akar repositori. Gunakan akun baca-saja. Simpan kredensial di luar Git.

Jika koneksi terputus, dasbor memakai salinan terakhir yang berhasil dibaca dan menampilkan waktu sinkronisasi. Jika salinan belum tersedia, dasbor memakai CSV lokal. Periksa sumber dan waktu data sebelum membandingkan angka dengan [hasil analisis](../README.md).

Untuk kembali ke mode CSV, kosongkan pengaturan koneksi, termasuk `DS_LOCAL_URL` jika pernah dipakai, lalu jalankan ulang Streamlit.
