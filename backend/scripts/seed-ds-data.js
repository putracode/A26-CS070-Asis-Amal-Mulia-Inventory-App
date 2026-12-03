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

const toBool = (v) => String(v).toLowerCase() === "true";
const toIntOrNull = (v) => {
  if (v === "" || v === undefined || v === null || v === "-" || v.toLowerCase() === "nan") {
    return null;
  }
  const n = Math.round(Number(v));
  return Number.isNaN(n) ? null : n;
};

async function seedUsers(client) {
  const defaultPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD || "password", 10);
  const users = [
    {
      email: process.env.ADMIN_EMAIL || "owner@asisamalmulia.com",
      fullname: "Pemilik Toko Asis Amal Mulia",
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
  for (const r of rows) {
    await client.query(
      `INSERT INTO products (
         id, sku_code, category, variant_name, full_name,
         school_level, size, unit, current_stock, min_stock_threshold,
         wholesale_price
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (sku_code) DO NOTHING`,
      [
        `prod-${nanoid(16)}`,
        r.sku_code,
        r.category,
        r.variant_name,
        r.full_name,
        r.school_level,
        r.size,
        r.unit || "pcs",
        Math.max(0, toIntOrNull(r.current_stock) ?? 0),
        Math.max(0, toIntOrNull(r.min_stock_threshold) ?? 10),
        toIntOrNull(r.wholesale_price),
      ]
    );
  }
}

async function seedTransactions(client) {
  const rows = parseCsv(path.join(HANDOFF_DIR, "transactions.csv"));
  const trxMap = new Map();

  for (const r of rows) {
    const id = `trx-${nanoid(16)}`;
    const res = await client.query(
      `INSERT INTO transactions (
         id, transaction_code, transaction_date, transaction_category,
         payment_method, channel, total_amount, is_no_item_detail,
         notes, user_id
       )
       VALUES ($1,$2,$3::date,$4,$5,'offline',$6,$7,$8,NULL)
       ON CONFLICT (transaction_code) DO NOTHING
       RETURNING id, transaction_code`,
      [
        id,
        r.transaction_code,
        r.transaction_date.slice(0, 10),
        r.transaction_category || "Penjualan Seragam Eceran / Paket",
        r.payment_method || "Tunai",
        toIntOrNull(r.total_amount) ?? 0,
        toBool(r.is_no_item_detail),
        r.notes && r.notes !== "-" ? r.notes : null,
      ]
    );
    if (res.rows[0]) {
      trxMap.set(res.rows[0].transaction_code, res.rows[0].id);
    }
  }

  if (trxMap.size < rows.length) {
    const allTrx = await client.query("SELECT id, transaction_code FROM transactions");
    for (const row of allTrx.rows) {
      trxMap.set(row.transaction_code, row.id);
    }
  }

  return trxMap;
}

async function seedTransactionItems(client, trxMap) {
  const rows = parseCsv(path.join(HANDOFF_DIR, "transaction_items.csv"));

  for (const r of rows) {
    const transactionId = trxMap.get(r.transaction_code);
    if (!transactionId) continue;

    await client.query(
      `INSERT INTO transaction_items (
         id, item_code, transaction_id, product_id,
         item_name, category, school_level, size, quantity
       )
       VALUES ($1,$2,$3,NULL,$4,$5,$6,$7,$8)
       ON CONFLICT (item_code) DO NOTHING`,
      [
        `trxi-${nanoid(16)}`,
        r.item_id,
        transactionId,
        r.item_name || "Item Histori",
        r.category || null,
        r.school_level || null,
        r.size || null,
        Math.max(1, toIntOrNull(r.quantity) ?? 1),
      ]
    );
  }
}

async function main() {
  const client = await pool.connect();
  try {
    console.log("Seeding simplified DS handoff dataset from:", HANDOFF_DIR);
    await client.query("BEGIN");

    await seedUsers(client);
    await seedProducts(client);
    const trxMap = await seedTransactions(client);
    await seedTransactionItems(client, trxMap);

    await client.query("COMMIT");

    const counts = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM products) AS products,
        (SELECT COUNT(*)::int FROM stock_movements) AS stock_movements,
        (SELECT COUNT(*)::int FROM transactions) AS transactions,
        (SELECT COUNT(*)::int FROM transaction_items) AS transaction_items,
        (SELECT COUNT(*)::int FROM weekly_forecasts) AS weekly_forecasts
    `);

    console.log("DS handoff seed complete:", counts.rows[0]);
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
