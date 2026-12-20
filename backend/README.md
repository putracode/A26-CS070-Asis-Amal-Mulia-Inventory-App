# Backend - Asis Amal Mulia Inventory App

> REST API untuk **Toko Seragam Asis Amal Mulia Family**: autentikasi owner dan staf, produk dan stok, stok masuk dan opname, penjualan eceran/grosir, prediksi restock, insight, chatbot, dan notifikasi Telegram.
> Dibangun dengan **Express 5 (ES modules) + PostgreSQL**, migrasi memakai **node-pg-migrate**, validasi memakai **Joi**.

---

## 1. Fitur

| Fitur | Ringkasan |
| --- | --- |
| Autentikasi & role | Login dengan JWT (access token + refresh token). Dua role: `owner` (semua menu, kelola pengguna, notifikasi) dan `staff` (operasional harian). |
| Produk & stok | CRUD 401 SKU, status stok `AMAN` / `MENIPIS` / `KRITIS`, daftar stok menipis, dan saran jumlah tambah. |
| Pencarian cepat | Pencarian SKU, ukuran, dan nama produk lewat Elasticsearch (n-gram). Jika Elasticsearch tidak diatur atau mati, otomatis memakai pencarian PostgreSQL. |
| Stok masuk & opname | Mutasi `IN`, `OUT`, dan `ADJUSTMENT` (penyesuaian hasil cek fisik) dengan saldo stok yang diperbarui secara atomik. |
| Penjualan | Nota eceran/grosir. Harga grosir berlaku otomatis bila jumlah per baris mencapai `min_wholesale_qty`. Stok tidak boleh menjadi negatif. |
| Prediksi & restock | Meminta prediksi ke AI service (`POST /forecast`), menyimpan hasilnya, lalu memperbarui `min_stock` dan `order_up_to` per SKU. |
| Insight & prediksi DS | `GET /insights` meneruskan data dasbor ke Smart Insight AI service. `GET /ds-predictions` membaca hasil model risiko tim Data Science lalu menambahkan posisi stok terkini. |
| Chatbot | Asisten AI admin (`POST /chatbot`, wajib login) dan chatbot publik landing page (`POST /chatbot/public`, tanpa login). Keduanya diteruskan ke AI service. |
| Notifikasi Telegram | Peringatan stok kritis ke Telegram owner dengan antrean (outbox) dan kirim ulang otomatis hingga 5 kali. |
| Dokumentasi API | Swagger UI di `/docs` dan spesifikasi OpenAPI di `/openapi.json`. |

Aturan status stok di [`src/utils/stock-status.js`](src/utils/stock-status.js) sama dengan `ai-service/forecasting/pipeline.py`:

- `KRITIS`: `current_stock <= floor(min_stock / 2)`, termasuk stok 0.
- `MENIPIS`: `current_stock <= min_stock`.
- `AMAN`: di atas `min_stock`.
- Saran tambah: `max(0, order_up_to - current_stock)` bila stok `<= min_stock`.

---

## 2. Endpoint

Spesifikasi OpenAPI lengkap (skema request, response, dan kode error REST API) didefinisikan di [`src/docs/openapi.js`](src/docs/openapi.js) dan bisa dicoba di Swagger, sedangkan kontrak integrasi lintas layanan tersedia di [`docs/api-contract.md`](../docs/api-contract.md).

| Grup | Endpoint | Akses |
| --- | --- | --- |
| Health | `GET /health` | Publik |
| Autentikasi | `POST /authentications` (login), `PUT /authentications` (refresh), `DELETE /authentications` (logout) | Publik / login |
| Pengguna | `GET /users/me`, `GET/POST /users`, `PUT/DELETE /users/:id` | Login; kelola pengguna khusus owner |
| Produk | `GET /products`, `GET /products/search`, `GET /products/low-stock`, `GET /products/:id`, `POST /products`, `PUT /products/:id`, `DELETE /products/:id` | Login; hapus khusus owner |
| Stok | `GET /stock-movements`, `POST /stock-movements` | Login |
| Penjualan | `GET /transactions`, `GET /transactions/:id`, `POST /transactions` | Login |
| Prediksi | `GET /forecasts`, `GET /forecasts/latest`, `POST /forecasts/generate` (alias `/predictions/...`) | Login |
| Insight | `GET /insights`, `GET /ds-predictions` | Login |
| Chatbot admin | `GET /chatbot/health`, `POST /chatbot` | Login |
| Chatbot publik | `POST /chatbot/public` | Publik |
| Notifikasi | `GET /notifications/telegram/status`, `PUT /notifications/telegram/alerts`, `POST /notifications/telegram/test`, `POST /notifications/telegram/low-stock` | Owner |

Semua respons memakai format `{ code, status, message, data }` (ditambah `meta` untuk daftar) dari [`src/utils/response.js`](src/utils/response.js).

---

## 3. Struktur Folder

