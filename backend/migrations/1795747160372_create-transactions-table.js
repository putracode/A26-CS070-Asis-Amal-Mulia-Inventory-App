/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("transactions", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    transaction_code: {
      type: "VARCHAR(50)",
      notNull: true,
      unique: true,
    },
    transaction_date: {
      type: "DATE",
      notNull: true,
      default: pgm.func("current_date"),
    },
    // UMUM = pembeli umum; PG-xx = mitra grosir; SEK-xx = instansi sekolah.
    customer_code: {
      type: "VARCHAR(20)",
      notNull: true,
      default: "UMUM",
    },
    payment_method: {
      type: "VARCHAR(50)",
      notNull: true,
      default: "Tunai",
      check: "payment_method IN ('Tunai', 'Transfer', 'Debit', 'QRIS')",
    },
    total_qty: {
      type: "INTEGER",
      notNull: true,
      check: "total_qty > 0",
    },
    total_amount: {
      type: "BIGINT",
      notNull: true,
      check: "total_amount >= 0",
    },
    notes: {
      type: "TEXT",
    },
    user_id: {
      type: "VARCHAR(50)",
      references: '"users"',
      onDelete: "SET NULL",
    },
    created_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });

  pgm.createTable("transaction_items", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    item_code: {
      type: "VARCHAR(50)",
      unique: true,
    },
    transaction_id: {
      type: "VARCHAR(50)",
      notNull: true,
      references: '"transactions"',
      onDelete: "CASCADE",
    },
    product_id: {
      type: "VARCHAR(50)",
      references: '"products"',
      onDelete: "SET NULL",
    },
    // Disalin dari produk saat transaksi agar histori tetap utuh walau produk diubah/dihapus.
    sku_code: {
      type: "VARCHAR(50)",
      notNull: true,
    },
    item_name: {
      type: "TEXT",
      notNull: true,
    },
    category: {
      type: "VARCHAR(120)",
      notNull: true,
    },
    school_level: {
      type: "VARCHAR(80)",
      notNull: true,
    },
    size: {
      type: "VARCHAR(80)",
      notNull: true,
    },
    quantity: {
      type: "INTEGER",
      notNull: true,
      check: "quantity > 0",
    },
    // WHOLESALE bila quantity >= min_wholesale_qty produk, selain itu RETAIL.
    price_type: {
      type: "VARCHAR(10)",
      notNull: true,
      check: "price_type IN ('RETAIL', 'WHOLESALE')",
    },
    unit_price: {
      type: "INTEGER",
      notNull: true,
      check: "unit_price >= 0",
    },
    subtotal: {
      type: "BIGINT",
      notNull: true,
      check: "subtotal >= 0",
    },
  });

  pgm.createIndex("transactions", "transaction_date");
  pgm.createIndex("transactions", "customer_code");
  pgm.createIndex("transactions", "payment_method");
  pgm.createIndex("transaction_items", "transaction_id");
  pgm.createIndex("transaction_items", "product_id");
  pgm.createIndex("transaction_items", "sku_code");
  pgm.createIndex("transaction_items", ["category", "school_level"]);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("transaction_items");
  pgm.dropTable("transactions");
};
