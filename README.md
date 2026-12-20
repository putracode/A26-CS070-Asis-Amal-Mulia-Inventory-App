# Asis Amal Mulia Inventory App
> **Digitalisasi Manajemen Inventaris dan Penjualan Toko Seragam Asis Amal Mulia Family**  
> *Program Capstone Asah 2026 (Led by Dicoding, Supported by GoTo)*  
> **ID Tim:** A26-CS070 | **Bidang UMKM:** Retail

---

## 1. Anggota Tim & Pembagian Peran (6 Orang)

| No | Nama Anggota | ID Peserta | Learning Path | Tanggung Jawab Utama |
| :-: | :--- | :---: | :--- | :--- |
| 1 | **Saputra** | `ae009b6y1631` | Next-Gen AI Engineer | Model Prediksi Stok Penjualan (Forecasting), FastAPI, Chatbot Gemini & Deploy Hugging Face |
| 2 | **Nadia Rahya Harahap** | `ae009b6x1314` | Next-Gen AI Engineer | Smart Insight, FastAPI, Chatbot Gemini & Deploy Hugging Face |
| 3 | **Adam Himawan** | `ds009b6y0030` | Data Science Specialist | EDA, Visualisasi & Insight, Dasbor Streamlit |
| 4 | **Reza Prasetiyo Syahputra** | `ds009b6y1550` | Data Science Specialist | Data Wrangling (Digitalisasi Nota), Data Dictionary & Dataset Siap Latih |
| 5 | **Daffi Arvyn Prakasa** | `fs009b6y0399` | AI Full-Stack Developer | Frontend React, Login, Integrasi AI & Deploy |
| 6 | **Muhammad Rahardian Baihaqi** | `fs222b6y1236` | AI Full-Stack Developer | Backend REST API Express, Database PostgreSQL & Validasi |

---

## 2. Struktur Monorepo

```text
asis-inventory-app/
├── frontend/               # [Full-Stack] React + Vite + Tailwind CSS — Deploy Vercel
├── backend/                # [Full-Stack] Node.js + Express REST API, PostgreSQL + Prisma, JWT + bcrypt — Deploy Railway
├── data-science/           # [Data Science] Data Wrangling, Data Dictionary, EDA & Dasbor Streamlit
├── ai-service/             # [Next-Gen AI] FastAPI, Forecasting, Data Insight & Chatbot Gemini — Deploy Hugging Face Spaces
├── docs/                   # [Semua] API Contract, ERD Database, Data Dictionary & Panduan Pengguna
├── .gitignore              # Unified Git ignore rules (Node.js + Python + Secrets)
└── README.md               # Dokumentasi utama proyek
```

---

## 3. Strategi Kolaborasi (Branching Strategy)

* **`main`**: Kode stabil dan teruji yang siap digunakan untuk demo dan penilaian akhir *(Protected Branch)*.
* **`dev`**: Branch integrasi harian tempat seluruh fitur dari 3 peran digabungkan.
* **Feature Branches (`feat/*`)**: Dibuat dari `dev` untuk tiap tugas,
  <!-- * Full-Stack: `feat/fe-login`, `feat/fe-stock-transaction`, `feat/be-auth-jwt`, `feat/be-stock-api`
  * Data Science: `feat/ds-data-wrangling`, `feat/ds-eda-dashboard`
  * Next-Gen AI: `feat/ai-forecasting`, `feat/ai-data-insight`, `feat/ai-chatbot` -->

---

## 4. Alur Kerja Kontrak API (Contract-First)
Seluruh skema data request dan response disepakati pada dokumen [`docs/api-contract.md`](docs/api-contract.md) bersama [`docs/data-dictionary.md`](docs/data-dictionary.md) sejak Minggu 1, memungkinkan Frontend, Backend, Data Science, dan AI Service bekerja secara paralel dengan data contoh (mock) tanpa saling menunggu.

## 5. Panduan Development dengan Docker

> Runbook lengkap untuk setup Docker maupun manual tersedia di [`docs/application-runbook.md`](docs/application-runbook.md).

