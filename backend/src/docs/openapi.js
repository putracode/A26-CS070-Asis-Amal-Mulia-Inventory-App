/**
 * Kontrak API backend dalam format OpenAPI 3.0.3.
 * Sumber kebenaran endpoint, role, dan bentuk request/response backend.
 * Swagger UI tersedia di GET /docs, dokumen mentah di GET /openapi.json.
 */

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

const ok = (description, dataSchema) => ({
  description,
  content: {
    "application/json": {
      schema: {
        allOf: [
          ref("ApiSuccess"),
          {
            type: "object",
            properties: {
              data: dataSchema ?? { nullable: true, example: null },
            },
          },
        ],
      },
    },
  },
});

const errorResponse = (description, example) => ({
  description,
  content: {
    "application/json": {
      schema: ref("ApiError"),
      example,
    },
  },
});

const badRequest = {
  $ref: "#/components/responses/BadRequest",
};
const unauthorized = {
  $ref: "#/components/responses/Unauthorized",
};
const forbidden = {
  $ref: "#/components/responses/Forbidden",
};
const notFound = {
  $ref: "#/components/responses/NotFound",
};

const pathId = (description) => ({
  name: "id",
  in: "path",
  required: true,
  description,
  schema: { type: "string" },
});

const query = (name, description, schema = { type: "string" }) => ({
  name,
  in: "query",
  required: false,
  description,
  schema,
});

const jsonBody = (schema, required = true) => ({
  required,
  content: {
    "application/json": { schema },
  },
});

const nullableString = { type: "string", nullable: true };

