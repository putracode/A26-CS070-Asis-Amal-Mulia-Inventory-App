/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("stock_movements", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    product_id: {
      type: "VARCHAR(50)",
      notNull: true,
      references: '"products"',
      onDelete: "CASCADE",
    },
    user_id: {
      type: "VARCHAR(50)",
      notNull: true,
      references: '"users"',
      onDelete: "RESTRICT",
    },
    movement_type: {
      type: "VARCHAR(20)",
      notNull: true,
      check: "movement_type IN ('IN', 'OUT', 'ADJUSTMENT')",
    },
    quantity: {
      type: "INTEGER",
      notNull: true,
      check: "quantity > 0",
    },
    stock_before: {
      type: "INTEGER",
      notNull: true,
      check: "stock_before >= 0",
    },
    stock_after: {
      type: "INTEGER",
      notNull: true,
      check: "stock_after >= 0",
    },
    notes: {
      type: "TEXT",
    },
    created_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });

  pgm.createIndex("stock_movements", ["product_id", "created_at"]);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("stock_movements");
};
