import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Perbaikan kompatibilitas database lama.
 *
 * Migrasi awal (c90a886) mengubah file create-table yang sudah pernah dijalankan,
 * sehingga database yang dibuat sebelum commit tersebut tidak mendapat kolom/tabel
 * baru (products.retail_price, forecasts, transaksi customer_code/total_qty, dll).
 * Migrasi ini menaikkan skema lama ke skema saat ini tanpa menghapus data lama.
 *
 * Pada database yang dibuat dari nol, migrasi ini tidak mengubah apa pun.
 */

const migrationsDir = path.dirname(fileURLToPath(import.meta.url));
const HANDOFF_PRODUCTS = path.resolve(migrationsDir, "../../data-science/handoff/products.csv");

function sqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** Harga katalog handoff terbaru untuk mengisi kolom yang belum ada di skema lama. */
function readHandoffProductPrices() {
  try {
    const raw = fs.readFileSync(HANDOFF_PRODUCTS, "utf8").replace(/^\uFEFF/, "").trim();
    const [header, ...lines] = raw.split(/\r?\n/);
    const columns = header.split(",");
    const idx = {
      sku: columns.indexOf("sku_code"),
      retail: columns.indexOf("retail_price"),
      wholesale: columns.indexOf("wholesale_price"),
      minQty: columns.indexOf("min_wholesale_qty"),
    };
    if (Object.values(idx).some((i) => i < 0)) return [];

    return lines
      .map((line) => line.split(","))
      .filter((cells) => cells.length >= 11)
      .map((cells) => ({
        sku: cells[idx.sku].trim(),
        retail: Math.round(Number(cells[idx.retail])),
        wholesale: Math.round(Number(cells[idx.wholesale])),
        minQty: Math.round(Number(cells[idx.minQty])),
      }))
      .filter(
        (row) =>
          row.sku &&
          Number.isFinite(row.retail) &&
          row.retail > 0 &&
          Number.isFinite(row.wholesale) &&
          row.wholesale > 0 &&
          row.wholesale <= row.retail &&
          Number.isFinite(row.minQty) &&
          row.minQty >= 1,
      );
  } catch {
    return [];
  }
}

