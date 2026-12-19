import fs from "fs";
import path from "path";
import pkg from "pg";
const { Pool } = pkg;
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { nanoid } from "nanoid";

dotenv.config();

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool({
      user: process.env.PGUSER,
      host: process.env.PGHOST,
      database: process.env.PGDATABASE,
      password: process.env.PGPASSWORD,
      port: process.env.PGPORT,
    });

const HANDOFF_DIR = path.resolve(process.cwd(), "../data-science/handoff");

function parseCsv(filePath) {
  const raw = fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [header, ...dataRows] = rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  return dataRows.map((r) => {
    const obj = {};
    header.forEach((key, idx) => {
      obj[key.trim()] = (r[idx] ?? "").trim();
    });
    return obj;
  });
}

const toInt = (v, field) => {
  const n = Number(v);
  if (v === "" || v === undefined || v === null || !Number.isFinite(n)) {
    throw new Error(`Nilai ${field} tidak valid: "${v}"`);
  }
  return Math.round(n);
};

const CHUNK = 500;

/** INSERT multi-baris per CHUNK; `columns` urut sesuai nilai pada tiap baris. */
async function bulkInsert(client, table, columns, rows, conflict = "") {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const values = [];
    const tuples = chunk.map((row) => {
      const base = values.length;
      values.push(...row);
      return `(${row.map((_, k) => `$${base + k + 1}`).join(",")})`;
    });
    const res = await client.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${tuples.join(",")} ${conflict}`,
      values
    );
    inserted += res.rowCount;
  }
  return inserted;
}

async function seedUsers(client) {
  const defaultPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD || "password", 10);
  const users = [
    {
      email: process.env.ADMIN_EMAIL || "owner@asisamalmulia.com",
      fullname: "Owner",
      role: "owner",
    },
    { email: "karyawan1@asisamalmulia.com", fullname: "Siti Aminah", role: "staff" },
    { email: "karyawan2@asisamalmulia.com", fullname: "Budi Santoso", role: "staff" },
  ];

  for (const u of users) {
    await client.query(
      `INSERT INTO users (id, email, password, fullname, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role`,
      [`user-${nanoid(16)}`, u.email, defaultPassword, u.fullname, u.role]
    );
  }
}

async function seedProducts(client) {
  const rows = parseCsv(path.join(HANDOFF_DIR, "products.csv"));
  const inserted = await bulkInsert(
    client,
    "products",
    ["id", "sku_code", "category", "variant_name", "full_name", "school_level", "size", "unit",
     "current_stock", "retail_price", "wholesale_price", "min_wholesale_qty"],
    rows.map((r) => [
      `prod-${nanoid(16)}`,
      r.sku_code,
      r.category,
      r.variant_name,
      r.full_name,
      r.school_level,
      r.size,
      r.unit || "pcs",
      Math.max(0, toInt(r.current_stock, "current_stock")),
      toInt(r.retail_price, "retail_price"),
      toInt(r.wholesale_price, "wholesale_price"),
      toInt(r.min_wholesale_qty, "min_wholesale_qty"),
    ]),
    "ON CONFLICT (sku_code) DO NOTHING"
  );

  const res = await client.query("SELECT id, sku_code FROM products");
  return { inserted, productIdBySku: new Map(res.rows.map((r) => [r.sku_code, r.id])) };
}

async function seedTransactions(client) {
  const rows = parseCsv(path.join(HANDOFF_DIR, "transactions.csv"));
  const inserted = await bulkInsert(
    client,
    "transactions",
    ["id", "transaction_code", "transaction_date", "customer_code", "payment_method",
     "total_qty", "total_amount", "notes", "user_id"],
    rows.map((r) => [
      `trx-${nanoid(16)}`,
      r.transaction_code,
      r.transaction_date.slice(0, 10),
      r.customer_code || "UMUM",
      r.payment_method || "Tunai",
      toInt(r.total_qty, "total_qty"),
      toInt(r.total_amount, "total_amount"),
      r.notes || null,
      null,
    ]),
    "ON CONFLICT (transaction_code) DO NOTHING"
  );

  const res = await client.query("SELECT id, transaction_code FROM transactions");
  return { inserted, trxIdByCode: new Map(res.rows.map((r) => [r.transaction_code, r.id])) };
}

async function seedTransactionItems(client, trxIdByCode, productIdBySku) {
  const rows = parseCsv(path.join(HANDOFF_DIR, "transaction_items.csv"));
  const missing = rows.filter((r) => !trxIdByCode.has(r.transaction_code) || !productIdBySku.has(r.sku_code));
  if (missing.length) {
    throw new Error(`${missing.length} baris item tidak punya transaksi/produk yang cocok (contoh: ${missing[0].item_id})`);
  }
  return bulkInsert(
    client,
    "transaction_items",
    ["id", "item_code", "transaction_id", "product_id", "sku_code", "item_name", "category",
     "school_level", "size", "quantity", "price_type", "unit_price", "subtotal"],
    rows.map((r) => [
      `trxi-${nanoid(16)}`,
      r.item_id,
      trxIdByCode.get(r.transaction_code),
      productIdBySku.get(r.sku_code),
      r.sku_code,
      r.item_name,
      r.category,
      r.school_level,
      r.size,
      toInt(r.quantity, "quantity"),
      r.price_type,
      toInt(r.unit_price, "unit_price"),
      toInt(r.subtotal, "subtotal"),
    ]),
    "ON CONFLICT (item_code) DO NOTHING"
  );
}

async function main() {
  const client = await pool.connect();
  try {
    console.log("Seeding DS handoff dataset from:", HANDOFF_DIR);
    await client.query("BEGIN");

    await seedUsers(client);
    const { inserted: products, productIdBySku } = await seedProducts(client);
    const { inserted: transactions, trxIdByCode } = await seedTransactions(client);
    const items = await seedTransactionItems(client, trxIdByCode, productIdBySku);

    await client.query("COMMIT");
    console.log("Baris baru:", { products, transactions, transaction_items: items });

    const counts = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM products) AS products,
        (SELECT COUNT(*)::int FROM transactions) AS transactions,
        (SELECT COUNT(*)::int FROM transaction_items) AS transaction_items,
        (SELECT COUNT(*)::int FROM forecasts) AS forecasts
    `);

    console.log("DS handoff seed complete:", counts.rows[0]);
    console.log("Stok minimum produk masih default (1). Jalankan 'Hitung prediksi' di halaman Prediksi untuk mengisinya.");

    const { initProductSearch } = await import("../src/services/products/search/product-search.js");
    const searchReady = await initProductSearch();
    console.log(
      searchReady
        ? "Indeks Elasticsearch produk diperbarui."
        : "Elasticsearch tidak dikonfigurasi/tidak aktif; pencarian memakai PostgreSQL."
    );
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error seeding DS handoff data:", error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
