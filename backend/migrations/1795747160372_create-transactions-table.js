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
    transaction_category: {
      type: "VARCHAR(120)",
      notNull: true,
      default: "Penjualan Seragam Eceran / Paket",
    },
    payment_method: {
      type: "VARCHAR(50)",
      notNull: true,
      default: "Tunai",
    },
    channel: {
      type: "VARCHAR(30)",
      notNull: true,
      default: "offline",
      check: "channel IN ('offline', 'whatsapp', 'shopee')",
    },
    total_amount: {
      type: "BIGINT",
      notNull: true,
    },
    is_no_item_detail: {
      type: "BOOLEAN",
      notNull: true,
      default: false,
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
    item_name: {
      type: "TEXT",
      notNull: true,
    },
    category: {
      type: "VARCHAR(120)",
    },
    school_level: {
      type: "VARCHAR(80)",
    },
    size: {
      type: "VARCHAR(80)",
    },
    quantity: {
      type: "INTEGER",
      notNull: true,
      default: 1,
      check: "quantity > 0",
    },
    unit_price: {
      type: "INTEGER",
    },
    subtotal: {
      type: "BIGINT",
    },
  });

  pgm.createIndex("transactions", "transaction_date");
  pgm.createIndex("transactions", "payment_method");
  pgm.createIndex("transaction_items", "transaction_id");
  pgm.createIndex("transaction_items", "product_id");
  pgm.createIndex("transaction_items", ["category", "school_level"]);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("transaction_items");
  pgm.dropTable("transactions");
};