export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS retail_price integer;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS min_wholesale_qty integer NOT NULL DEFAULT 11;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock integer NOT NULL DEFAULT 1;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS order_up_to integer NOT NULL DEFAULT 2;
  `);

  const prices = readHandoffProductPrices();
  if (prices.length) {
    const values = prices
      .map((p) => `(${sqlLiteral(p.sku)}, ${p.retail}, ${p.wholesale}, ${p.minQty})`)
      .join(",\n      ");
    pgm.sql(`
      UPDATE products p
      SET retail_price = v.retail_price,
          wholesale_price = v.wholesale_price,
          min_wholesale_qty = v.min_wholesale_qty
      FROM (
        VALUES
        ${values}
      ) AS v(sku_code, retail_price, wholesale_price, min_wholesale_qty)
      WHERE p.sku_code = v.sku_code
        AND p.retail_price IS NULL;
    `);
  }

  pgm.sql(`
    UPDATE products
    SET wholesale_price = COALESCE(
          wholesale_price,
          GREATEST(ROUND(COALESCE(retail_price, 1) * 0.75)::integer, 1)
        ),
        retail_price = COALESCE(retail_price, GREATEST(COALESCE(wholesale_price, 1), 1))
    WHERE retail_price IS NULL OR retail_price <= 0
       OR wholesale_price IS NULL OR wholesale_price <= 0;

    UPDATE products
    SET wholesale_price = retail_price
    WHERE wholesale_price > retail_price;

    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'products'
          AND column_name = 'min_stock_threshold'
      ) THEN
        UPDATE products
        SET min_stock = GREATEST(COALESCE(min_stock_threshold, 0), 0),
            order_up_to = GREATEST(COALESCE(min_stock_threshold, 0) * 2, 2);
      END IF;
    END $$;

    ALTER TABLE products ALTER COLUMN retail_price SET NOT NULL;
    ALTER TABLE products ALTER COLUMN wholesale_price SET NOT NULL;
    ALTER TABLE products DROP COLUMN IF EXISTS min_stock_threshold;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%retail_price > 0%'
      ) THEN
        ALTER TABLE products ADD CONSTRAINT products_retail_price_check CHECK (retail_price > 0);
      END IF;
      IF EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND c.conname = 'products_wholesale_price_check'
          AND pg_get_constraintdef(c.oid) NOT LIKE '%wholesale_price > 0%'
      ) THEN
        ALTER TABLE products DROP CONSTRAINT products_wholesale_price_check;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%wholesale_price > 0%'
      ) THEN
        ALTER TABLE products ADD CONSTRAINT products_wholesale_price_check CHECK (wholesale_price > 0);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%wholesale_price <= retail_price%'
      ) THEN
        ALTER TABLE products ADD CONSTRAINT products_wholesale_le_retail CHECK (wholesale_price <= retail_price);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%min_wholesale_qty >= 1%'
      ) THEN
        ALTER TABLE products ADD CONSTRAINT products_min_wholesale_qty_check CHECK (min_wholesale_qty >= 1);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%min_stock >= 0%'
      ) THEN
        ALTER TABLE products ADD CONSTRAINT products_min_stock_check CHECK (min_stock >= 0);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'products' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%order_up_to >= 0%'
      ) THEN
        ALTER TABLE products ADD CONSTRAINT products_order_up_to_check CHECK (order_up_to >= 0);
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS products_category_school_level_size_index
      ON products (category, school_level, size);
    CREATE INDEX IF NOT EXISTS products_current_stock_index ON products (current_stock);
  `);

  pgm.sql(`
    ALTER TABLE transactions ADD COLUMN IF NOT EXISTS customer_code varchar(20) NOT NULL DEFAULT 'UMUM';
    ALTER TABLE transactions ADD COLUMN IF NOT EXISTS total_qty integer;

    UPDATE transactions t
    SET total_qty = GREATEST(
      COALESCE(
        (SELECT SUM(ti.quantity) FROM transaction_items ti WHERE ti.transaction_id = t.id),
        0
      ),
      1
    )
    WHERE t.total_qty IS NULL;

    UPDATE transactions SET total_amount = 0 WHERE total_amount < 0;

    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'transactions'
          AND column_name = 'transaction_category'
      ) THEN
        UPDATE transactions
        SET customer_code = CASE
          WHEN transaction_category ILIKE '%Grosir%' OR transaction_category ILIKE '%Mitra%' THEN 'PG-01'
          WHEN transaction_category ILIKE '%Instansi%' OR transaction_category ILIKE '%Bon%' THEN 'SEK-01'
          ELSE 'UMUM'
        END
        WHERE customer_code = 'UMUM';
      END IF;
    END $$;

    ALTER TABLE transactions ALTER COLUMN total_qty SET NOT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'transactions' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%total_qty > 0%'
      ) THEN
        ALTER TABLE transactions ADD CONSTRAINT transactions_total_qty_check CHECK (total_qty > 0);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'transactions' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%total_amount >= 0%'
      ) THEN
        ALTER TABLE transactions ADD CONSTRAINT transactions_total_amount_check CHECK (total_amount >= 0);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'transactions' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%payment_method%Tunai%Transfer%'
      ) THEN
        ALTER TABLE transactions ADD CONSTRAINT transactions_payment_method_check
          CHECK (payment_method IN ('Tunai', 'Transfer', 'Debit', 'QRIS'));
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS transactions_customer_code_index ON transactions (customer_code);
  `);

  pgm.sql(`
    ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS sku_code varchar(50);
    ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS price_type varchar(10);
    ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS unit_price integer;
    ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS subtotal bigint;

    UPDATE transaction_items
    SET category = COALESCE(category, ''),
        school_level = COALESCE(school_level, ''),
        size = COALESCE(size, '')
    WHERE category IS NULL OR school_level IS NULL OR size IS NULL;

    UPDATE transaction_items ti
    SET sku_code = COALESCE(
      (
        SELECT p.sku_code
        FROM products p
        WHERE p.category = ti.category
          AND p.school_level = ti.school_level
          AND p.size = ti.size
        ORDER BY p.sku_code
        LIMIT 1
      ),
      'LEGACY-' || substr(COALESCE(ti.item_code, ti.id), 1, 43)
    )
    WHERE ti.sku_code IS NULL;

    UPDATE transaction_items ti
    SET price_type = COALESCE(ti.price_type, 'RETAIL'),
        unit_price = COALESCE(
          ti.unit_price,
          ROUND(t.total_amount::numeric / GREATEST(t.total_qty, 1))::integer
        ),
        subtotal = COALESCE(
          ti.subtotal,
          ROUND(t.total_amount::numeric * ti.quantity / GREATEST(t.total_qty, 1))::bigint
        )
    FROM transactions t
    WHERE t.id = ti.transaction_id
      AND (ti.price_type IS NULL OR ti.unit_price IS NULL OR ti.subtotal IS NULL);

    UPDATE transaction_items
    SET sku_code = COALESCE(sku_code, 'LEGACY-' || substr(COALESCE(item_code, id), 1, 43)),
        price_type = COALESCE(price_type, 'RETAIL'),
        unit_price = COALESCE(unit_price, 0),
        subtotal = COALESCE(subtotal, 0)
    WHERE sku_code IS NULL OR price_type IS NULL OR unit_price IS NULL OR subtotal IS NULL;

    ALTER TABLE transaction_items ALTER COLUMN sku_code SET NOT NULL;
    ALTER TABLE transaction_items ALTER COLUMN category SET NOT NULL;
    ALTER TABLE transaction_items ALTER COLUMN school_level SET NOT NULL;
    ALTER TABLE transaction_items ALTER COLUMN size SET NOT NULL;
    ALTER TABLE transaction_items ALTER COLUMN price_type SET NOT NULL;
    ALTER TABLE transaction_items ALTER COLUMN unit_price SET NOT NULL;
    ALTER TABLE transaction_items ALTER COLUMN subtotal SET NOT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'transaction_items' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%price_type%WHOLESALE%'
      ) THEN
        ALTER TABLE transaction_items ADD CONSTRAINT transaction_items_price_type_check
          CHECK (price_type IN ('RETAIL', 'WHOLESALE'));
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'transaction_items' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%unit_price >= 0%'
      ) THEN
        ALTER TABLE transaction_items ADD CONSTRAINT transaction_items_unit_price_check CHECK (unit_price >= 0);
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE n.nspname = 'public' AND r.relname = 'transaction_items' AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) LIKE '%subtotal >= 0%'
      ) THEN
        ALTER TABLE transaction_items ADD CONSTRAINT transaction_items_subtotal_check CHECK (subtotal >= 0);
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS transaction_items_transaction_id_index ON transaction_items (transaction_id);
    CREATE INDEX IF NOT EXISTS transaction_items_product_id_index ON transaction_items (product_id);
    CREATE INDEX IF NOT EXISTS transaction_items_sku_code_index ON transaction_items (sku_code);
    CREATE INDEX IF NOT EXISTS transaction_items_category_school_level_index
      ON transaction_items (category, school_level);
  `);

  pgm.sql(`
    CREATE TABLE IF NOT EXISTS forecasts (
      id VARCHAR(50) PRIMARY KEY,
      start_date DATE NOT NULL,
      data_until DATE,
      models JSONB NOT NULL DEFAULT '{}',
      weeks JSONB NOT NULL DEFAULT '[]',
      user_id VARCHAR(50) REFERENCES users(id) ON DELETE SET NULL,
      generated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp
    );
    CREATE INDEX IF NOT EXISTS forecasts_generated_at_index ON forecasts (generated_at);
  `);
};

/**
 * Migrasi perbaikan bersifat forward-only: skema target tetap milik migrasi awal,
 * jadi rollback migrasi ini tidak boleh menghapus kolom/tabel yang dipakai kode saat ini.
 */
export const down = () => {};