Jalankan semua perintah berikut dari root repository. Docker Desktop atau OrbStack harus terpasang dan berjalan. Node.js, Python, dan PostgreSQL tidak perlu dipasang di host untuk menjalankan aplikasi dengan Compose. Build pertama membutuhkan koneksi internet.

### 5.1 Persiapan branch dan konfigurasi

Ambil `dev` terbaru, lalu buat branch pekerjaan:

```bash
git switch dev
git pull --ff-only origin dev
git switch -c feat/nama-pekerjaan
```

Salin contoh konfigurasi **hanya jika `.env` root belum ada**, agar secret lokal tidak tertimpa:

```bash
cp .env.example .env
```

Di PowerShell gunakan `Copy-Item .env.example .env`. Buka `.env` di root dan sesuaikan:

| Variabel | Kegunaan |
| --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Kredensial database lokal Compose. Ganti password contoh. |
| `POSTGRES_PORT` | Port PostgreSQL di host; default `5433`. Jika bentrok, misalnya gunakan `15433`. |
| `ELASTICSEARCH_PORT` | Port Elasticsearch di host; default `9200`. Dipakai untuk pencarian stok cepat di backend. |
| `ACCESS_TOKEN_KEY`, `REFRESH_TOKEN_KEY` | Secret JWT yang berbeda dan acak; ganti nilai contoh. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Akun owner awal untuk login. Ganti password contoh. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Konfigurasi chatbot. Tanpa API key chatbot tidak tersedia, tetapi forecasting tetap dapat digunakan. |
| `VITE_API_URL` | URL backend yang dapat diakses browser; default `http://localhost:3000`. |
| `TELEGRAM_ENABLED`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Notifikasi stok menipis/kritis ke bot Telegram; default nonaktif. Token hanya disimpan di backend. |
| `PUBLIC_APP_URL` | URL frontend untuk tautan di pesan notifikasi Telegram; default `http://localhost:5173`. |
| `WATCH_POLLING` | Set `true` jika hot reload bind mount tidak bekerja, terutama di Windows. |

Compose membaca `.env` root; file `.env` per service tidak diperlukan untuk Compose. Jangan commit atau membagikan `.env`, API key, dan password melalui kanal publik. Password contoh hanya untuk development, bukan deployment publik. Karena kredensial database disisipkan ke URL koneksi, gunakan karakter alfanumerik yang aman untuk URL.

### 5.2 Menjalankan aplikasi

```bash
docker compose up --build
```

Tunggu migrasi, pembuatan akun owner, dan server selesai dimulai. Untuk menjalankan di latar belakang gunakan `docker compose up -d --build`. Periksa status dengan `docker compose ps`; PostgreSQL seharusnya berstatus `healthy`.

| Layanan | Alamat di host |
| --- | --- |
| Frontend | http://localhost:5173 |
 | Backend | http://localhost:3000/health |
 | Backend Swagger (API contract) | http://localhost:3000/docs |
 | AI Swagger | http://localhost:8000/docs |
| PostgreSQL | `localhost:5433`, atau port `POSTGRES_PORT` yang dipilih |
| Elasticsearch | `localhost:9200`, atau port `ELASTICSEARCH_PORT` yang dipilih |

Buka frontend dan login dengan `ADMIN_EMAIL` serta `ADMIN_PASSWORD` dari `.env`. Migrasi dan akun owner dibuat otomatis saat backend mulai. Untuk memuat data contoh dari Data Science secara manual:

```bash
docker compose exec backend npm run seed:ds
```

Jalankan seed pada database lokal yang dituju, bukan database bersama. Data disimpan di volume PostgreSQL sehingga tetap ada setelah `docker compose down`.

### Notifikasi stok via Telegram (opsional)

Notifikasi stok menipis/kritis dapat dikirim ke grup internal toko melalui **Telegram Bot API** resmi. Fitur ini nonaktif secara default (`TELEGRAM_ENABLED=false`).

