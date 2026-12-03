import pkg from "pg";
const { Pool } = pkg;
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

const sampleProducts = [
  {
    sku: "SD-PM-S",
    name: "Stel Seragam Putih Merah SD",
    jenis: "Seragam Sekolah",
    jenjang: "SD",
    ukuran: "S",
    price: 115000,
    stock: 25,
    min_stock: 5,
  },
  {
    sku: "SD-PM-M",
    name: "Stel Seragam Putih Merah SD",
    jenis: "Seragam Sekolah",
    jenjang: "SD",
    ukuran: "M",
    price: 120000,
    stock: 30,
    min_stock: 5,
  },
  {
    sku: "SMP-PB-L",
    name: "Stel Seragam Putih Biru SMP",
    jenis: "Seragam Sekolah",
    jenjang: "SMP",
    ukuran: "L",
    price: 145000,
    stock: 20,
    min_stock: 5,
  },
  {
    sku: "SMA-PA-XL",
    name: "Stel Seragam Putih Abu SMA",
    jenis: "Seragam Sekolah",
    jenjang: "SMA/SMK",
    ukuran: "XL",
    price: 165000,
    stock: 15,
    min_stock: 5,
  },
  {
    sku: "PRM-SMP-M",
    name: "Stel Seragam Pramuka Lengkap",
    jenis: "Pakaian Pramuka",
    jenjang: "SMP",
    ukuran: "M",
    price: 150000,
    stock: 18,
    min_stock: 5,
  },
  {
    sku: "ATR-DASI-SD",
    name: "Dasi Merah SD Bordir",
    jenis: "Atribut Sekolah",
    jenjang: "SD",
    ukuran: "All Size",
    price: 15000,
    stock: 40,
    min_stock: 10,
  },
];

async function seedProducts() {
  try {
    for (const item of sampleProducts) {
      await pool.query(
        `INSERT INTO products (id, sku, name, jenis, jenjang, ukuran, price, stock, min_stock)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (name, jenis, jenjang, ukuran) DO NOTHING`,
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
    console.log("Sample products seeded successfully!");
  } catch (error) {
    console.error("Error seeding products:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seedProducts();
