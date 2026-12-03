import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import NotFoundError from "../../../exceptions/not-found-error.js";

const ALERT_STATUS_SQL = `
  CASE
    WHEN current_stock <= 5 OR current_stock <= (0.5 * min_stock_threshold) THEN 'KRITIS'
    WHEN current_stock <= min_stock_threshold THEN 'MENIPIS'
    ELSE 'AMAN'
  END AS alert_status,
  CASE
    WHEN current_stock <= 5 OR current_stock <= min_stock_threshold
      THEN GREATEST(5, (2 * min_stock_threshold) - current_stock)
    ELSE 0
  END AS recommended_restock_qty
`;

class ProductRepository {
  constructor() {
    this._pool = pool;
  }

  async create({
    sku_code,
    category,
    variant_name,
    full_name,
    school_level,
    size,
    unit = "pcs",
    current_stock = 0,
    min_stock_threshold = 10,
    wholesale_price = null,
  }) {
    const id = `prod-${nanoid(16)}`;
    const computedFullName = full_name || `${category} - ${variant_name} (Uk. ${size})`;
    const query = {
      text: `INSERT INTO products (
               id, sku_code, category, variant_name, full_name,
               school_level, size, unit, current_stock, min_stock_threshold,
               wholesale_price
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             RETURNING *, ${ALERT_STATUS_SQL}`,
      values: [
        id,
        sku_code,
        category,
        variant_name,
        computedFullName,
        school_level,
        size,
        unit,
        current_stock,
        min_stock_threshold,
        wholesale_price,
      ],
    };

    const result = await this._pool.query(query);
    return result.rows[0];
  }

  async findAll({ search, category, school_level, size, alert_status, lowStockOnly, limit = 100, offset = 0 }) {
    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(full_name ILIKE $${values.length} OR sku_code ILIKE $${values.length} OR variant_name ILIKE $${values.length})`
      );
    }
    if (category) {
      values.push(`%${category}%`);
      conditions.push(`category ILIKE $${values.length}`);
    }
    if (school_level) {
      values.push(`%${school_level}%`);
      conditions.push(`school_level ILIKE $${values.length}`);
    }
    if (size) {
      values.push(size);
      conditions.push(`LOWER(size) = LOWER($${values.length})`);
    }
    if (lowStockOnly === "true" || lowStockOnly === true) {
      conditions.push(`(current_stock <= 5 OR current_stock <= min_stock_threshold)`);
    }
    if (alert_status) {
      const upper = String(alert_status).toUpperCase();
      if (upper === "KRITIS") {
        conditions.push(`(current_stock <= 5 OR current_stock <= (0.5 * min_stock_threshold))`);
      } else if (upper === "MENIPIS") {
        conditions.push(`(current_stock > 5 AND current_stock > (0.5 * min_stock_threshold) AND current_stock <= min_stock_threshold)`);
      } else if (upper === "AMAN") {
        conditions.push(`(current_stock > 5 AND current_stock > min_stock_threshold)`);
      }
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    values.push(safeLimit, safeOffset);

    const query = {
      text: `SELECT *, ${ALERT_STATUS_SQL}
             FROM products
             ${whereClause}
             ORDER BY sku_code ASC
             LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows;
  }

  async findById(id) {
    const result = await this._pool.query(
      `SELECT *, ${ALERT_STATUS_SQL} FROM products WHERE id = $1`,
      [id]
    );
    if (!result.rows.length) {
      throw new NotFoundError("Produk tidak ditemukan");
    }
    return result.rows[0];
  }

  async update(id, payload) {
    await this.findById(id);

    const fields = [];
    const values = [];
    const allowed = [
      "sku_code",
      "category",
      "variant_name",
      "full_name",
      "school_level",
      "size",
      "unit",
      "min_stock_threshold",
      "wholesale_price",
    ];

    for (const key of allowed) {
      if (payload[key] !== undefined) {
        values.push(payload[key]);
        fields.push(`${key} = $${values.length}`);
      }
    }

    if (!fields.length) {
      return this.findById(id);
    }

    values.push(id);
    const query = {
      text: `UPDATE products
             SET ${fields.join(", ")}, updated_at = current_timestamp
             WHERE id = $${values.length}
             RETURNING *, ${ALERT_STATUS_SQL}`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows[0];
  }

  async deleteById(id) {
    const result = await this._pool.query(
      "DELETE FROM products WHERE id = $1 RETURNING id",
      [id]
    );
    if (!result.rows.length) {
      throw new NotFoundError("Produk tidak ditemukan");
    }
    return result.rows[0];
  }
}

export default new ProductRepository();