1. Buat bot baru via `@BotFather`, lalu simpan token bot sebagai `TELEGRAM_BOT_TOKEN` di `.env` root.
2. Tambahkan bot ke grup internal toko, lalu isi `TELEGRAM_CHAT_ID` dengan ID grup tersebut (ID grup biasanya negatif, misalnya `-100...`). `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` hanya dibaca backend; jangan pernah menaruh token di frontend.
3. Set `TELEGRAM_ENABLED=true` dan `PUBLIC_APP_URL` (mis. `http://localhost:5173`) lalu jalankan ulang backend: `docker compose up -d backend`.
4. Buka menu **Notifikasi Telegram** di sidebar sebagai super admin untuk mengaktifkan/menonaktifkan peringatan otomatis dan menjalankan tes manual. Alternatif lewat Swagger (`/docs`): `GET /notifications/telegram/status`, `PUT /notifications/telegram/alerts`, `POST /notifications/telegram/test`, dan `POST /notifications/telegram/low-stock`.

Pesan otomatis dikirim ketika status stok memburuk (`AMAN -> MENIPIS -> KRITIS`) setelah penjualan, pergerakan stok turun, atau prediksi baru; pengiriman memakai antrean `telegram_notification_outbox` dengan retry sehingga kegagalan Telegram tidak menggagalkan transaksi toko. Sakelar **Kirim peringatan stok otomatis** di halaman pengaturan web hanya menghentikan antrean peringatan otomatis baru; tombol tes manual dan ringkasan stok tetap dapat dipakai selama integrasi Telegram aktif. Hindari mengirim data pribadi pelanggan melalui bot.

### 5.3 Perintah harian dan verifikasi

```bash
docker compose ps
docker compose logs -f backend
docker compose logs -f ai-service
docker compose exec backend npm test
docker compose exec frontend npm run lint
docker compose exec frontend npm run build
docker compose down
```

Perubahan kode frontend, backend, dan AI service dimuat ulang selama container development berjalan. Jika dependensi berubah, jalankan `docker compose up --build -V` untuk membangun ulang image dan memperbarui volume anonim `node_modules`.

`docker compose down -v` **menghapus** volume PostgreSQL, Elasticsearch, dan sesi chatbot untuk proyek development. Jangan jalankan jika data masih dibutuhkan. Mengubah kredensial di `.env` setelah volume dibuat tidak otomatis mengganti password PostgreSQL atau password owner yang sudah tersimpan; migrasikan kredensial yang ada atau gunakan database baru hanya setelah data diamankan. Indeks produk Elasticsearch dibangun ulang otomatis dari PostgreSQL saat backend mulai.

### 5.4 Aturan kerja menuju `dev`

1. Kerjakan perubahan di branch `feat/*` yang dibuat dari `dev` terbaru; jangan commit atau push langsung ke `dev` maupun `main`.
2. Jalankan pemeriksaan yang relevan dan pastikan tidak ada secret atau data lokal dalam perubahan.
3. Push branch fitur dan buat pull request ke `dev`; jelaskan perubahan dan hasil pengujian.
4. Tunggu CI dan review tim sebelum merge. CI memeriksa kebijakan branch, backend, frontend, AI service, dan build Docker.
5. Setelah terintegrasi dan diverifikasi di `dev`, perubahan menuju `main` dilakukan melalui pull request dari `dev`.

Aturan ini juga berlaku untuk agen dan model AI. Proteksi GitHub perlu dikonfigurasi oleh admin; dokumen ini sendiri tidak memblokir direct push.

### 5.5 Pemecahan masalah dan mode mirip produksi

- **Port sudah dipakai:** ubah `POSTGRES_PORT` jika port PostgreSQL bentrok, lalu jalankan ulang Compose. Port aplikasi `3000`, `8000`, dan `5173` juga harus tersedia.
- **Hot reload tidak berjalan:** set `WATCH_POLLING=true` di `.env`, lalu jalankan ulang Compose.
- **Chatbot gagal:** pastikan `GEMINI_API_KEY` valid dan lihat `docker compose logs -f ai-service`. Jangan menempelkan API key ke laporan.
- **Login atau koneksi database gagal setelah mengganti `.env`:** periksa kredensial yang tersimpan di volume; jangan hapus volume sebelum mencadangkan data.

Untuk mencoba mode mirip produksi, hentikan development terlebih dahulu karena port backend dan AI sama:

