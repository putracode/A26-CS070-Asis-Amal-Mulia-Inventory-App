/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("products", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    sku_code: {
      type: "VARCHAR(50)",
      notNull: true,
      unique: true,
    },
    category: {
      type: "VARCHAR(100)",
      notNull: true,
    },
    variant_name: {
      type: "VARCHAR(100)",
      notNull: true,
    },
    full_name: {
      type: "TEXT",
      notNull: true,
    },
    school_level: {
      type: "VARCHAR(80)",
      notNull: true,
    },
    size: {
      type: "VARCHAR(50)",
      notNull: true,
    },
    unit: {
      type: "VARCHAR(20)",
      notNull: true,
      default: "pcs",
    },
    current_stock: {
      type: "INTEGER",
      notNull: true,
      default: 0,
      check: "current_stock >= 0",
    },
    retail_price: {
      type: "INTEGER",
      notNull: true,
      check: "retail_price > 0",
    },
    wholesale_price: {
      type: "INTEGER",
      notNull: true,
      check: "wholesale_price > 0",
    },
    min_wholesale_qty: {
      type: "INTEGER",
      notNull: true,
      default: 11,
      check: "min_wholesale_qty >= 1",
    },
    // Diisi oleh model forecasting (POST /forecasts/generate); default 1 sampai prediksi pertama.
    // min_stock: kebutuhan 1 bulan ke depan. order_up_to: jumlah stok sasaran saat memesan ulang.
    min_stock: {
      type: "INTEGER",
      notNull: true,
      default: 1,
      check: "min_stock >= 0",
    },
    order_up_to: {
      type: "INTEGER",
      notNull: true,
      default: 2,
      check: "order_up_to >= 0",
    },
    created_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
    updated_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });

  pgm.addConstraint("products", "products_wholesale_le_retail", {
    check: "wholesale_price <= retail_price",
  });
  pgm.createIndex("products", ["category", "school_level", "size"]);
  pgm.createIndex("products", "current_stock");
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("products");
};
