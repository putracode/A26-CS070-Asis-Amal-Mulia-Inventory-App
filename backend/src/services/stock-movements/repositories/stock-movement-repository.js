import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import InvariantError from "../../../exceptions/invariant-error.js";
import NotFoundError from "../../../exceptions/not-found-error.js";

class StockMovementRepository {
  constructor() {
    this._pool = pool;
  }

  async create({ productId, userId, movementType, quantity, notes }) {
    const client = await this._pool.connect();
    const normalizedType = String(movementType).toUpperCase();

    try {
      await client.query("BEGIN");

      const productRes = await client.query(
        "SELECT id, sku_code, full_name, size, current_stock, min_stock_threshold FROM products WHERE id = $1 FOR UPDATE",
        [productId]
      );

      if (!productRes.rows.length) {
        throw new NotFoundError("Produk tidak ditemukan");
      }

      const product = productRes.rows[0];
      const stockBefore = product.current_stock;
      let stockAfter = stockBefore;

      if (normalizedType === "IN" || normalizedType === "ADJUSTMENT") {
        stockAfter = stockBefore + quantity;
      } else if (normalizedType === "OUT") {
        if (stockBefore < quantity) {
          throw new InvariantError(
            `Stok ${product.full_name} tidak mencukupi. Tersedia: ${stockBefore}`
          );
        }
        stockAfter = stockBefore - quantity;
      }

      const updatedProductRes = await client.query(
        `UPDATE products
         SET current_stock = $1, updated_at = current_timestamp
         WHERE id = $2
         RETURNING id, sku_code, full_name, size, current_stock, min_stock_threshold,
           CASE
             WHEN current_stock <= 5 OR current_stock <= (0.5 * min_stock_threshold) THEN 'KRITIS'
             WHEN current_stock <= min_stock_threshold THEN 'MENIPIS'
             ELSE 'AMAN'
           END AS alert_status`,
        [stockAfter, productId]
      );

      const id = `stk-${nanoid(16)}`;
      const movementRes = await client.query(
        `INSERT INTO stock_movements (id, product_id, user_id, movement_type, quantity, stock_before, stock_after, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [id, productId, userId, normalizedType, quantity, stockBefore, stockAfter, notes || null]
      );

      await client.query("COMMIT");

      return {
        movement: movementRes.rows[0],
        product: updatedProductRes.rows[0],
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async findAll({ productId, movementType, startDate, endDate, limit = 100 }) {
    const conditions = [];
    const values = [];

    if (productId) {
      values.push(productId);
      conditions.push(`sm.product_id = $${values.length}`);
    }
    if (movementType) {
      values.push(String(movementType).toUpperCase());
      conditions.push(`sm.movement_type = $${values.length}`);
    }
    if (startDate) {
      values.push(startDate);
      conditions.push(`sm.created_at >= $${values.length}`);
    }
    if (endDate) {
      values.push(endDate);
      conditions.push(`sm.created_at <= $${values.length}`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    values.push(Math.min(Math.max(Number(limit) || 100, 1), 500));

    const query = {
      text: `SELECT sm.*, p.sku_code, p.full_name AS product_name, p.category, p.school_level, p.size, p.unit, u.fullname AS recorded_by
             FROM stock_movements sm
             JOIN products p ON p.id = sm.product_id
             JOIN users u ON u.id = sm.user_id
             ${whereClause}
             ORDER BY sm.created_at DESC
             LIMIT $${values.length}`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows;
  }
}

export default new StockMovementRepository();
