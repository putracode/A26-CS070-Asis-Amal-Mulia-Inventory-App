# Panduan untuk agen

## Struktur dan alur kerja

- `frontend/`: React, Vite, dan Tailwind; kode aplikasi ada di `frontend/src/`.
- `backend/`: Express (ES modules) dan PostgreSQL; migrasi dan seeder dijalankan dari direktori `backend/`.
- `ai-service/`: FastAPI terpadu (`main.py`) dengan modul chatbot dan forecasting.
- `data-science/`: dataset dan hasil handoff yang digunakan layanan lain; jangan mengubah dataset atau artefak model kecuali diperlukan oleh tugas.
- `docs/api-contract.md` adalah acuan kontrak API. Jika kontrak berubah, sesuaikan konsumen dan dokumentasi terkait.
- Alur branch dan pull request di bawah berlaku untuk semua anggota tim, agen, dan model AI.

## Aturan branch dan pull request

- `main` adalah branch terlindungi untuk kode stabil. Jangan mengerjakan perubahan, commit, atau push langsung ke `main`.
- Jangan mengerjakan perubahan, commit, atau push langsung ke `dev`; `dev` hanya menerima perubahan melalui pull request.
- Sebelum mulai mengubah kode, perbarui `dev` dan buat branch baru `feat/<nama-fitur>` dari `dev`. Gunakan branch tersebut selama pengerjaan.
- Jalankan verifikasi yang relevan, commit dan push branch fitur, lalu buat pull request dari `feat/<nama-fitur>` ke `dev`. Jangan merge sendiri tanpa mengikuti proses review tim.
- Setelah perubahan terintegrasi dan diverifikasi di `dev`, ajukan pull request dari `dev` ke `main`; jangan membuat pull request fitur langsung ke `main`.
- Sebelum mengubah file, pastikan branch aktif bukan `main` atau `dev`. Jika berada di salah satunya, buat branch fitur terlebih dahulu. Jangan memaksa push atau melewati proteksi branch.
- Aturan ini berlaku untuk semua agen dan model tanpa pengecualian. CI memeriksa branch dan kualitas perubahan; perlindungan GitHub harus mewajibkan PR, review, dan status CI untuk menegakkannya.

## Konfigurasi dan keamanan

- Gunakan `.env.example` pada masing-masing layanan sebagai acuan konfigurasi lokal. Jangan commit `.env`, API key, password, atau secret lain.
- Jangan menghapus database, volume, dataset, atau artefak model tanpa persetujuan. Perubahan skema dan data harus mempertimbangkan kompatibilitas dan rollback.

## Verifikasi

- Backend: dari `backend/`, jalankan `npm test` untuk perubahan yang memengaruhi perilaku backend. Tes memerlukan PostgreSQL yang dikonfigurasi sesuai lingkungan.
- Frontend: dari `frontend/`, gunakan `npm run lint` dan `npm run build` sesuai cakupan perubahan; periksa perubahan antarmuka di browser.
- AI service: dari `ai-service/`, verifikasi endpoint terkait pada aplikasi FastAPI terpadu; perubahan chatbot yang membutuhkan Gemini memerlukan API key.
- Jalankan pemeriksaan yang relevan dengan perubahan dan laporkan hasilnya. Jangan menjalankan seeder atau migrasi terhadap data bersama tanpa memastikan targetnya.
