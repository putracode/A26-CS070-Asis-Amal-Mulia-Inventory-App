/**
 * @type {import('node-pg-migrate').ColumnDefinitions | undefined}
 */
export const shorthands = undefined;

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const up = (pgm) => {
  pgm.createTable("telegram_notification_outbox", {
    id: {
      type: "VARCHAR(50)",
      primaryKey: true,
    },
    event_key: {
      type: "VARCHAR(180)",
      notNull: true,
      unique: true,
    },
    kind: {
      type: "VARCHAR(40)",
      notNull: true,
    },
    message: {
      type: "TEXT",
      notNull: true,
    },
    status: {
      type: "VARCHAR(16)",
      notNull: true,
      default: "PENDING",
      check: "status IN ('PENDING', 'SENDING', 'SENT', 'FAILED')",
    },
    attempts: {
      type: "INTEGER",
      notNull: true,
      default: 0,
      check: "attempts >= 0",
    },
    last_error: {
      type: "TEXT",
    },
    next_attempt_at: {
      type: "TIMESTAMPTZ",
      notNull: true,
      default: pgm.func("current_timestamp"),
    },
    sent_at: {
      type: "TIMESTAMPTZ",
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

  pgm.createIndex("telegram_notification_outbox", ["status", "next_attempt_at", "created_at"], {
    name: "tg_outbox_pending_idx",
  });
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
export const down = (pgm) => {
  pgm.dropIndex("telegram_notification_outbox", ["status", "next_attempt_at", "created_at"], {
    name: "tg_outbox_pending_idx",
    ifExists: true,
  });
  pgm.dropTable("telegram_notification_outbox", { ifExists: true });
};
