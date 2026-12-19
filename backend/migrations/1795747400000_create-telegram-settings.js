/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("telegram_settings", {
    id: {
      type: "SMALLINT",
      primaryKey: true,
      default: 1,
      check: "id = 1",
    },
    alerts_enabled: {
      type: "BOOLEAN",
      notNull: true,
      default: true,
    },
    updated_by: {
      type: "VARCHAR(50)",
      references: '"users"',
      onDelete: "SET NULL",
    },
    updated_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });

  pgm.sql(`
    INSERT INTO telegram_settings (id, alerts_enabled)
    VALUES (1, true)
    ON CONFLICT (id) DO NOTHING
  `);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("telegram_settings", { ifExists: true });
};
