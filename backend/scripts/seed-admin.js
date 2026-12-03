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

async function seedAdmin() {
  const id = `user-${nanoid(16)}`;
  const email = process.env.ADMIN_EMAIL || "owner@asisamalmulia.com";
  const password = await bcrypt.hash(process.env.ADMIN_PASSWORD || "password", 10);
  const fullname = "Pemilik Toko Asis Amal Mulia";
  const role = "owner";

  const query = {
    text: `INSERT INTO users(id, email, password, fullname, role)
           VALUES($1, $2, $3, $4, $5)
           ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role`,
    values: [id, email, password, fullname, role],
  };

  try {
    await pool.query(query);
    console.log("Owner user seeded successfully!");
    console.log(`Email: ${email}`);
    console.log(`Role: ${role}`);
    console.log(`Password: ${process.env.ADMIN_PASSWORD ? "********" : "password"}`);
  } catch (error) {
    console.error("Error seeding owner user:", error);
  } finally {
    await pool.end();
  }
}

seedAdmin();