const openapi = {
  openapi: "3.0.3",
  info: {
    title: "Asis Amal Mulia Inventory API",
    version: "1.0.0",
    description: [
      "Kontrak REST API backend untuk aplikasi inventaris dan penjualan Toko Seragam Asis Amal Mulia.",
      "",
      "**Peran dan hak akses**",
      "- `owner` adalah **super admin** pemilik toko. Hanya super admin yang dapat melihat, mendaftarkan, mengubah, dan menghapus akun pengguna melalui `/users`.",
      "- `staff` adalah karyawan. Staff dapat memakai katalog produk, stok masuk, transaksi penjualan, prediksi, dan asisten AI, tetapi tidak dapat mengelola akun maupun menghapus produk.",
      "- Tidak ada pendaftaran mandiri. Pendaftaran akun dilakukan oleh super admin melalui `POST /users`.",
      "",
      "**Autentikasi**",
      "1. Panggil `POST /authentications` dengan email dan kata sandi.",
      "2. Salin `data.accessToken`.",
      "3. Klik **Authorize** di Swagger UI dan masukkan token tersebut (skema Bearer JWT).",
    ].join("\n"),
  },
  servers: [
    { url: "/", description: "Server yang sedang melayani dokumen ini" },
    { url: "http://localhost:3000", description: "Backend lokal (Docker Compose)" },
  ],
  tags: [
    { name: "Health", description: "Status layanan" },
    { name: "Authentications", description: "Login, pembaruan access token, dan logout" },
    { name: "Users", description: "Pengelolaan akun oleh super admin (role owner)" },
    { name: "Products", description: "Katalog produk dan status stok" },
    { name: "Stock Movements", description: "Pencatatan stok masuk, keluar, dan penyesuaian" },
    { name: "Transactions", description: "Pencatatan dan riwayat transaksi penjualan" },
    { name: "Notifications", description: "Notifikasi stok menipis/kritis via Telegram (khusus super admin)" },
    { name: "Forecasts & Insights", description: "Prediksi stok, insight bisnis, dan asisten AI" },
  ],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Access token dari POST /authentications (Authorization: Bearer <token>).",
      },
    },
    responses: {
      BadRequest: errorResponse("Validasi request gagal atau aturan bisnis dilanggar.", {
        code: 400,
        status: "failed",
        message: "Format email tidak valid.",
        data: null,
      }),
      Unauthorized: errorResponse("Token tidak ada, kedaluwarsa, atau kredensial salah.", {
        code: 401,
        status: "failed",
        message: "Unauthorized",
        data: null,
      }),
      Forbidden: errorResponse("Akun tidak memiliki hak akses (khusus super admin/owner).", {
        code: 403,
        status: "failed",
        message: "Anda tidak memiliki akses untuk aksi ini",
        data: null,
      }),
      NotFound: errorResponse("Data tidak ditemukan.", {
        code: 404,
        status: "failed",
        message: "Produk tidak ditemukan",
        data: null,
      }),
      ServiceUnavailable: errorResponse("Layanan AI belum aktif atau tidak dapat dijangkau.", {
        code: 503,
        status: "failed",
        message: "Layanan asisten AI belum aktif atau tidak dapat dijangkau",
        data: null,
      }),
    },
    schemas: {
      ApiSuccess: {
        type: "object",
        description: "Amplop response sukses dari backend.",
        required: ["code", "status", "message", "data"],
        properties: {
          code: { type: "integer", example: 200 },
          status: { type: "string", enum: ["success"] },
          message: { type: "string", example: "Login berhasil" },
          data: {},
          meta: {
            type: "object",
            description: "Metadata opsional, mis. ringkasan dan paginasi daftar transaksi.",
            additionalProperties: true,
          },
        },
      },
      ApiError: {
        type: "object",
        description: "Amplop response gagal dari backend.",
        required: ["code", "status", "message", "data"],
        properties: {
          code: { type: "integer", example: 400 },
          status: { type: "string", enum: ["failed"] },
          message: { type: "string", example: "Format email tidak valid." },
          data: { nullable: true, example: null },
        },
      },
      UserRole: {
        type: "string",
        enum: ["owner", "staff"],
        description: "`owner` = super admin (kelola semua data dan akun); `staff` = karyawan.",
        example: "staff",
      },
      User: {
        type: "object",
        required: ["id", "email", "fullname", "role"],
        properties: {
          id: { type: "string", example: "user-1a2b3c4d5e6f7g8h" },
          email: { type: "string", format: "email", example: "nadia@amalmulia.id" },
          fullname: { type: "string", example: "Nadia Rahya" },
          role: ref("UserRole"),
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: {
            type: "string",
            format: "email",
            maxLength: 254,
            example: "owner@asisamalmulia.com",
          },
          password: { type: "string", format: "password", example: "password" },
        },
      },
      RefreshTokenRequest: {
        type: "object",
        required: ["refreshToken"],
        properties: {
          refreshToken: { type: "string", example: "eyJhbGciOiJIUzI1NiIs..." },
        },
      },
      UserCreateRequest: {
        type: "object",
        description:
          "Data pendaftaran akun oleh super admin. Akun langsung aktif dan dapat dipakai login.",
        required: ["email", "password", "fullname"],
        properties: {
          email: {
            type: "string",
            format: "email",
            maxLength: 254,
            example: "siti@amalmulia.id",
          },
          password: { type: "string", minLength: 6, example: "rahasia123" },
          fullname: { type: "string", minLength: 2, maxLength: 100, example: "Siti Aminah" },
          role: {
            allOf: [ref("UserRole")],
            default: "staff",
            description: "Default `staff`. Pilih `owner` hanya bila akun juga perlu menjadi super admin.",
          },
        },
      },
      UserUpdateRequest: {
        type: "object",
        description: "Minimal satu field harus diisi. Field yang tidak dikirim tidak berubah.",
        minProperties: 1,
        properties: {
          email: {
            type: "string",
            format: "email",
            maxLength: 254,
            example: "siti.baru@amalmulia.id",
          },
          password: { type: "string", minLength: 6, example: "sandiBaru123" },
          fullname: { type: "string", minLength: 2, maxLength: 100, example: "Siti Aminah" },
          role: ref("UserRole"),
        },
      },
      Product: {
        type: "object",
        required: [
          "id",
          "sku_code",
          "category",
          "variant_name",
          "full_name",
          "school_level",
          "size",
          "unit",
          "current_stock",
          "retail_price",
          "wholesale_price",
          "min_wholesale_qty",
        ],
        properties: {
          id: { type: "string", example: "prod-1a2b3c4d5e6f7g8h" },
          sku_code: { type: "string", example: "ATSD-001" },
          category: { type: "string", example: "Atasan Pendek" },
          variant_name: { type: "string", example: "Putih" },
          full_name: { type: "string", example: "Atasan Pendek Putih (Uk. M)" },
          school_level: { type: "string", example: "SD" },
          size: { type: "string", example: "M" },
          unit: { type: "string", enum: ["pcs", "bks"], example: "pcs" },
          current_stock: { type: "integer", minimum: 0, example: 42 },
          retail_price: { type: "integer", minimum: 1, example: 70000 },
          wholesale_price: { type: "integer", minimum: 1, example: 65000 },
          min_wholesale_qty: { type: "integer", minimum: 1, example: 11 },
          min_stock: { type: "integer", minimum: 0, example: 12 },
          order_up_to: { type: "integer", minimum: 0, example: 24 },
          alert_status: { type: "string", enum: ["KRITIS", "MENIPIS", "AMAN"], example: "AMAN" },
          recommended_restock_qty: { type: "integer", minimum: 0, example: 0 },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
      },
      ProductCreateRequest: {
        type: "object",
        required: [
          "sku_code",
          "category",
          "variant_name",
          "school_level",
          "size",
          "retail_price",
          "wholesale_price",
        ],
        properties: {
          sku_code: { type: "string", minLength: 2, maxLength: 50, example: "ATSD-001" },
          category: { type: "string", minLength: 2, maxLength: 100, example: "Atasan Pendek" },
          variant_name: { type: "string", minLength: 1, maxLength: 100, example: "Putih" },
          full_name: { type: "string", minLength: 2, maxLength: 255, example: "Atasan Pendek Putih (Uk. M)" },
          school_level: { type: "string", minLength: 2, maxLength: 80, example: "SD" },
          size: { type: "string", minLength: 1, maxLength: 50, example: "M" },
          unit: { type: "string", enum: ["pcs", "bks"], default: "pcs" },
          current_stock: { type: "integer", minimum: 0, default: 0, example: 40 },
          retail_price: { type: "integer", minimum: 1, example: 70000 },
          wholesale_price: {
            type: "integer",
            minimum: 1,
            description: "Tidak boleh lebih tinggi dari retail_price.",
            example: 65000,
          },
          min_wholesale_qty: { type: "integer", minimum: 1, default: 11, example: 11 },
        },
      },
      ProductUpdateRequest: {
        type: "object",
        minProperties: 1,
        description: "Perubahan parsial. Stok hanya berubah lewat /stock-movements; min_stock lewat forecasting.",
        properties: {
          sku_code: { type: "string", minLength: 2, maxLength: 50 },
          category: { type: "string", minLength: 2, maxLength: 100 },
          variant_name: { type: "string", minLength: 1, maxLength: 100 },
          full_name: { type: "string", minLength: 2, maxLength: 255 },
          school_level: { type: "string", minLength: 2, maxLength: 80 },
          size: { type: "string", minLength: 1, maxLength: 50 },
          unit: { type: "string", enum: ["pcs", "bks"] },
          retail_price: { type: "integer", minimum: 1 },
          wholesale_price: { type: "integer", minimum: 1 },
          min_wholesale_qty: { type: "integer", minimum: 1 },
        },
      },
      StockMovementCreateRequest: {
        type: "object",
        required: ["productId", "movementType", "quantity"],
        properties: {
          productId: { type: "string", example: "prod-1a2b3c4d5e6f7g8h" },
          movementType: {
            type: "string",
            enum: ["IN", "OUT", "ADJUSTMENT"],
            description: "IN/ADJUSTMENT menambah stok; OUT mengurangi stok.",
            example: "IN",
          },
          quantity: { type: "integer", minimum: 1, example: 24 },
          notes: { type: "string", maxLength: 500, nullable: true, example: "Restok supplier" },
        },
      },
      StockMovement: {
        type: "object",
        properties: {
          id: { type: "string", example: "stk-1a2b3c4d5e6f7g8h" },
          product_id: { type: "string" },
          user_id: { type: "string" },
          movement_type: { type: "string", enum: ["IN", "OUT", "ADJUSTMENT"] },
          quantity: { type: "integer" },
          stock_before: { type: "integer" },
          stock_after: { type: "integer" },
          notes: nullableString,
          created_at: { type: "string", format: "date-time" },
          sku_code: { type: "string" },
          product_name: { type: "string" },
          recorded_by: { type: "string" },
        },
        additionalProperties: true,
      },
      TransactionCreateRequest: {
        type: "object",
        required: ["items"],
        properties: {
          customerCode: {
            type: "string",
            pattern: "^(UMUM|[A-Z]{2,4}-\\d{2,3})$",
            default: "UMUM",
            description: "UMUM untuk pembeli umum; PG-01/SEK-01 untuk mitra atau sekolah.",
            example: "UMUM",
          },
          paymentMethod: {
            type: "string",
            enum: ["Tunai", "Transfer", "Debit", "QRIS"],
            default: "Tunai",
          },
          transactionDate: { type: "string", format: "date", example: "2026-12-19" },
          notes: { type: "string", maxLength: 500, nullable: true },
          items: {
            type: "array",
            minItems: 1,
            description: "productId tidak boleh duplikat. Harga dihitung server.",
            items: {
              type: "object",
              required: ["productId", "quantity"],
              properties: {
                productId: { type: "string", example: "prod-1a2b3c4d5e6f7g8h" },
                quantity: { type: "integer", minimum: 1, example: 2 },
              },
            },
          },
        },
      },
      Transaction: {
        type: "object",
        properties: {
          id: { type: "string", example: "trx-1a2b3c4d5e6f7g8h" },
          transaction_code: { type: "string", example: "TRX-20261219-0001" },
          transaction_date: { type: "string", format: "date" },
          customer_code: { type: "string", example: "UMUM" },
          payment_method: { type: "string", enum: ["Tunai", "Transfer", "Debit", "QRIS"] },
          total_qty: { type: "integer", example: 2 },
          total_amount: { type: "integer", example: 140000 },
          notes: nullableString,
          user_id: { type: "string", nullable: true },
          recorded_by: { type: "string" },
          created_at: { type: "string", format: "date-time" },
          items_summary: { type: "string", example: "Atasan Pendek Putih (Uk. M) ×2" },
          items: {
            type: "array",
            description: "Tersedia pada detail transaksi.",
            items: { type: "object", additionalProperties: true },
          },
        },
        additionalProperties: true,
      },
      GenerateForecastRequest: {
        type: "object",
        properties: {
          weeksAhead: { type: "integer", minimum: 1, maximum: 12, default: 4 },
          startDate: {
            type: "string",
            pattern: "^\\d{4}-\\d{2}-\\d{2}$",
            nullable: true,
            example: "2026-12-21",
          },
          schoolLevel: { type: "string", maxLength: 80, nullable: true, example: "SD" },
          category: { type: "string", maxLength: 100, nullable: true, example: "Atasan Pendek" },
        },
      },
      ChatbotRequest: {
        type: "object",
        required: ["question"],
        properties: {
          question: { type: "string", minLength: 1, maxLength: 1000, example: "Produk apa yang perlu segera direstok?" },
          sessionId: { type: "string", minLength: 1, maxLength: 100, example: "session-user-123" },
          messages: {
            type: "array",
            maxItems: 30,
            items: {
              type: "object",
              required: ["role", "content"],
              properties: {
                role: { type: "string", enum: ["user", "assistant"] },
                content: { type: "string", minLength: 1, maxLength: 4000 },
              },
            },
          },
        },
      },
      PublicChatbotHistoryItem: {
        type: "object",
        required: ["role", "content"],
        properties: {
          role: { type: "string", enum: ["user", "assistant"] },
          content: { type: "string", minLength: 1, maxLength: 500 },
        },
      },
      PublicChatbotRequest: {
        type: "object",
        required: ["question"],
        properties: {
          question: {
            type: "string",
            minLength: 1,
            maxLength: 300,
            example: "Jam buka toko hari ini sampai jam berapa?",
          },
          history: {
            type: "array",
            maxItems: 6,
            items: ref("PublicChatbotHistoryItem"),
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Cek kesehatan backend",
        security: [],
        responses: {
          200: ok("Backend berjalan.", {
            type: "object",
            properties: {
              timestamp: { type: "string", format: "date-time" },
            },
          }),
        },
      },
    },
    "/authentications": {
      post: {
        tags: ["Authentications"],
        summary: "Login (masuk ke aplikasi)",
        description:
          "Menukar email dan kata sandi dengan access token, refresh token, dan profil pengguna. Tidak ada endpoint registrasi publik; pendaftaran akun dilakukan super admin melalui POST /users.",
        security: [],
        requestBody: jsonBody(ref("LoginRequest")),
        responses: {
          200: ok("Login berhasil.", {
            type: "object",
            required: ["accessToken", "refreshToken", "user"],
            properties: {
              accessToken: { type: "string" },
              refreshToken: { type: "string" },
              user: ref("User"),
            },
          }),
          400: badRequest,
          401: errorResponse("Email atau kata sandi salah.", {
            code: 401,
            status: "failed",
            message: "Kredensial yang anda berikan salah",
            data: null,
          }),
        },
      },
      put: {
        tags: ["Authentications"],
        summary: "Perbarui access token",
        security: [],
        requestBody: jsonBody(ref("RefreshTokenRequest")),
        responses: {
          200: ok("Access token berhasil diperbarui.", {
            type: "object",
            properties: { accessToken: { type: "string" } },
          }),
          400: badRequest,
        },
      },
      delete: {
        tags: ["Authentications"],
        summary: "Logout",
        requestBody: jsonBody(ref("RefreshTokenRequest")),
        responses: {
          200: ok("Refresh token berhasil dihapus.", null),
          400: badRequest,
          401: unauthorized,
        },
      },
    },
    "/users/me": {
      get: {
        tags: ["Users"],
        summary: "Profil pengguna yang sedang login",
        responses: {
          200: ok("Profil pengguna berhasil diambil.", ref("User")),
          401: unauthorized,
          404: notFound,
        },
      },
    },
    "/users": {
      get: {
        tags: ["Users"],
        summary: "Daftar semua pengguna (super admin)",
        description: "Hanya role `owner` (super admin) yang boleh mengakses.",
        responses: {
          200: ok("Daftar pengguna berhasil diambil.", {
            type: "array",
            items: ref("User"),
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
      post: {
        tags: ["Users"],
        summary: "Daftarkan akun baru (super admin)",
        description:
          "Pendaftaran akun dilakukan oleh satu akun super admin (role `owner`). Super admin dapat membuat akun karyawan (`staff`) atau super admin lain (`owner`) sesuai kebutuhan. Akun langsung aktif dan dapat dipakai login.",
        responses: {
          201: ok("Akun pengguna berhasil dibuat.", ref("User")),
          400: badRequest,
          401: unauthorized,
          403: forbidden,
        },
        requestBody: jsonBody(ref("UserCreateRequest")),
      },
    },
    "/users/{id}": {
      put: {
        tags: ["Users"],
        summary: "Ubah akun pengguna (super admin)",
        description:
          "Semua field opsional, minimal satu diisi. Super admin tidak dapat menurunkan perannya sendiri saat sedang login.",
        parameters: [pathId("ID pengguna.")],
        requestBody: jsonBody(ref("UserUpdateRequest")),
        responses: {
          200: ok("Akun pengguna berhasil diperbarui.", ref("User")),
          400: badRequest,
          401: unauthorized,
          403: forbidden,
          404: notFound,
        },
      },
      delete: {
        tags: ["Users"],
        summary: "Hapus akun pengguna (super admin)",
        description: "Super admin tidak dapat menghapus akunnya sendiri yang sedang login.",
        parameters: [pathId("ID pengguna.")],
        responses: {
          200: ok("Akun pengguna berhasil dihapus.", null),
          400: badRequest,
          401: unauthorized,
          403: forbidden,
          404: notFound,
        },
      },
    },
    "/products": {
      get: {
        tags: ["Products"],
        summary: "Daftar produk",
        description:
          "Parameter `search` memakai indeks Elasticsearch bila aktif (fallback PostgreSQL) lalu menghidrasi stok terkini dari database.",
        parameters: [
          query("search", "Cari pada nama, SKU, varian, kategori, jenjang, atau ukuran (Elasticsearch bila aktif)."),
          query("category", "Filter kategori (contains, case-insensitive)."),
          query("school_level", "Filter jenjang (contains, case-insensitive)."),
          query("size", "Filter ukuran (exact, case-insensitive)."),
          query("alert_status", "Filter status stok.", {
            type: "string",
            enum: ["KRITIS", "MENIPIS", "AMAN"],
          }),
          query("lowStockOnly", "`true` untuk hanya stok menipis/kritis.", {
            type: "boolean",
          }),
          query("limit", "Jumlah baris per halaman (default 100, maks 500).", {
            type: "integer",
            minimum: 1,
            maximum: 500,
            default: 100,
          }),
          query("offset", "Offset paginasi.", { type: "integer", minimum: 0, default: 0 }),
        ],
        responses: {
          200: ok("Daftar produk berhasil diambil.", {
            type: "array",
            items: ref("Product"),
          }),
          401: unauthorized,
        },
      },
      post: {
        tags: ["Products"],
        summary: "Tambah produk",
        requestBody: jsonBody(ref("ProductCreateRequest")),
        responses: {
          201: ok("Produk berhasil ditambahkan.", ref("Product")),
          400: badRequest,
          401: unauthorized,
        },
      },
    },
    "/products/search": {
      get: {
        tags: ["Products"],
        summary: "Pencarian stok cepat (Elasticsearch)",
        description:
          "Pencarian prefix/frasa pada nama produk, SKU, varian, kategori, jenjang, dan ukuran. Hasil diurutkan berdasarkan relevansi. `meta.engine` bernilai `elasticsearch` atau `postgresql` saat fallback, dan `meta.tookMs` adalah waktu respons pencarian.",
        parameters: [
          {
            name: "q",
            in: "query",
            required: true,
            description: "Kata kunci pencarian (mis. `rok smp l` atau `SKU-0001`).",
            schema: { type: "string", minLength: 1 },
          },
          query("limit", "Maksimum hasil cepat (default 6, maks 50).", {
            type: "integer",
            minimum: 1,
            maximum: 50,
            default: 6,
          }),
        ],
        responses: {
          200: ok("Hasil pencarian produk berhasil diambil.", {
            type: "array",
            items: ref("Product"),
          }),
          400: badRequest,
          401: unauthorized,
        },
      },
    },
    "/products/low-stock": {
      get: {
        tags: ["Products"],
        summary: "Daftar produk stok menipis dan kritis",
        responses: {
          200: ok("Daftar produk stok menipis & kritis berhasil diambil.", {
            type: "array",
            items: ref("Product"),
          }),
          401: unauthorized,
        },
      },
    },
    "/products/{id}": {
      get: {
        tags: ["Products"],
        summary: "Detail produk",
        parameters: [pathId("ID produk.")],
        responses: {
          200: ok("Detail produk berhasil diambil.", ref("Product")),
          401: unauthorized,
          404: notFound,
        },
      },
      put: {
        tags: ["Products"],
        summary: "Ubah produk",
        parameters: [pathId("ID produk.")],
        requestBody: jsonBody(ref("ProductUpdateRequest")),
        responses: {
          200: ok("Produk berhasil diperbarui.", ref("Product")),
          400: badRequest,
          401: unauthorized,
          404: notFound,
        },
      },
      delete: {
        tags: ["Products"],
        summary: "Hapus produk (super admin)",
        description: "Hanya role `owner` yang boleh menghapus produk.",
        parameters: [pathId("ID produk.")],
        responses: {
          200: ok("Produk berhasil dihapus.", null),
          400: badRequest,
          401: unauthorized,
          403: forbidden,
          404: notFound,
        },
      },
    },
    "/stock-movements": {
      get: {
        tags: ["Stock Movements"],
        summary: "Riwayat pergerakan stok",
        parameters: [
          query("productId", "Filter satu produk."),
          query("movementType", "Filter jenis pergerakan (alias: type).", {
            type: "string",
            enum: ["IN", "OUT", "ADJUSTMENT"],
          }),
          query("startDate", "Batas awal created_at (ISO date)."),
          query("endDate", "Batas akhir created_at (ISO date)."),
          query("limit", "Maksimum baris (default 100, maks 500).", {
            type: "integer",
            default: 100,
            maximum: 500,
          }),
        ],
        responses: {
          200: ok("Riwayat pergerakan stok berhasil diambil.", {
            type: "array",
            items: ref("StockMovement"),
          }),
          401: unauthorized,
        },
      },
      post: {
        tags: ["Stock Movements"],
        summary: "Catat stok masuk, keluar, atau penyesuaian",
        requestBody: jsonBody(ref("StockMovementCreateRequest")),
        responses: {
          201: ok("Pencatatan stok berhasil disimpan.", {
            type: "object",
            properties: {
              movement: ref("StockMovement"),
              product: ref("Product"),
            },
          }),
          400: badRequest,
          401: unauthorized,
          404: notFound,
        },
      },
    },
    "/transactions": {
      get: {
        tags: ["Transactions"],
        summary: "Riwayat transaksi penjualan",
        parameters: [
          query("customerType", "Filter jenis pembeli.", {
            type: "string",
            enum: ["umum", "mitra"],
          }),
          query("customerCode", "Filter kode pelanggan."),
          query("paymentMethod", "Filter metode pembayaran.", {
            type: "string",
            enum: ["Tunai", "Transfer", "Debit", "QRIS"],
          }),
          query("startDate", "Batas awal tanggal transaksi."),
          query("endDate", "Batas akhir tanggal transaksi."),
          query("limit", "Jumlah baris (default 100, maks 500).", {
            type: "integer",
            default: 100,
            maximum: 500,
          }),
          query("offset", "Offset paginasi.", { type: "integer", default: 0 }),
        ],
        responses: {
          200: {
            ...ok("Daftar transaksi berhasil diambil.", {
              type: "array",
              items: ref("Transaction"),
            }),
            content: {
              "application/json": {
                schema: {
                  allOf: [
                    ref("ApiSuccess"),
                    {
                      type: "object",
                      properties: {
                        data: { type: "array", items: ref("Transaction") },
                        meta: {
                          type: "object",
                          properties: {
                            totalItems: { type: "integer" },
                            itemsByUnit: { type: "object", additionalProperties: true },
                            limit: { type: "integer" },
                            offset: { type: "integer" },
                          },
                          additionalProperties: true,
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
          401: unauthorized,
        },
      },
      post: {
        tags: ["Transactions"],
        summary: "Catat transaksi penjualan",
        description:
          "Harga satuan ditentukan server: grosir bila quantity >= min_wholesale_qty produk, selain itu eceran.",
        requestBody: jsonBody(ref("TransactionCreateRequest")),
        responses: {
          201: ok("Transaksi penjualan berhasil dicatat.", ref("Transaction")),
          400: badRequest,
          401: unauthorized,
        },
      },
    },
    "/transactions/{id}": {
      get: {
        tags: ["Transactions"],
        summary: "Detail transaksi",
        description: "ID dapat berupa id transaksi atau kode transaksi.",
        parameters: [pathId("ID atau kode transaksi.")],
        responses: {
          200: ok("Detail transaksi berhasil diambil.", ref("Transaction")),
          401: unauthorized,
          404: notFound,
        },
      },
    },
    "/forecasts": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Riwayat run prediksi mingguan",
        parameters: [
          query("limit", "Jumlah run terakhir (default 20).", { type: "integer", default: 20 }),
        ],
        responses: {
          200: ok("Daftar prediksi mingguan berhasil diambil.", {
            type: "array",
            items: { type: "object", additionalProperties: true },
          }),
          401: unauthorized,
        },
      },
    },
    "/forecasts/latest": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Hasil prediksi terakhir",
        parameters: [
          query("schoolLevel", "Filter jenjang untuk rekomendasi stok."),
          query("category", "Filter kategori untuk rekomendasi stok."),
        ],
        responses: {
          200: ok("Hasil prediksi terakhir berhasil diambil.", {
            type: "object",
            nullable: true,
            additionalProperties: true,
          }),
          401: unauthorized,
        },
      },
    },
    "/forecasts/generate": {
      post: {
        tags: ["Forecasts & Insights"],
        summary: "Hitung prediksi baru",
        requestBody: jsonBody(ref("GenerateForecastRequest"), false),
        responses: {
          200: ok("Prediksi berhasil dihitung.", {
            type: "object",
            additionalProperties: true,
          }),
          400: badRequest,
          401: unauthorized,
          422: errorResponse("Belum ada histori transaksi untuk dijadikan dasar prediksi.", {
            code: 422,
            status: "failed",
            message: "Belum ada histori transaksi untuk dijadikan dasar prediksi",
            data: null,
          }),
          503: { $ref: "#/components/responses/ServiceUnavailable" },
        },
      },
    },
    "/predictions": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Alias lama dari GET /forecasts",
        parameters: [query("limit", "Jumlah run terakhir.", { type: "integer", default: 20 })],
        responses: {
          200: ok("Daftar prediksi mingguan berhasil diambil.", {
            type: "array",
            items: { type: "object", additionalProperties: true },
          }),
          401: unauthorized,
        },
      },
    },
    "/predictions/latest": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Alias lama dari GET /forecasts/latest",
        parameters: [
          query("schoolLevel", "Filter jenjang untuk rekomendasi stok."),
          query("category", "Filter kategori untuk rekomendasi stok."),
        ],
        responses: {
          200: ok("Hasil prediksi terakhir berhasil diambil.", {
            type: "object",
            nullable: true,
            additionalProperties: true,
          }),
          401: unauthorized,
        },
      },
    },
    "/predictions/generate": {
      post: {
        tags: ["Forecasts & Insights"],
        summary: "Alias lama dari POST /forecasts/generate",
        requestBody: jsonBody(ref("GenerateForecastRequest"), false),
        responses: {
          200: ok("Prediksi berhasil dihitung.", {
            type: "object",
            additionalProperties: true,
          }),
          400: badRequest,
          401: unauthorized,
          422: errorResponse("Belum ada histori transaksi untuk dijadikan dasar prediksi.", {
            code: 422,
            status: "failed",
            message: "Belum ada histori transaksi untuk dijadikan dasar prediksi",
            data: null,
          }),
          503: { $ref: "#/components/responses/ServiceUnavailable" },
        },
      },
    },
    "/insights": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Insight bisnis dasbor",
        parameters: [
          query("startDate", "Awal periode ringkasan."),
          query("endDate", "Akhir periode ringkasan."),
          query("schoolLevel", "Filter jenjang (alias: jenjang)."),
          query("jenjang", "Alias parameter schoolLevel."),
          query("withSmartInsight", "`true` untuk menyertakan narasi Smart Insight dari AI.", {
            type: "boolean",
          }),
          query("narrativeMode", "Mode narasi Smart Insight.", {
            type: "string",
            enum: ["template", "llm"],
          }),
        ],
        responses: {
          200: ok("Insight bisnis berhasil diambil.", {
            type: "object",
            additionalProperties: true,
          }),
          401: unauthorized,
        },
      },
    },
    "/ds-predictions": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Prediksi risiko stok & prioritas jahit per SKU (Model Data Science)",
        parameters: [
          query("schoolLevel", "Filter jenjang (alias: jenjang)."),
          query("jenjang", "Alias parameter schoolLevel."),
          query("riskLevel", "Filter tingkat risiko SKU.", {
            type: "string",
            enum: ["TINGGI", "SEDANG", "RENDAH"],
          }),
          query("limit", "Batas jumlah baris pada array predictions (1–500).", {
            type: "integer",
          }),
        ],
        responses: {
          200: ok("Hasil prediksi risiko stok model Data Science berhasil diambil.", {
            type: "object",
            nullable: true,
            additionalProperties: true,
          }),
          401: unauthorized,
        },
      },
    },
    "/notifications/telegram/alerts": {
      put: {
        tags: ["Notifications"],
        summary: "Aktifkan atau nonaktifkan peringatan stok otomatis Telegram (super admin)",
        description:
          "Mengubah sakelar peringatan otomatis yang dipakai backend. Saat nonaktif, event penjualan/stok/prediksi tidak mengantrekan pesan baru; endpoint test dan ringkasan manual tetap dapat dipakai.",
        requestBody: jsonBody({
          type: "object",
          required: ["enabled"],
          properties: { enabled: { type: "boolean", example: true } },
        }),
        responses: {
          200: ok("Pengaturan peringatan otomatis Telegram berhasil diperbarui.", {
            type: "object",
            additionalProperties: true,
          }),
          400: badRequest,
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    "/notifications/telegram/status": {
      get: {
        tags: ["Notifications"],
        summary: "Status integrasi notifikasi Telegram (super admin)",
        description:
          "Menampilkan apakah notifikasi Telegram aktif, chat ID yang disamarkan, dan ringkasan antrean outbox. Token bot tidak pernah dikembalikan.",
        responses: {
          200: ok("Status notifikasi Telegram berhasil diambil.", {
            type: "object",
            properties: {
              enabled: { type: "boolean" },
              configured: { type: "boolean" },
              active: { type: "boolean" },
              alertsEnabled: { type: "boolean", description: "Apakah peringatan otomatis stok diaktifkan dari pengaturan web." },
              triggerActive: { type: "boolean", description: "true bila integrasi aktif dan peringatan otomatis diaktifkan." },
              chatId: { type: "string", nullable: true, example: "***6789" },
              appUrl: { type: "string" },
              workerStarted: { type: "boolean" },
              settingsUpdatedAt: { type: "string", format: "date-time", nullable: true },
              outbox: {
                type: "object",
                properties: {
                  pending: { type: "integer" },
                  sending: { type: "integer" },
                  sent: { type: "integer" },
                  failed: { type: "integer" },
                },
              },
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    "/notifications/telegram/test": {
      post: {
        tags: ["Notifications"],
        summary: "Kirim pesan uji Telegram (super admin)",
        description:
          "Mengirim pesan tes langsung ke chat tujuan. Konfigurasikan TELEGRAM_ENABLED=true, TELEGRAM_BOT_TOKEN, dan TELEGRAM_CHAT_ID di backend. Tetap berfungsi walau peringatan otomatis dinonaktifkan.",
        responses: {
          200: ok("Pesan uji Telegram berhasil dikirim.", {
            type: "object",
            properties: {
              sent: { type: "boolean" },
              chatId: { type: "string", example: "***6789" },
              messageId: { type: "integer", nullable: true },
              sentAt: { type: "string", format: "date-time" },
            },
          }),
          401: unauthorized,
          403: forbidden,
          502: errorResponse("Telegram menolak atau tidak dapat dihubungi.", {
            code: 502,
            status: "failed",
            message: "Gagal mengirim pesan uji Telegram",
            data: { reason: "Tidak dapat terhubung ke Telegram" },
          }),
          503: errorResponse("Notifikasi Telegram belum aktif.", {
            code: 503,
            status: "failed",
            message:
              "Notifikasi Telegram belum aktif. Atur TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID lalu set TELEGRAM_ENABLED=true.",
            data: null,
          }),
        },
      },
    },
    "/notifications/telegram/low-stock": {
      post: {
        tags: ["Notifications"],
        summary: "Kirim ringkasan stok menipis & kritis ke Telegram (super admin)",
        description:
          "Mengirim ringkasan kondisi stok terkini (ukuran menipis/kritis beserta saran pesan) ke chat Telegram yang dikonfigurasi. Tetap berfungsi walau peringatan otomatis dinonaktifkan.",
        responses: {
          200: ok("Ringkasan stok menipis & kritis berhasil dikirim ke Telegram.", {
            type: "object",
            properties: {
              sent: { type: "boolean" },
              chatId: { type: "string", example: "***6789" },
              total: { type: "integer" },
              critical: { type: "integer" },
              warning: { type: "integer" },
              messageId: { type: "integer", nullable: true },
              sentAt: { type: "string", format: "date-time" },
            },
          }),
          401: unauthorized,
          403: forbidden,
          502: errorResponse("Telegram menolak atau tidak dapat dihubungi.", {
            code: 502,
            status: "failed",
            message: "Gagal mengirim ringkasan stok ke Telegram",
            data: { reason: "Tidak dapat terhubung ke Telegram" },
          }),
          503: errorResponse("Notifikasi Telegram belum aktif.", {
            code: 503,
            status: "failed",
            message:
              "Notifikasi Telegram belum aktif. Atur TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID lalu set TELEGRAM_ENABLED=true.",
            data: null,
          }),
        },
      },
    },
    "/chatbot/health": {
      get: {
        tags: ["Forecasts & Insights"],
        summary: "Status layanan asisten AI",
        responses: {
          200: ok("Status layanan asisten AI berhasil diperiksa.", {
            type: "object",
            properties: {
              online: { type: "boolean" },
              reason: { type: "string" },
              service: { type: "string" },
              modules: { type: "array", items: { type: "string" } },
            },
          }),
          401: unauthorized,
        },
      },
    },
    "/chatbot": {
      post: {
        tags: ["Forecasts & Insights"],
        summary: "Tanya asisten AI",
        requestBody: jsonBody(ref("ChatbotRequest")),
        responses: {
          200: ok("Jawaban asisten AI berhasil diambil.", {
            type: "object",
            properties: {
              answer: { type: "string" },
              sessionId: { type: "string" },
              session_id: { type: "string" },
              sources: { type: "array", items: {} },
              highlights: { type: "array", items: {} },
              suggestions: { type: "array", items: {} },
            },
          }),
          400: badRequest,
          401: unauthorized,
          503: { $ref: "#/components/responses/ServiceUnavailable" },
        },
      },
    },
    "/chatbot/public": {
      post: {
        tags: ["Forecasts & Insights"],
        summary: "Tanya chatbot publik toko (RAG tanpa login)",
        security: [],
        requestBody: jsonBody(ref("PublicChatbotRequest")),
        responses: {
          200: ok("Jawaban asisten toko berhasil diambil", {
            type: "object",
            properties: {
              answer: { type: "string" },
              sources: { type: "array", items: {} },
              suggestions: { type: "array", items: { type: "string" } },
              mode: { type: "string" },
              suggestWhatsapp: { type: "boolean" },
            },
          }),
          400: badRequest,
          429: errorResponse("Terlalu banyak pertanyaan dalam beberapa menit terakhir.", {
            code: 429,
            status: "failed",
            message:
              "Terlalu banyak pertanyaan dalam beberapa menit terakhir. Coba lagi sebentar lagi atau hubungi WhatsApp 0812-2074-3339.",
            data: null,
          }),
          503: { $ref: "#/components/responses/ServiceUnavailable" },
        },
      },
    },
  },
};

export default openapi;
