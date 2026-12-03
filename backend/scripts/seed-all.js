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

const USERS_DATA = [
  {
    email: process.env.ADMIN_EMAIL || "owner@asisamalmulia.com",
    fullname: "Owner",
    role: "owner",
  },
  {
    email: "karyawan1@asisamalmulia.com",
    fullname: "Siti Aminah",
    role: "staff",
  },
  {
    email: "karyawan2@asisamalmulia.com",
    fullname: "Budi Santoso",
    role: "staff",
  },
];

const PRODUCTS_DATA = [
  // Seragam Sekolah SD (10)
  { sku: "SD-KPL-S", name: "Kemeja Putih Lengan Pendek SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "S", price: 65000, stock: 30, min_stock: 8 },
  { sku: "SD-KPJ-M", name: "Kemeja Putih Lengan Panjang SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "M", price: 75000, stock: 24, min_stock: 6 },
  { sku: "SD-CLM-S", name: "Celana Pendek Merah SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "S", price: 60000, stock: 28, min_stock: 6 },
  { sku: "SD-CLP-M", name: "Celana Panjang Merah SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "M", price: 80000, stock: 20, min_stock: 5 },
  { sku: "SD-RKM-S", name: "Rok Pendek Merah Lipit SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "S", price: 65000, stock: 22, min_stock: 5 },
  { sku: "SD-RKP-M", name: "Rok Panjang Merah Rempel SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "M", price: 85000, stock: 19, min_stock: 5 },
  { sku: "SD-STL-M", name: "Stel Seragam Putih Merah SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "M", price: 135000, stock: 25, min_stock: 5 },
  { sku: "SD-MSW-M", name: "Baju Muslim Putih SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "M", price: 85000, stock: 14, min_stock: 5 },
  { sku: "SD-KPP-L", name: "Kemeja Putih Saku Bordir SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "L", price: 72000, stock: 17, min_stock: 5 },
  { sku: "SD-CLW-L", name: "Celana Panjang Putih SD", jenis: "Seragam Sekolah", jenjang: "SD", ukuran: "L", price: 82000, stock: 4, min_stock: 6 },

  // Seragam Sekolah SMP (10)
  { sku: "SMP-KPL-M", name: "Kemeja Putih Lengan Pendek SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "M", price: 78000, stock: 26, min_stock: 6 },
  { sku: "SMP-KPJ-L", name: "Kemeja Putih Lengan Panjang SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "L", price: 88000, stock: 21, min_stock: 5 },
  { sku: "SMP-CLN-L", name: "Celana Panjang Biru Dongker SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "L", price: 98000, stock: 18, min_stock: 5 },
  { sku: "SMP-CLP-M", name: "Celana Pendek Biru Dongker SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "M", price: 75000, stock: 15, min_stock: 5 },
  { sku: "SMP-ROK-M", name: "Rok Panjang Biru Rempel SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "M", price: 95000, stock: 20, min_stock: 5 },
  { sku: "SMP-RKS-M", name: "Rok Span Biru Dongker SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "M", price: 92000, stock: 16, min_stock: 5 },
  { sku: "SMP-STL-L", name: "Stel Seragam Putih Biru SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "L", price: 168000, stock: 22, min_stock: 5 },
  { sku: "SMP-MSW-L", name: "Baju Koko Putih SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "L", price: 95000, stock: 13, min_stock: 5 },
  { sku: "SMP-TUN-M", name: "Tunik Putih Muslimah SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "M", price: 105000, stock: 11, min_stock: 5 },
  { sku: "SMP-CLW-XL", name: "Celana Panjang Putih SMP", jenis: "Seragam Sekolah", jenjang: "SMP", ukuran: "XL", price: 98000, stock: 3, min_stock: 5 },

  // Seragam Sekolah SMA/SMK (8)
  { sku: "SMA-KPL-L", name: "Kemeja Putih Lengan Pendek SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "L", price: 85000, stock: 24, min_stock: 6 },
  { sku: "SMA-KPJ-XL", name: "Kemeja Putih Lengan Panjang SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "XL", price: 95000, stock: 19, min_stock: 5 },
  { sku: "SMA-CLA-L", name: "Celana Panjang Abu-Abu SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "L", price: 110000, stock: 20, min_stock: 5 },
  { sku: "SMA-RKA-M", name: "Rok Panjang Abu-Abu Rempel SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "M", price: 108000, stock: 17, min_stock: 5 },
  { sku: "SMA-RKS-L", name: "Rok Span Abu-Abu SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "L", price: 105000, stock: 15, min_stock: 5 },
  { sku: "SMA-STL-XL", name: "Stel Seragam Putih Abu SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "XL", price: 185000, stock: 18, min_stock: 5 },
  { sku: "SMK-WRP-L", name: "Baju Wearpack Praktik SMK", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "L", price: 175000, stock: 10, min_stock: 4 },
  { sku: "SMA-ALM-L", name: "Jas Almamater OSIS SMA", jenis: "Seragam Sekolah", jenjang: "SMA/SMK", ukuran: "L", price: 160000, stock: 9, min_stock: 4 },

  // Pakaian Pramuka (7)
  { sku: "PRM-SGA-S", name: "Baju Pramuka Siaga SD", jenis: "Pakaian Pramuka", jenjang: "SD", ukuran: "S", price: 75000, stock: 23, min_stock: 5 },
  { sku: "PRM-PGL-M", name: "Baju Pramuka Penggalang SMP", jenis: "Pakaian Pramuka", jenjang: "SMP", ukuran: "M", price: 88000, stock: 22, min_stock: 5 },
  { sku: "PRM-PNG-L", name: "Baju Pramuka Penegak SMA", jenis: "Pakaian Pramuka", jenjang: "SMA/SMK", ukuran: "L", price: 95000, stock: 16, min_stock: 5 },
  { sku: "PRM-CLP-M", name: "Celana Kempol Pramuka SMP", jenis: "Pakaian Pramuka", jenjang: "SMP", ukuran: "M", price: 102000, stock: 14, min_stock: 5 },
  { sku: "PRM-CLG-L", name: "Celana Panjang Pramuka SMA", jenis: "Pakaian Pramuka", jenjang: "SMA/SMK", ukuran: "L", price: 112000, stock: 15, min_stock: 5 },
  { sku: "PRM-RKC-M", name: "Rok Panjang Cokelat Pramuka SMP", jenis: "Pakaian Pramuka", jenjang: "SMP", ukuran: "M", price: 98000, stock: 18, min_stock: 5 },
  { sku: "PRM-STL-M", name: "Stel Lengkap Pramuka Penggalang", jenis: "Pakaian Pramuka", jenjang: "SMP", ukuran: "M", price: 180000, stock: 12, min_stock: 5 },

  // Olahraga & Batik Sekolah (6)
  { sku: "OLR-SD-M", name: "Stel Seragam Olahraga SD", jenis: "Olahraga", jenjang: "SD", ukuran: "M", price: 110000, stock: 16, min_stock: 5 },
  { sku: "OLR-SMP-L", name: "Stel Seragam Olahraga SMP", jenis: "Olahraga", jenjang: "SMP", ukuran: "L", price: 125000, stock: 14, min_stock: 5 },
  { sku: "OLR-SMA-XL", name: "Stel Seragam Olahraga SMA", jenis: "Olahraga", jenjang: "SMA/SMK", ukuran: "XL", price: 135000, stock: 12, min_stock: 5 },
  { sku: "BTK-SD-M", name: "Baju Batik Nasional SD", jenis: "Batik Sekolah", jenjang: "SD", ukuran: "M", price: 85000, stock: 20, min_stock: 5 },
  { sku: "BTK-SMP-L", name: "Baju Batik Tut Wuri SMP", jenis: "Batik Sekolah", jenjang: "SMP", ukuran: "L", price: 105000, stock: 15, min_stock: 5 },
  { sku: "BTK-SMA-XL", name: "Baju Batik Lengan Panjang SMA", jenis: "Batik Sekolah", jenjang: "SMA/SMK", ukuran: "XL", price: 118000, stock: 13, min_stock: 5 },

  // Atribut Sekolah (9)
  { sku: "ATR-DASI-SD", name: "Dasi Merah Bordir SD", jenis: "Atribut Sekolah", jenjang: "SD", ukuran: "All Size", price: 15000, stock: 40, min_stock: 10 },
  { sku: "ATR-DASI-SMP", name: "Dasi Biru Bordir SMP", jenis: "Atribut Sekolah", jenjang: "SMP", ukuran: "All Size", price: 17000, stock: 36, min_stock: 10 },
  { sku: "ATR-DASI-SMA", name: "Dasi Abu-Abu Bordir SMA", jenis: "Atribut Sekolah", jenjang: "SMA/SMK", ukuran: "All Size", price: 18000, stock: 32, min_stock: 10 },
  { sku: "ATR-TOPI-SD", name: "Topi Merah Putih SD", jenis: "Atribut Sekolah", jenjang: "SD", ukuran: "All Size", price: 20000, stock: 35, min_stock: 10 },
  { sku: "ATR-TOPI-SMP", name: "Topi Biru Dongker SMP", jenis: "Atribut Sekolah", jenjang: "SMP", ukuran: "All Size", price: 22000, stock: 29, min_stock: 8 },
  { sku: "ATR-SABUK-ALL", name: "Ikat Pinggang Logo Sekolah", jenis: "Atribut Sekolah", jenjang: "Umum", ukuran: "All Size", price: 25000, stock: 4, min_stock: 10 },
  { sku: "ATR-KKP-ALL", name: "Kaos Kaki Putih Sekolah", jenis: "Atribut Sekolah", jenjang: "Umum", ukuran: "All Size", price: 12000, stock: 50, min_stock: 12 },
  { sku: "ATR-KKH-ALL", name: "Kaos Kaki Hitam Pramuka", jenis: "Atribut Sekolah", jenjang: "Umum", ukuran: "All Size", price: 13000, stock: 42, min_stock: 10 },
  { sku: "ATR-KACU-ALL", name: "Hasduk Kacu Pramuka dan Ring", jenis: "Atribut Sekolah", jenjang: "Umum", ukuran: "All Size", price: 18000, stock: 5, min_stock: 10 },
];

async function seedUsers(client) {
  const defaultPassword = await bcrypt.hash(
    process.env.ADMIN_PASSWORD || "password",
    10
  );

  for (const user of USERS_DATA) {
    await client.query(
      `INSERT INTO users (id, email, password, fullname, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [`user-${nanoid(16)}`, user.email, defaultPassword, user.fullname, user.role]
    );
  }

  const res = await client.query('SELECT id, role FROM users ORDER BY "createdAt" ASC');
  return res.rows;
}

async function seedProducts(client) {
  for (const item of PRODUCTS_DATA) {
    await client.query(
      `INSERT INTO products (id, sku, name, jenis, jenjang, ukuran, price, stock, min_stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT DO NOTHING`,
      [
        `prod-${nanoid(16)}`,
        item.sku,
        item.name,
        item.jenis,
        item.jenjang,
        item.ukuran,
        item.price,
        item.stock,
        item.min_stock,
      ]
    );
  }

  const res = await client.query("SELECT id, name, price, stock FROM products ORDER BY created_at ASC");
  return res.rows;
}

async function seedStockMovements(client, products, users) {
  const existing = await client.query("SELECT COUNT(*)::int AS count FROM stock_movements");
  if (existing.rows[0].count > 0) return;

  for (let i = 0; i < products.length; i++) {
    const product = products[i];
    const user = users[i % users.length];
    await client.query(
      `INSERT INTO stock_movements (id, product_id, user_id, type, quantity, notes, created_at)
       VALUES ($1, $2, $3, 'in', $4, $5, NOW() - ($6 || ' days')::interval)`,
      [
        `stk-${nanoid(16)}`,
        product.id,
        user.id,
        10 + (i % 15),
        `Stok awal ${product.name}`,
        String(30 - i),
      ]
    );
  }
}

async function seedTransactions(client, products, users) {
  const existing = await client.query("SELECT COUNT(*)::int AS count FROM transactions");
  if (existing.rows[0].count > 0) return;

  const channels = ["offline", "whatsapp", "shopee"];

  for (let i = 0; i < 15; i++) {
    const trxId = `trx-${nanoid(16)}`;
    const user = users[i % users.length];
    const channel = channels[i % channels.length];
    const product = products[i % products.length];
    const quantity = 1 + (i % 5);
    const subtotal = product.price * quantity;
    const daysAgo = 20 - i;

    await client.query(
      `INSERT INTO transactions (id, user_id, channel, total_amount, transaction_date, notes)
       VALUES ($1, $2, $3, $4, NOW() - ($5 || ' days')::interval, $6)`,
      [trxId, user.id, channel, subtotal, String(daysAgo), `Penjualan ${product.name}`]
    );

    await client.query(
      `INSERT INTO transaction_items (id, transaction_id, product_id, quantity, unit_price, subtotal)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [`trxi-${nanoid(16)}`, trxId, product.id, quantity, product.price, subtotal]
    );
  }
}

async function seedPredictions(client, products) {
  const existing = await client.query("SELECT COUNT(*)::int AS count FROM sales_predictions");
  if (existing.rows[0].count > 0) return;

  for (let i = 0; i < Math.min(8, products.length); i++) {
    const product = products[i];
    const predictedSales = 20 + i * 5;
    const recommendedRestock = Math.max(5, predictedSales - product.stock);

    await client.query(
      `INSERT INTO sales_predictions (id, product_id, target_period, predicted_sales, recommended_restock, model_name)
       VALUES ($1, $2, 'Tahun Ajaran Baru 2026', $3, $4, 'RandomForestRegressor')`,
      [`pred-${nanoid(16)}`, product.id, predictedSales, recommendedRestock]
    );
  }
}

async function runAllSeeders() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const users = await seedUsers(client);
    const products = await seedProducts(client);
    await seedStockMovements(client, products, users);
    await seedTransactions(client, products, users);
    await seedPredictions(client, products);

    await client.query("COMMIT");

    const counts = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM products) AS products,
        (SELECT COUNT(*)::int FROM stock_movements) AS stock_movements,
        (SELECT COUNT(*)::int FROM transactions) AS transactions,
        (SELECT COUNT(*)::int FROM transaction_items) AS transaction_items,
        (SELECT COUNT(*)::int FROM sales_predictions) AS sales_predictions
    `);

    console.log("Seeder selesai:", counts.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Error running seeders:", error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

runAllSeeders();
