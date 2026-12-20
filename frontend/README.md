# Frontend - Asis Amal Mulia Inventory App

> Antarmuka web untuk **Toko Seragam Asis Amal Mulia Family**: landing page publik untuk pembeli dan aplikasi internal untuk owner dan staf (stok, penjualan, prediksi, dan insight).
> Dibangun dengan **React 19 + Vite 8 + Tailwind CSS 3**, berkomunikasi dengan backend Express lewat REST API.

---

## 1. Fitur

### Halaman publik

| Route | Halaman | Isi |
| --- | --- | --- |
| `/` | Landing page | Katalog dan harga per jenjang (SD, SMP, SMA/SMK, Pramuka, atribut), panduan ukuran, grosir sekolah, cara pesan, lokasi toko, FAQ, tombol WhatsApp, dan chatbot publik. |
| `/login` | Masuk | Login owner atau staf. |

### Aplikasi internal (wajib login)

| Route | Menu | Akses | Isi |
| --- | --- | --- | --- |
| `/dasbor` | Dasbor & Insight | Owner, staf | Ringkasan 30 hari, peta stok per ukuran, rekomendasi restock, analisis penjualan, dan Smart Insight. |
| `/produk` | Produk & Stok | Owner, staf | Daftar produk, status stok, harga eceran/grosir, tambah dan ubah produk. |
| `/stok-masuk` | Stok Masuk | Owner, staf | Catat barang masuk dan penyesuaian stok, riwayat, dan ringkasan bulanan. |
| `/penjualan` | Penjualan | Owner, staf | Catat nota eceran/grosir, riwayat transaksi, dan ekspor Excel. |
| `/prediksi` | Prediksi & Restock | Owner, staf | Prediksi permintaan, stok minimum per SKU, dan draf pesanan restock. |
| `/asisten` | Asisten AI | Owner, staf | Chatbot untuk bertanya kondisi toko. |
| `/pengguna` | Kelola Pengguna | Owner | Tambah, ubah, dan hapus akun staf. |
| `/notifikasi-telegram` | Notifikasi Telegram | Owner | Pengaturan notifikasi stok via Telegram. |

Route yang tidak dikenal diarahkan ke `/`, dan `/insight` diarahkan ke bagian Analisis di Dasbor.

---

## 2. Teknologi

| Kebutuhan | Library |
| --- | --- |
| UI dan routing | React 19, React Router 7 |
| Build dan dev server | Vite 8 |
| Styling | Tailwind CSS 3 dengan token desain di `src/index.css` dan `tailwind.config.js` |
| HTTP client | Axios (dengan refresh token otomatis) |
| Tabel | DataTables (`datatables.net-react`) + JSZip untuk ekspor Excel |
| Grafik | Recharts |
| Ikon | lucide-react |
| Notifikasi dan dialog | react-hot-toast, SweetAlert2 |

---

## 3. Struktur Folder

```text
frontend/
├── public/
│   └── images/            # Foto produk toko (WebP) untuk landing page
├── src/
│   ├── App.jsx            # Daftar route dan guard login/role
│   ├── main.jsx           # Entry point React
│   ├── index.css          # Token desain (warna, tipografi, animasi) dan utilitas global
│   ├── components/        # Komponen bersama: layout, tabel, dialog, Smart Insight, chatbot
│   ├── config/store.js    # Kontak publik toko: WhatsApp, Instagram, alamat, jam buka, peta
│   ├── data/
│   │   ├── landing.js     # Isi landing page: katalog, harga, tabel ukuran, langkah pesan, FAQ
│   │   └── nav.js         # Menu aplikasi dan hak akses per role
│   ├── lib/
│   │   ├── inventory.js   # Helper format angka/rupiah/satuan, pengelompokan produk
│   │   ├── session.js     # Simpan dan baca sesi login (localStorage)
│   │   └── ui-helpers.js  # Helper className dan status stok
│   ├── pages/
│   │   ├── Landing.jsx    # Landing page publik
│   │   ├── Login.jsx
│   │   └── app/           # Halaman aplikasi internal
│   ├── services/api.js    # Instance Axios, token, dan refresh otomatis
│   └── styles/            # Style tambahan DataTables
├── Dockerfile             # Target dev (Vite) dan prod (Nginx)
├── nginx.conf             # Fallback SPA untuk build produksi
├── tailwind.config.js
└── vite.config.js
```

---

## 4. Konfigurasi

Salin `.env.example` menjadi `.env` bila menjalankan frontend tanpa Docker.

| Variabel | Wajib | Default | Kegunaan |
| --- | --- | --- | --- |
| `VITE_API_URL` | Ya | `http://localhost:3000` | Alamat backend REST API. |
| `VITE_STREAMLIT_URL` | Tidak | – | Tautan ke dasbor Streamlit tim Data Science di bagian Analisis. Bila kosong, tautannya tidak ditampilkan. |
| `VITE_USE_POLLING` | Tidak | `false` | Set `true` bila perubahan file tidak terdeteksi (misalnya folder proyek di drive Windows dari WSL). Di Docker Compose diatur lewat `WATCH_POLLING` di `.env` root. |

