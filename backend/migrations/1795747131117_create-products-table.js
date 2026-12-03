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
    min_stock_threshold: {
      type: "INTEGER",
      notNull: true,
      default: 10,
      check: "min_stock_threshold >= 0",
    },
    wholesale_price: {
      type: "INTEGER",
      check: "wholesale_price IS NULL OR wholesale_price >= 0",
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

  pgm.createIndex("products", ["category", "school_level", "size"]);
  pgm.createIndex("products", "current_stock");
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("products");
};
