/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("weekly_forecasts", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    week_start: {
      type: "DATE",
      notNull: true,
    },
    week_end: {
      type: "DATE",
      notNull: true,
    },
    season_phase: {
      type: "VARCHAR(150)",
    },
    predicted_transactions: {
      type: "INTEGER",
      notNull: true,
      check: "predicted_transactions >= 0",
    },
    predicted_revenue: {
      type: "BIGINT",
      notNull: true,
      check: "predicted_revenue >= 0",
    },
    model_name: {
      type: "VARCHAR(120)",
    },
    recommendation: {
      type: "TEXT",
    },
    generated_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });

  pgm.createIndex("weekly_forecasts", ["week_start", "week_end"]);
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("weekly_forecasts");
};
