/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * Riwayat prediksi: satu baris per kali "Hitung prediksi".
 *
 * Ramalan mingguan disimpan di kolom `weeks` (JSONB), isinya array seperti:
 *   [{ week_start, week_end, season_phase, predicted_units, predicted_transactions, predicted_revenue }, ...]
 * predicted_units dan predicted_revenue hanya dari pembeli umum; predicted_transactions mencakup semua nota.
 *
 * Stok minimum per SKU TIDAK disimpan di sini. Hasilnya langsung ditulis ke products.min_stock
 * dan products.order_up_to, sehingga status KRITIS/MENIPIS/AMAN selalu dihitung dari tabel products.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("forecasts", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    start_date: {
      type: "DATE",
      notNull: true,
    },
    data_until: {
      type: "DATE",
    },
    models: {
      type: "JSONB",
      notNull: true,
      default: "{}",
    },
    weeks: {
      type: "JSONB",
      notNull: true,
      default: "[]",
    },
    user_id: {
      type: "VARCHAR(50)",
      references: '"users"',
      onDelete: "SET NULL",
    },
    generated_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
  });

  pgm.createIndex("forecasts", "generated_at");
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropTable("forecasts");
};