```text
backend/
├── migrations/                 # 9 migrasi node-pg-migrate (users, auth, products, stok, transaksi, prediksi, Telegram)
├── scripts/
│   ├── seed-admin.js           # Membuat akun owner dari ADMIN_EMAIL / ADMIN_PASSWORD
│   └── seed-ds-data.js         # Memuat 401 SKU + transaksi demo dari data-science/handoff/
├── src/
│   ├── server.js               # Entry point: siapkan indeks pencarian, jalankan server dan worker Telegram
│   ├── server/index.js         # Express app, CORS, Swagger (/docs, /openapi.json)
│   ├── routes/index.js         # Daftar router per layanan
│   ├── config/                 # Koneksi PostgreSQL, Elasticsearch, Telegram
│   ├── middlewares/            # auth (JWT + role), validate (Joi), error handler
│   ├── exceptions/             # ClientError, NotFound, Authentication, Authorization, Invariant
│   ├── security/               # Pembuatan dan verifikasi token
│   ├── services/<layanan>/     # routes, controllers, repositories, validator per fitur
│   ├── docs/openapi.js         # Spesifikasi OpenAPI
│   └── utils/                  # Format respons dan rumus status stok
├── tests/                      # Vitest + Supertest
└── Dockerfile
```

---

## 4. Konfigurasi

Salin `.env.example` menjadi `.env`. Jangan commit `.env`.

| Variabel | Wajib | Kegunaan |
| --- | --- | --- |
| `HOST`, `PORT` | Ya | Alamat server (default port `3000`). |
| `PGUSER`, `PGHOST`, `PGPASSWORD`, `PGDATABASE`, `PGPORT` | Ya | Koneksi PostgreSQL. |
| `ACCESS_TOKEN_KEY`, `REFRESH_TOKEN_KEY` | Ya | Secret JWT. Gunakan string acak yang panjang. |
| `ACCESS_TOKEN_AGE` | Tidak | Masa berlaku access token (default `24h`). |
| `AI_SERVICE_URL` | Ya | Alamat AI service FastAPI (prediksi, insight, chatbot). |
| `ELASTICSEARCH_URL` | Tidak | Bila kosong atau tidak bisa dihubungi, pencarian memakai PostgreSQL. |
| `TELEGRAM_ENABLED`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Tidak | Notifikasi stok Telegram (default nonaktif). |
| `PUBLIC_APP_URL` | Tidak | Alamat frontend untuk tautan di pesan Telegram. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Ya | Akun owner yang dibuat `seed:admin`. Ganti nilai contoh sebelum deploy. |

---

## 5. Menjalankan

### Dengan Docker (disarankan)

Dari root repository jalankan `docker compose up -d`. Backend tersedia di **<http://localhost:3000>** dan Swagger di **<http://localhost:3000/docs>**. Panduan lengkap ada di [`README.md`](../README.md) dan [`docs/application-runbook.md`](../docs/application-runbook.md).

### Tanpa Docker

Butuh **Node.js 22** dan PostgreSQL yang sudah berjalan.

```bash
cd backend
cp .env.example .env      # lalu isi koneksi database dan secret
npm ci
npm run migrate up        # buat tabel
npm run seed:admin        # akun owner
npm run seed:ds           # opsional: 401 SKU + transaksi demo
npm run start:dev         # nodemon, reload otomatis
```

> `npm run seed:ds` mengisi ulang data demo. Jalankan hanya pada database lokal atau database demo, bukan database yang sudah dipakai toko.

Setelah impor data, jalankan prediksi sekali (menu Prediksi & Restock atau `POST /forecasts/generate`) karena nilai awal `min_stock = 1` dan `order_up_to = 2` masih bawaan.

---

## 6. Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm start` | Migrasi, buat akun owner, lalu jalankan server (dipakai container produksi). |
| `npm run start:dev` | Server dengan nodemon. |
| `npm run migrate up` / `npm run migrate down` | Menjalankan atau membatalkan migrasi. |
| `npm run seed:admin` | Membuat akun owner. |
| `npm run seed:ds` | Memuat data demo tim Data Science. |
| `npm test` | Menjalankan seluruh tes Vitest. |

---

## 7. Pengujian

Tes ada di folder [`tests/`](tests):

- [`inventory.test.js`](tests/inventory.test.js) memuat dua kelompok tes:
  - Aturan tanpa database: status stok mengikuti stok minimum, harga grosir otomatis, dan rumus risiko stok DS.
  - Uji integrasi API dengan Supertest: health check, penolakan tanpa token, login salah, validasi produk, stok masuk (`stock_before` / `stock_after`), penolakan jumlah melebihi stok, harga eceran dan grosir otomatis beserta peringatan stok, filter transaksi mitra, prediksi dan insight, chatbot admin dan publik, serta kelola pengguna.
- [`ds-predictions.test.js`](tests/ds-predictions.test.js) menguji `GET /ds-predictions` dan `GET /insights`: wajib login, aman bila berkas DS hilang atau rusak, serta menggabungkan stok terkini dengan filter jenjang dan tingkat risiko.

```bash
cd backend
npm test
```

Uji integrasi butuh PostgreSQL sesuai `.env`. Jalankan pada database khusus tes karena tes membuat dan mengubah data. CI menjalankan tes ini otomatis di setiap pull request (job **Backend tests** di `.github/workflows/ci.yml`).

---

## 8. Deploy

Versi demo berjalan di VPS tim memakai Docker Compose dan Nginx (HTTPS, satu domain):

| Layanan | Alamat |
| --- | --- |
| Base URL API | <https://asisamalmulia.store/api> |
| Health check | <https://asisamalmulia.store/api/health> |
| Swagger | <https://asisamalmulia.store/api/docs/> |
| OpenAPI JSON | <https://asisamalmulia.store/openapi.json> |

AI service hanya bisa diakses backend lewat jaringan internal Docker. Deploy demo memakai pencarian PostgreSQL tanpa Elasticsearch.