```bash
docker compose down
docker compose -f compose.prod.yaml up --build
```

Frontend mode ini tersedia di http://localhost:8080. Mode prod menggunakan volume terpisah dan `VITE_API_URL` ditentukan saat build. Hentikan dengan `docker compose -f compose.prod.yaml down`. Konfigurasi ini belum merupakan panduan deployment publik yang aman.

---

## 6. Akses Deployment Demo

Deployment demo berjalan di satu domain HTTPS dengan Nginx sebagai reverse proxy: frontend dilayani dari `/`, sedangkan backend dari `/api/`. Pencarian produk memakai PostgreSQL (tanpa Elasticsearch), AI service berjalan di jaringan internal Docker, dan integrasi Gemini serta notifikasi Telegram aktif pada instance demo.

### 6.1 Alamat Layanan

| Layanan | URL |
| --- | --- |
| Landing page | https://asisamalmulia.store |
| Login admin | https://asisamalmulia.store/login |
| API base URL | https://asisamalmulia.store/api |
| Health check API | https://asisamalmulia.store/api/health |
| Swagger UI | https://asisamalmulia.store/api/docs/ |
| OpenAPI JSON | https://asisamalmulia.store/openapi.json |

Gunakan trailing slash pada alamat Swagger UI (`/api/docs/`).

### 6.2 Akun Uji

| Peran | Email |
| --- | --- |
| Owner (super admin) | `admin@asisamalmulia.com` |

Password akun uji diberikan terpisah melalui kanal pengujian dan tidak ditulis di repositori.

### 6.3 Swagger dan Autentikasi API

1. Buka Swagger UI di https://asisamalmulia.store/api/docs/.
2. Jalankan `POST /authentications` dengan body:
   ```json
   {
     "email": "admin@asisamalmulia.com",
     "password": "<password akun uji>"
   }
   ```
3. Salin nilai `data.accessToken`.
4. Klik **Authorize** di Swagger UI, masukkan access token, lalu klik **Authorize**.
5. Endpoint ber-token dapat diuji melalui tombol **Try it out**.

Contoh pengambilan token lewat terminal:

```bash
TOKEN=$(curl -s -X POST https://asisamalmulia.store/api/authentications \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@asisamalmulia.com","password":"<password akun uji>"}' \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["data"]["accessToken"])')

curl -H "Authorization: Bearer $TOKEN" \
  "https://asisamalmulia.store/api/products?limit=5"
```

### 6.4 Endpoint Utama

Base URL: `https://asisamalmulia.store/api`

| Kelompok | Endpoint | Keterangan |
| --- | --- | --- |
| Health | `GET /health` | Publik |
| Autentikasi | `POST /authentications`, `PUT /authentications`, `DELETE /authentications` | Login, refresh token, logout |
| Pengguna | `GET /users/me`, `GET/POST /users`, `PUT/DELETE /users/{id}` | Pengelolaan akun khusus owner |
| Produk | `GET/POST /products`, `GET /products/search`, `GET /products/low-stock`, `GET/PUT/DELETE /products/{id}` | Katalog, pencarian, stok menipis; hapus produk khusus owner |
| Stok | `GET/POST /stock-movements` | Riwayat dan pencatatan pergerakan stok |
| Penjualan | `GET/POST /transactions`, `GET /transactions/{id}` | Riwayat dan pencatatan transaksi |
| Prediksi | `GET /forecasts`, `GET /forecasts/latest`, `POST /forecasts/generate`, dan alias `/predictions/*` | Forecasting dan rekomendasi restock |
| Insight | `GET /insights`, `GET /ds-predictions` | Insight bisnis dan prediksi risiko Data Science |
| AI | `GET /chatbot/health`, `POST /chatbot`, `POST /chatbot/public` | Asisten AI internal dan chatbot publik |
| Telegram | `GET /notifications/telegram/status`, `PUT /notifications/telegram/alerts`, `POST /notifications/telegram/test`, `POST /notifications/telegram/low-stock` | Khusus owner |

Kontrak lengkap tersedia di Swagger UI dan https://asisamalmulia.store/openapi.json.
