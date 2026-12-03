import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import InvariantError from "../../../exceptions/invariant-error.js";
import NotFoundError from "../../../exceptions/not-found-error.js";

class TransactionRepository {
  constructor() {
    this._pool = pool;
  }

  async create({
    userId,
    channel = "offline",
    paymentMethod = "Tunai",
    transactionCategory = "Penjualan Seragam Eceran / Paket",
    transactionDate,
    notes,
    items,
  }) {
    const client = await this._pool.connect();

    try {
      await client.query("BEGIN");

      const transactionId = `trx-${nanoid(16)}`;
      const transactionCode = `TRX-WEB-${nanoid(8).toUpperCase()}`;
      let totalAmount = 0;
      const preparedItems = [];
      const lowStockAlerts = [];

      for (const item of items) {
        const productRes = await client.query(
          `SELECT id, sku_code, full_name, category, school_level, size, wholesale_price, current_stock, min_stock_threshold
           FROM products
           WHERE id = $1
           FOR UPDATE`,
          [item.productId]
        );

        if (!productRes.rows.length) {
          throw new NotFoundError(`Produk dengan ID ${item.productId} tidak ditemukan`);
        }

        const product = productRes.rows[0];
        const stockBefore = product.current_stock;

        if (stockBefore < item.quantity) {
          throw new InvariantError(
            `Stok ${product.full_name} tidak mencukupi. Tersedia: ${stockBefore}`
          );
        }

        const stockAfter = stockBefore - item.quantity;
        const unitPrice = item.unitPrice ?? product.wholesale_price ?? 0;
        const subtotal = unitPrice * item.quantity;
        totalAmount += subtotal;

        await client.query(
          "UPDATE products SET current_stock = $1, updated_at = current_timestamp WHERE id = $2",
          [stockAfter, product.id]
        );

        preparedItems.push({
          id: `trxi-${nanoid(16)}`,
          transaction_id: transactionId,
          product_id: product.id,
          item_name: product.full_name,
          category: product.category,
          school_level: product.school_level,
          size: product.size,
          quantity: item.quantity,
          unit_price: unitPrice,
          subtotal,
          stock_before: stockBefore,
          stock_after: stockAfter,
        });

        const isKritis = stockAfter <= 5 || stockAfter <= 0.5 * product.min_stock_threshold;
        const isMenipis = !isKritis && stockAfter <= product.min_stock_threshold;
        if (isKritis || isMenipis) {
          lowStockAlerts.push({
            id: product.id,
            sku_code: product.sku_code,
            full_name: product.full_name,
            current_stock: stockAfter,
            min_stock_threshold: product.min_stock_threshold,
            alert_status: isKritis ? "KRITIS" : "MENIPIS",
            recommended_restock_qty: Math.max(5, 2 * product.min_stock_threshold - stockAfter),
          });
        }
      }

      const trxRes = await client.query(
        `INSERT INTO transactions (
           id, transaction_code, transaction_date, transaction_category,
           payment_method, channel, total_amount, is_no_item_detail,
           notes, user_id
         )
         VALUES ($1, $2, COALESCE($3::date, current_date), $4, $5, $6, $7, FALSE, $8, $9)
         RETURNING *`,
        [
          transactionId,
          transactionCode,
          transactionDate || null,
          transactionCategory,
          paymentMethod,
          channel,
          totalAmount,
          notes || null,
          userId,
        ]
      );

      for (const item of preparedItems) {
        await client.query(
          `INSERT INTO transaction_items (
             id, transaction_id, product_id, item_name, category,
             school_level, size, quantity, unit_price, subtotal
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            item.id,
            item.transaction_id,
            item.product_id,
            item.item_name,
            item.category,
            item.school_level,
            item.size,
            item.quantity,
            item.unit_price,
            item.subtotal,
          ]
        );

        await client.query(
          `INSERT INTO stock_movements (
             id, product_id, user_id, movement_type, quantity,
             stock_before, stock_after, notes
           )
           VALUES ($1, $2, $3, 'OUT', $4, $5, $6, $7)`,
          [
            `stk-${nanoid(16)}`,
            item.product_id,
            userId,
            item.quantity,
            item.stock_before,
            item.stock_after,
            `Penjualan (${transactionCode})`,
          ]
        );
      }

      await client.query("COMMIT");

      return {
        transaction: trxRes.rows[0],
        items: preparedItems.map(({ stock_before, stock_after, ...rest }) => rest),
        lowStockAlerts,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async findAll({ channel, paymentMethod, startDate, endDate, limit = 100, offset = 0 }) {
    const conditions = [];
    const values = [];

    if (channel) {
      values.push(channel);
      conditions.push(`t.channel = $${values.length}`);
    }
    if (paymentMethod) {
      values.push(paymentMethod);
      conditions.push(`LOWER(t.payment_method) = LOWER($${values.length})`);
    }
    if (startDate) {
      values.push(startDate);
      conditions.push(`t.transaction_date >= $${values.length}`);
    }
    if (endDate) {
      values.push(endDate);
      conditions.push(`t.transaction_date <= $${values.length}`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);
    values.push(safeLimit, safeOffset);

    const query = {
      text: `SELECT t.*, COALESCE(u.fullname, 'Histori UMKM') AS recorded_by,
                    (SELECT COALESCE(SUM(ti.quantity), 0)::int FROM transaction_items ti WHERE ti.transaction_id = t.id) AS total_items,
                    (SELECT STRING_AGG(ti.item_name || ' ×' || ti.quantity, ' · ' ORDER BY ti.id)
                     FROM transaction_items ti WHERE ti.transaction_id = t.id) AS items_summary
             FROM transactions t
             LEFT JOIN users u ON u.id = t.user_id
             ${whereClause}
             ORDER BY t.transaction_date DESC, t.created_at DESC
             LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows;
  }

  async getSummary({ channel, paymentMethod, startDate, endDate }) {
    const conditions = [];
    const values = [];

    if (channel) {
      values.push(channel);
      conditions.push(`t.channel = $${values.length}`);
    }
    if (paymentMethod) {
      values.push(paymentMethod);
      conditions.push(`LOWER(t.payment_method) = LOWER($${values.length})`);
    }
    if (startDate) {
      values.push(startDate);
      conditions.push(`t.transaction_date >= $${values.length}`);
    }
    if (endDate) {
      values.push(endDate);
      conditions.push(`t.transaction_date <= $${values.length}`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [summaryRes, todayRes] = await Promise.all([
      this._pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE t.total_amount >= 0)::int AS sales_count,
           COALESCE(SUM(t.total_amount) FILTER (WHERE t.total_amount >= 0), 0)::bigint AS total_revenue,
           COALESCE((
             SELECT SUM(ti.quantity)::int
             FROM transaction_items ti
             JOIN transactions t2 ON t2.id = ti.transaction_id
             WHERE t2.id IN (SELECT t.id FROM transactions t ${whereClause})
               AND t2.total_amount >= 0
           ), 0)::int AS total_items
         FROM transactions t
         ${whereClause}`,
        values
      ),
      this._pool.query(
        `SELECT COUNT(*)::int AS today_count
         FROM transactions
         WHERE transaction_date = current_date`
      ),
    ]);

    const row = summaryRes.rows[0] || {};
    return {
      total: Number(row.total || 0),
      salesCount: Number(row.sales_count || 0),
      totalRevenue: Number(row.total_revenue || 0),
      totalItems: Number(row.total_items || 0),
      todayCount: Number(todayRes.rows[0]?.today_count || 0),
    };
  }

  async findById(id) {
    const trxRes = await this._pool.query(
      `SELECT t.*, COALESCE(u.fullname, 'Histori UMKM') AS recorded_by
       FROM transactions t
       LEFT JOIN users u ON u.id = t.user_id
       WHERE t.id = $1 OR t.transaction_code = $1`,
      [id]
    );

    if (!trxRes.rows.length) {
      throw new NotFoundError("Transaksi tidak ditemukan");
    }

    const trx = trxRes.rows[0];
    const itemsRes = await this._pool.query(
      `SELECT ti.*, p.sku_code
       FROM transaction_items ti
       LEFT JOIN products p ON p.id = ti.product_id
       WHERE ti.transaction_id = $1`,
      [trx.id]
    );

    return {
      ...trx,
      items: itemsRes.rows,
    };
  }
}

export default new TransactionRepository();
