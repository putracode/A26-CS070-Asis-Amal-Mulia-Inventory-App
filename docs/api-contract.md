# API Contract & Integration Schema - Asis Amal Mulia Inventory App

Dokumen ini merupakan **kontrak resmi pertukaran data (JSON Request/Response, Endpoint, Kode Error, dan Aturan Fallback)** antara 3 *learning path* Tim **A26-CS070** (*Capstone Asah 2026*).

## Kontrak backend (OpenAPI / Swagger)

Kontrak REST API backend didaftarkan sebagai OpenAPI 3.0 di `backend/src/docs/openapi.js` dan dapat dibaca langsung:

- Swagger UI: <http://localhost:3000/docs>
- Dokumen OpenAPI JSON: <http://localhost:3000/openapi.json>

Ketentuan autentikasi dan hak akses:

- Login: `POST /authentications` dengan `email` dan `password`; response berisi `accessToken`, `refreshToken`, dan `user`.
- Tidak ada pendaftaran mandiri. Pendaftaran akun hanya melalui `POST /users` oleh super admin (role `owner`).
- Satu akun super admin dapat mendaftarkan akun `staff` (karyawan) atau `owner` lain sesuai kebutuhan lewat `POST /users`; daftar, ubah, dan hapus akun juga khusus super admin.
- Role `staff` tidak dapat mengakses `/users` (403) maupun menghapus produk.