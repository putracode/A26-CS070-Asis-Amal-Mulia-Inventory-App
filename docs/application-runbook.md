# Application Runbook — Asis Amal Mulia Inventory App

| Atribut | Nilai |
| --- | --- |
| Dokumen | Application Runbook |
| Pemilik | Tim A26-CS070 |
| Audiens | Developer, QA, dan operator lingkungan lokal |
| Status | Aktif |
| Cakupan | Setup dari nol, startup, verifikasi, dan troubleshooting lokal |
| Terakhir diperbarui | 2026-12-20 |

Dokumen ini menjelaskan cara menjalankan aplikasi dari repository yang baru di-clone sampai seluruh layanan aktif dan dapat diakses di browser. Dokumen ini mencakup lingkungan development dan mode mirip produksi lokal, bukan panduan deployment publik. Ada dua jalur:

1. **Docker Compose** — direkomendasikan untuk menjalankan semua layanan sekaligus tanpa memasang Node.js, Python, atau PostgreSQL di host.
2. **Manual di host** — untuk pengembangan atau debugging yang membutuhkan akses langsung ke tiap layanan.

Gunakan salah satu jalur saja. Jangan menyalakan jalur Docker dan jalur manual bersamaan karena keduanya memakai port yang sama.

## Daftar Isi