Variabel `VITE_*` dibaca saat **build**. Setelah mengubahnya, restart dev server atau build ulang.

---

## 5. Menjalankan

### Dengan Docker (disarankan)

Dari root repository, jalankan seluruh layanan (frontend, backend, AI service, PostgreSQL, Elasticsearch):

```bash
docker compose up -d
```

Lalu buka **<http://localhost:5173>**. Folder `frontend/` di-mount ke container, sehingga perubahan kode langsung dimuat ulang (hot reload). Panduan lengkap ada di [`README.md`](../README.md#5-panduan-development-dengan-docker) dan [`docs/application-runbook.md`](../docs/application-runbook.md).

Setelah `package.json` berubah, build ulang dan perbarui `node_modules` di container:

```bash
docker compose up -d --build -V frontend
```

### Tanpa Docker

Butuh **Node.js 22** (minimal 20.19, syarat Vite 8 dan ESLint 10) dan backend yang sudah berjalan.

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

### Login

Gunakan `ADMIN_EMAIL` dan `ADMIN_PASSWORD` dari `.env` root (akun owner). Akun staf contoh tersedia setelah menjalankan `docker compose exec backend npm run seed:ds`.

---

## 6. Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Dev server Vite di port 5173. |
| `npm run lint` | Pemeriksaan ESLint. |
| `npm run build` | Build produksi ke `dist/`. |
| `npm run preview` | Menjalankan hasil build secara lokal. |

Sebelum membuat pull request, jalankan `npm run lint` dan `npm run build`, lalu periksa perubahan antarmuka di browser (desktop dan HP).

---

## 7. Integrasi API

- Semua request lewat `src/services/api.js`. Access token dikirim di header `Authorization: Bearer …`.
- Bila backend membalas `401`, Axios memperbarui access token memakai refresh token (`PUT /authentications`) lalu mengulang request. Bila gagal, sesi dihapus dan pengguna diarahkan ke login.
- Kontrak endpoint mengikuti [`docs/api-contract.md`](../docs/api-contract.md) dan spesifikasi OpenAPI backend di [`backend/src/docs/openapi.js`](../backend/src/docs/openapi.js). Bila kontrak berubah, sesuaikan halaman yang memakainya.

---

## 8. Panduan Pengembangan

### Mengubah isi landing page

Isi landing page dipisah dari tampilan, sehingga teks dan harga bisa diubah tanpa menyentuh JSX:

- **Katalog, harga, isi paket, tabel ukuran, langkah pesan, FAQ**: `src/data/landing.js`
- **Nomor WhatsApp, Instagram, alamat, jam buka, peta**: `src/config/store.js`
- **Foto produk**: simpan di `public/images/` (format WebP, lebar sekitar 1200 px), lalu isi `photo.src` di `src/data/landing.js`. Foto yang belum ada masih memakai Unsplash lewat `photo.id`.

### Warna dan desain

- Mockup antarmuka dibuat di Figma sebelum pengembangan: [Figma - Asis Amal Mulia](https://www.figma.com/design/kKBgLHNYuNKsS5dQT8vku1/Untitled?node-id=0-1).
- Token warna aplikasi internal (`brand`, `fg`, `line`, dan lainnya) didefinisikan sebagai CSS variable di `src/index.css` dan dipetakan di `tailwind.config.js`.
- Landing page memakai warna logo toko: `asis-blue` (`#004AAD`), `asis-red` (`#EC0C0A`), dan `asis-yellow` (`#FFDF5A`).
- Font utama: **Geist**.

### Satuan jumlah barang

Produk dijual per **potong** (`pcs`) atau per **bungkus** (`bks`, misalnya topi). Aturannya:

- Total yang mencampur beberapa produk diberi label **"unit"**, dengan rincian "99 potong · 31 bungkus" bila ruang cukup.
- Baris untuk satu produk memakai satuan produk itu sendiri.
- Bungkus tidak dikonversi ke potong.

Gunakan helper `formatUnits`, `sumByUnit`, dan `unitBreakdown` dari `src/lib/inventory.js`.

### Aksesibilitas

Komponen interaktif memakai elemen semantik (`button`, `nav`, `dialog`), atribut ARIA untuk tab dan accordion, dan menghormati `prefers-reduced-motion` untuk animasi.

---

## 9. Build Produksi

`Dockerfile` target `prod` membangun aplikasi lalu menyajikannya dengan Nginx. `nginx.conf` mengarahkan semua route ke `index.html` agar React Router bekerja saat halaman di-refresh.

```bash
docker build --target prod --build-arg VITE_API_URL=https://api.contoh.com -t asis-frontend ./frontend
```

Versi demo berjalan di VPS tim (Docker Compose + Nginx, HTTPS):

| Halaman | Alamat |
| --- | --- |
| Landing page | <https://asisamalmulia.store> |
| Login aplikasi | <https://asisamalmulia.store/login> |