1. [Hasil Akhir yang Diharapkan](#1-hasil-akhir-yang-diharapkan)
2. [Prasyarat](#2-prasyarat)
3. [Mengambil Kode Proyek](#3-mengambil-kode-proyek)
4. [Menjalankan dengan Docker Compose](#4-menjalankan-dengan-docker-compose-direkomendasikan)
5. [Menjalankan Secara Manual di Host](#5-menjalankan-secara-manual-di-host)
6. [Perbedaan File Environment](#6-perbedaan-file-environment)
7. [Pemeriksaan dan Pengujian](#7-pemeriksaan-dan-pengujian)
8. [Menghentikan Aplikasi](#8-menghentikan-aplikasi)
9. [Ringkasan Alur dari Nol sampai Running](#9-ringkasan-alur-dari-nol-sampai-running)
10. [Pemecahan Masalah](#10-pemecahan-masalah)
11. [Checklist Sebelum Melaporkan Aplikasi Berjalan](#11-checklist-sebelum-melaporkan-aplikasi-berjalan)
12. [Referensi](#12-referensi)

## 1. Hasil Akhir yang Diharapkan

| Layanan | Alamat | Keterangan |
| --- | --- | --- |
| Frontend | <http://localhost:5173> | Antarmuka aplikasi (mode development) |
| Backend | <http://localhost:3000/health> | REST API Express |
| Backend Swagger | <http://localhost:3000/docs> | Kontrak API backend (OpenAPI 3, anotasi super admin) |
| AI Service | <http://localhost:8000/health> | FastAPI terpadu (forecasting, smart insight, dan chatbot) |
| Swagger AI | <http://localhost:8000/docs> | Dokumentasi endpoint AI |
| PostgreSQL Docker | `localhost:5433` | Port host default; dapat diubah lewat `POSTGRES_PORT` |
| PostgreSQL manual | `localhost:5432` | Port default instalasi PostgreSQL lokal |
| Elasticsearch | `localhost:9200` | Port host default; dapat diubah lewat `ELASTICSEARCH_PORT` |

## 2. Prasyarat

### 2.1 Jalur Docker

- Git.
- Docker Desktop (macOS/Windows) atau OrbStack/Docker Engine (Linux) dengan **Docker Compose v2**.
- Koneksi internet untuk build pertama dan pengunduhan image.
- Port `3000`, `5173`, `8000`, `5433`, dan `9200` belum dipakai proses lain.

Periksa instalasi:

```bash
git --version
docker --version
docker compose version
```

### 2.2 Jalur Manual

- Git.
- **Node.js 22** dan npm.
- **Python 3.11**.
- **PostgreSQL 17** yang sedang berjalan.
- Port `3000`, `5173`, `8000`, dan `5432` belum dipakai proses lain.

Periksa instalasi:

```bash
git --version
node --version
npm --version
python3 --version
psql --version
```

Di Windows, gunakan `python --version` jika perintah `python3` tidak tersedia.

## 3. Mengambil Kode Proyek

Clone repository, lalu masuk ke direktori proyek:

```bash
git clone <URL_REPOSITORI> asis-inventory
cd asis-inventory
git switch dev
git pull --ff-only origin dev
```

Jika repository sudah ada, cukup masuk ke direktorinya dan pastikan branch `dev` sudah terbaru. Untuk mengerjakan perubahan, buat branch fitur dari `dev`:

```bash
git switch -c feat/nama-pekerjaan
```

Jangan melakukan commit atau push langsung ke `main` maupun `dev`.

## 4. Menjalankan dengan Docker Compose (Direkomendasikan)

### 4.1 Siapkan konfigurasi root

Salin template konfigurasi hanya jika `.env` root belum ada:

```bash
cp .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

Buka `.env` di root repository dan sesuaikan nilai berikut:

| Variabel | Wajib | Default contoh | Keterangan |
| --- | :---: | --- | --- |
| `POSTGRES_USER` | Tidak | `asis` | User database lokal Compose. |
| `POSTGRES_PASSWORD` | **Ya** | `asis_password` | Wajib diisi; gunakan password development yang kuat dan aman untuk URL. |
| `POSTGRES_DB` | Tidak | `asis_inventory` | Nama database. |
| `POSTGRES_PORT` | Tidak | `5433` | Port PostgreSQL di host; ubah jika bentrok. |
| `ELASTICSEARCH_PORT` | Tidak | `9200` | Port Elasticsearch di host untuk pencarian stok cepat; ubah jika bentrok. |
| `ACCESS_TOKEN_KEY` | **Ya** | `ganti_dengan_secret_access` | Secret JWT akses; ganti dengan nilai acak. |
| `REFRESH_TOKEN_KEY` | **Ya** | `ganti_dengan_secret_refresh` | Secret JWT refresh; harus berbeda dari access token. |
| `ACCESS_TOKEN_AGE` | Tidak | `24h` | Masa berlaku access token. |
| `ADMIN_EMAIL` | Tidak | `asis@gmail.com` | Email akun owner awal. |
| `ADMIN_PASSWORD` | Tidak | `password` | Password akun owner awal; ganti sebelum dipakai bersama. |
| `GEMINI_API_KEY` | Tidak | kosong | Dibutuhkan chatbot; forecasting tetap berjalan tanpa key. |
| `GEMINI_MODEL` | Tidak | `gemini-2.5-flash` | Model Gemini untuk chatbot. |
| `VITE_API_URL` | Tidak | `http://localhost:3000` | URL backend yang diakses browser. |
| `TELEGRAM_ENABLED` | Tidak | `false` | Aktifkan notifikasi stok menipis/kritis via Telegram Bot API. |
| `TELEGRAM_BOT_TOKEN` | Tidak | kosong | Token bot Telegram dari `@BotFather` (hanya dibaca backend). |
| `TELEGRAM_CHAT_ID` | Tidak | kosong | ID grup/chat tujuan notifikasi Telegram (hanya dibaca backend). |
| `PUBLIC_APP_URL` | Tidak | `http://localhost:5173` | URL frontend untuk tautan di pesan notifikasi Telegram. |
| `WATCH_POLLING` | Tidak | `false` | Set `true` jika hot reload tidak berjalan, terutama di Windows. |

Contoh membuat secret acak:

```bash
openssl rand -hex 32
```

Jalankan dua kali untuk mendapatkan nilai `ACCESS_TOKEN_KEY` dan `REFRESH_TOKEN_KEY` yang berbeda. Jika `openssl` tidak tersedia, gunakan password acak panjang dari password manager.

> **Penting:** password database disisipkan ke URL koneksi Compose. Gunakan karakter alfanumerik yang aman untuk URL dan hindari karakter seperti `@`, `:`, `/`, atau `#` tanpa encoding.

Jangan commit `.env`. File tersebut sudah diabaikan oleh Git.

### 4.2 Build dan jalankan semua layanan

Dari root repository:

```bash
docker compose up --build
```

Build pertama dapat memakan waktu beberapa menit. Untuk menjalankan di latar belakang:

```bash
docker compose up -d --build
```

Saat backend pertama kali mulai, container otomatis menjalankan:

1. Migrasi database.
2. Pembuatan akun owner dari `ADMIN_EMAIL` dan `ADMIN_PASSWORD`.
3. Server backend dalam mode development.

Tunggu sampai PostgreSQL berstatus `healthy`, migrasi selesai, dan log backend menampilkan server berjalan. Periksa status container:

```bash
docker compose ps
```

### 4.3 Verifikasi layanan

```bash
curl http://localhost:3000/health
curl http://localhost:8000/health
```

Respons backend yang diharapkan berisi status API berjalan. Respons AI Service yang diharapkan:

```json
{"status":"ok","service":"asis-amal-mulia-unified-ai","modules":["chatbot","public_chatbot","forecasting","smart_insight"]}
```

Lalu buka <http://localhost:5173> di browser.

### 4.4 Login pertama

Gunakan nilai `ADMIN_EMAIL` dan `ADMIN_PASSWORD` dari `.env` root. Akun ini dibuat otomatis saat backend mulai.

Jika login gagal setelah mengubah `.env`, lihat bagian [Pemecahan Masalah](#10-pemecahan-masalah). Password owner yang sudah tersimpan di database tidak otomatis berubah hanya karena `.env` diubah.

### 4.5 Memuat data contoh (opsional)

Database awal hanya berisi akun owner. Untuk memuat data contoh produk, transaksi, dan staf dari hasil handoff Data Science:

```bash
docker compose exec backend npm run seed:ds
```

Data contoh juga membuat akun staf:

| Email | Password |
| --- | --- |
| `karyawan1@asisamalmulia.com` | Nilai `ADMIN_PASSWORD` di `.env` |
| `karyawan2@asisamalmulia.com` | Nilai `ADMIN_PASSWORD` di `.env` |

Jalankan seed hanya pada database lokal yang memang dituju. Jangan menjalankan seed terhadap database bersama tanpa persetujuan.

### 4.6 Perintah harian Docker

```bash
docker compose ps                          # status layanan
docker compose logs -f backend             # log backend
docker compose logs -f ai-service          # log AI service
docker compose logs -f frontend            # log frontend
docker compose restart backend             # restart satu layanan
docker compose down                        # hentikan layanan, data tetap tersimpan
docker compose up -d --build -V            # build ulang dan perbarui volume node_modules
```

Data PostgreSQL disimpan di volume `pgdata`, indeks pencarian Elasticsearch di volume `esdata`, dan sesi chatbot di volume `chatbot-data`. Ketiganya tetap ada setelah `docker compose down`.

> **Peringatan:** `docker compose down -v` menghapus volume database (`pgdata`), indeks Elasticsearch (`esdata`), dan sesi chatbot (`chatbot-data`). Jangan jalankan jika data masih dibutuhkan.

### 4.7 Mode mirip produksi (opsional)

Hentikan mode development terlebih dahulu karena port backend dan AI sama:

```bash
docker compose down
docker compose -f compose.prod.yaml up --build -d
```

Frontend mode ini tersedia di <http://localhost:8080>. Hentikan dengan:

```bash
docker compose -f compose.prod.yaml down
```

Konfigurasi ini belum merupakan panduan deployment publik yang aman. Untuk deployment, gunakan secret produksi, HTTPS, dan pembatasan akses yang sesuai.

## 5. Menjalankan Secara Manual di Host

Jalur ini membutuhkan tiga terminal terpisah untuk backend, AI service, dan frontend. Urutan menyalakan: **database → backend → AI service → frontend**.

### 5.1 Siapkan database PostgreSQL

Pastikan PostgreSQL berjalan, lalu buat user dan database:

```bash
psql -U postgres
```

Di dalam prompt PostgreSQL:

```sql
CREATE USER asis WITH PASSWORD 'asis_password';
CREATE DATABASE asis_inventory OWNER asis;
\q
```

Jika user atau database sudah ada, lewati perintah pembuatan yang sesuai. Gunakan password yang berbeda untuk lingkungan bersama.

### 5.2 Konfigurasi dan jalankan backend

Dari root repository:

```bash
cd backend
cp .env.example .env
```

Buka `backend/.env` dan sesuaikan:

```dotenv
HOST=localhost
PORT=3000

PGUSER=asis
PGHOST=localhost
PGPASSWORD=asis_password
PGDATABASE=asis_inventory
PGPORT=5432

ACCESS_TOKEN_KEY=ganti_dengan_secret_access
REFRESH_TOKEN_KEY=ganti_dengan_secret_refresh
ACCESS_TOKEN_AGE=24h

AI_SERVICE_URL=http://127.0.0.1:8000

ADMIN_EMAIL=asis@gmail.com
ADMIN_PASSWORD=password
```

Backend membaca `.env` dari direktori `backend/`, bukan `.env` root yang dipakai Docker Compose. Jika `DATABASE_URL` diisi, nilainya dipakai dan variabel `PG*` diabaikan.

Pasang dependensi, jalankan migrasi, lalu buat akun owner:

```bash
npm ci
npm run migrate up
npm run seed:admin
```

Opsional, muat data contoh:

```bash
npm run seed:ds
```

Jalankan backend dalam mode development:

```bash
npm run start:dev
```

Alternatif untuk menjalankan seperti konfigurasi produksi:

```bash
npm start
```

Perintah `npm start` otomatis menjalankan migrasi, seed admin, lalu server. Perintah `npm run start:dev` hanya menjalankan server dengan hot reload, sehingga migrasi dan seed harus dijalankan terpisah seperti di atas.

Verifikasi:

```bash
curl http://localhost:3000/health
```

### 5.3 Konfigurasi dan jalankan AI service

Di terminal baru, dari root repository:

```bash
cd ai-service
cp .env.example .env
```

Isi `ai-service/.env`:

```dotenv
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
BACKEND_API_URL=http://127.0.0.1:3000
```

`GEMINI_API_KEY` boleh dikosongkan jika hanya ingin menguji forecasting. Tanpa key yang valid, endpoint chatbot akan gagal, tetapi endpoint forecasting tetap dapat digunakan.

Buat virtual environment dan pasang dependensi.

macOS/Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Windows PowerShell:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Jalankan layanan:

```bash
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Verifikasi:

```bash
curl http://localhost:8000/health
```

Forecasting memakai model `.joblib` dan dataset yang sudah tersedia di repository. Tidak perlu melatih ulang model untuk menjalankan aplikasi. Pelatihan ulang hanya diperlukan jika mengubah model atau data.

### 5.4 Konfigurasi dan jalankan frontend

Di terminal baru, dari root repository:

```bash
cd frontend
cp .env.example .env
```

Isi `frontend/.env`:

```dotenv
VITE_API_URL=http://localhost:3000
```

Pasang dependensi dan jalankan:

```bash
npm ci
npm run dev
```

Buka <http://localhost:5173>. Perubahan pada `VITE_API_URL` memerlukan restart server Vite.

### 5.5 Urutan start manual yang disarankan

| Terminal | Direktori | Perintah |
| :---: | --- | --- |
| 1 | `backend/` | `npm run start:dev` |
| 2 | `ai-service/` | `source .venv/bin/activate` lalu `uvicorn main:app --reload --port 8000` |
| 3 | `frontend/` | `npm run dev` |

Pastikan PostgreSQL sudah berjalan sebelum terminal 1 dijalankan.

## 6. Perbedaan File Environment

| File | Dipakai oleh | Catatan |
| --- | --- | --- |
| `.env` (root) | `docker compose` | Hanya untuk jalur Docker. |
| `backend/.env` | Backend manual | Memakai `PG*` atau `DATABASE_URL`. |
| `ai-service/.env` | AI service manual | Berisi Gemini dan URL backend. |
| `frontend/.env` | Frontend manual | Hanya `VITE_API_URL`; perubahan perlu restart. |

Jangan mencampur konfigurasi Docker dan manual. Jika berpindah jalur, hentikan layanan dari jalur sebelumnya terlebih dahulu.

## 7. Pemeriksaan dan Pengujian

### 7.1 Pemeriksaan cepat setelah aplikasi berjalan

- <http://localhost:3000/health> mengembalikan respons sukses.
- <http://localhost:8000/health> mengembalikan `modules` berisi `chatbot`, `public_chatbot`, `forecasting`, dan `smart_insight`.
- <http://localhost:5173> menampilkan landing page publik dan <http://localhost:5173/login> menampilkan halaman login.
- Login dengan akun owner berhasil.
- Halaman produk dan transaksi dapat dibuka.
- Menu forecasting dapat meminta prediksi saat AI service aktif.
- Chatbot dapat merespons jika `GEMINI_API_KEY` valid.

### 7.2 Pemeriksaan kualitas kode

Backend membutuhkan PostgreSQL yang sesuai dengan konfigurasi tes:

```bash
cd backend
npm test
```

Frontend:

```bash
cd frontend
npm run lint
npm run build
```

AI service:

```bash
cd ai-service
source .venv/bin/activate
uvicorn main:app --port 8000
curl http://localhost:8000/health
```

Di lingkungan Docker, perintah pengujian dapat dijalankan di dalam container:

```bash
docker compose exec backend npm test
docker compose exec frontend npm run lint
docker compose exec frontend npm run build
```

## 8. Menghentikan Aplikasi

Docker:

```bash
docker compose down
```

Manual: tekan `Ctrl+C` pada terminal backend, AI service, dan frontend, lalu hentikan PostgreSQL jika tidak dipakai.

Untuk menghapus seluruh data development Docker dan memulai benar-benar dari awal:

```bash
docker compose down -v
docker compose up --build
```

Perintah di atas **menghapus permanen** database, indeks Elasticsearch, dan sesi chatbot lokal. Cadangkan data terlebih dahulu jika diperlukan.

## 9. Ringkasan Alur dari Nol sampai Running

### Docker

```bash
git clone <URL_REPOSITORI> asis-inventory
cd asis-inventory
git switch dev
cp .env.example .env
# edit .env: password database, dua secret JWT, akun admin
docker compose up -d --build
docker compose ps
curl http://localhost:3000/health
curl http://localhost:8000/health
# buka http://localhost:5173 dan login
```

### Manual

```bash
# 1. Siapkan PostgreSQL: user asis, database asis_inventory

# 2. Backend
cd backend
cp .env.example .env
# edit backend/.env
npm ci
npm run migrate up
npm run seed:admin
npm run start:dev

# 3. AI service, di terminal baru
cd ai-service
cp .env.example .env
# edit ai-service/.env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# 4. Frontend, di terminal baru
cd frontend
cp .env.example .env
npm ci
npm run dev
# buka http://localhost:5173
```

## 10. Pemecahan Masalah

| Gejala | Penyebab umum | Tindakan |
| --- | --- | --- |
| `required variable ... is missing` saat Compose | `.env` root belum ada atau variabel wajib kosong | Salin `.env.example` menjadi `.env` dan isi `POSTGRES_PASSWORD`, `ACCESS_TOKEN_KEY`, `REFRESH_TOKEN_KEY`. |
| `port is already allocated` | Port dipakai proses lain | Hentikan proses tersebut atau ubah `POSTGRES_PORT`; port aplikasi `3000`, `5173`, dan `8000` juga harus bebas. |
| Backend gagal koneksi database | PostgreSQL belum siap atau kredensial salah | Cek `docker compose ps`; untuk manual cek `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, dan `PGDATABASE`. |
| Login gagal setelah `.env` diubah | Password owner sudah tersimpan di volume database | Kembalikan kredensial lama atau buat akun baru; menghapus volume akan menghapus seluruh data. |
| Hot reload tidak berjalan | Bind mount tidak memicu event | Set `WATCH_POLLING=true` di `.env` root, lalu jalankan ulang Compose. |
| AI service mengembalikan 503 | Layanan AI mati, model tidak ditemukan, atau Gemini belum dikonfigurasi | Cek `docker compose logs -f ai-service` atau terminal AI manual. Untuk chatbot, isi `GEMINI_API_KEY` yang valid. |
| Chatbot gagal, forecasting tetap bisa | `GEMINI_API_KEY` kosong/tidak valid | Isi key yang valid dan restart AI service. Jangan menempelkan key ke laporan atau commit. |
| Frontend memanggil API yang salah | `VITE_API_URL` tidak sesuai atau Vite belum restart | Perbaiki `frontend/.env` atau `.env` root, lalu restart Vite/Compose. |
| `npm ci` gagal | Versi Node tidak sesuai atau lockfile berubah | Gunakan Node.js 22 dan jangan mengubah `package-lock.json` secara manual. |
| `No module named 'chatbot'` | Perintah AI dijalankan dari direktori yang salah | Jalankan `uvicorn main:app` dari direktori `ai-service/` dengan virtual environment aktif. |
| Migrasi gagal | Database belum siap atau sudah berisi skema yang berbeda | Pastikan PostgreSQL sehat dan kredensial benar. Jangan menghapus database bersama tanpa persetujuan. |

## 11. Checklist Sebelum Melaporkan Aplikasi Berjalan

- [ ] Branch aktif bukan `main` atau `dev` jika sedang mengerjakan perubahan.
- [ ] `.env` tidak ikut ter-commit dan tidak berisi secret yang dibagikan.
- [ ] Backend, AI service, dan frontend aktif tanpa error di log.
- [ ] Endpoint `/health` backend dan AI merespons sukses.
- [ ] Login owner berhasil.
- [ ] Data contoh (jika diperlukan) berhasil di-seed.
- [ ] Pemeriksaan yang relevan sudah dijalankan dan hasilnya dicatat.

## 12. Referensi

- [README utama](../README.md)
- [Kontrak API](api-contract.md)
- [Konfigurasi Compose development](../compose.yaml)
- [Konfigurasi Compose mirip produksi](../compose.prod.yaml)
- [Panduan AI service](../ai-service/README.md)
