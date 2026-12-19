import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import InvariantError from "../../../exceptions/invariant-error.js";
import NotFoundError from "../../../exceptions/not-found-error.js";
import { computeRestockQty, computeStatus, isStatusWorse } from "../../../utils/stock-status.js";

// Harga per baris: grosir bila qty >= min_wholesale_qty produk, selain itu eceran.
export const priceForLine = (product, quantity) => {
  const isWholesale = quantity >= product.min_wholesale_qty;
  return {
    priceType: isWholesale ? "WHOLESALE" : "RETAIL",
    unitPrice: isWholesale ? product.wholesale_price : product.retail_price,
  };
};

const buildFilters = ({ customerType, customerCode, paymentMethod, startDate, endDate }, alias = "t") => {
  const conditions = [];
  const values = [];
  if (customerCode) {
    values.push(customerCode);
    conditions.push(`${alias}.customer_code = $${values.length}`);
  } else if (customerType === "umum") {
    conditions.push(`${alias}.customer_code = 'UMUM'`);
  } else if (customerType === "mitra") {
    conditions.push(`${alias}.customer_code <> 'UMUM'`);
  }
  if (paymentMethod) {
    values.push(paymentMethod);
    conditions.push(`LOWER(${alias}.payment_method) = LOWER($${values.length})`);
  }
  if (startDate) {
    values.push(startDate);
    conditions.push(`${alias}.transaction_date >= $${values.length}`);
  }
  if (endDate) {
    values.push(endDate);
    conditions.push(`${alias}.transaction_date <= $${values.length}`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", values };
};

class TransactionRepository {
  constructor() {
    this._pool = pool;
  }

  async create({ userId, customerCode = "UMUM", paymentMethod = "Tunai", transactionDate, notes, items }) {
    const client = await this._pool.connect();

    try {
      await client.query("BEGIN");

      const transactionId = `trx-${nanoid(16)}`;
      const transactionCode = `TRX-WEB-${nanoid(8).toUpperCase()}`;
      let totalAmount = 0;
      let totalQty = 0;
      const preparedItems = [];
      const lowStockAlerts = [];
      const stockChanges = [];

      for (const item of items) {
        const productRes = await client.query(
          `SELECT id, sku_code, full_name, category, school_level, size, unit, current_stock,
                  retail_price, wholesale_price, min_wholesale_qty, min_stock, order_up_to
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
        const { priceType, unitPrice } = priceForLine(product, item.quantity);
        const subtotal = unitPrice * item.quantity;
        totalAmount += subtotal;
        totalQty += item.quantity;

        await client.query(
          "UPDATE products SET current_stock = $1, updated_at = current_timestamp WHERE id = $2",
          [stockAfter, product.id]
        );

        preparedItems.push({
          id: `trxi-${nanoid(16)}`,
          transaction_id: transactionId,
          product_id: product.id,
          sku_code: product.sku_code,
          item_name: product.full_name,
          category: product.category,
          school_level: product.school_level,
          size: product.size,
          quantity: item.quantity,
          price_type: priceType,
          unit_price: unitPrice,
          subtotal,
          stock_before: stockBefore,
          stock_after: stockAfter,
        });

        const previousStatus = computeStatus(stockBefore, product.min_stock);
        const status = computeStatus(stockAfter, product.min_stock);
        if (status !== "AMAN") {
          const alert = {
            id: product.id,
            sku_code: product.sku_code,
            full_name: product.full_name,
            unit: product.unit,
            current_stock: stockAfter,
            min_stock: product.min_stock,
            alert_status: status,
            recommended_restock_qty: computeRestockQty(stockAfter, product.min_stock, product.order_up_to),
          };
          lowStockAlerts.push(alert);
          if (isStatusWorse(previousStatus, status)) {
            stockChanges.push({
              ...alert,
              size: product.size,
              previous_status: previousStatus,
            });
          }
        }
      }

      const trxRes = await client.query(
        `INSERT INTO transactions (
           id, transaction_code, transaction_date, customer_code,
           payment_method, total_qty, total_amount, notes, user_id
         )
         VALUES ($1, $2, COALESCE($3::date, current_date), $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          transactionId,
          transactionCode,
          transactionDate || null,
          customerCode,
          paymentMethod,
          totalQty,
          totalAmount,
          notes || null,
          userId,
        ]
      );

      for (const item of preparedItems) {
        await client.query(
          `INSERT INTO transaction_items (
             id, transaction_id, product_id, sku_code, item_name, category,
             school_level, size, quantity, price_type, unit_price, subtotal
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            item.id,
            item.transaction_id,
            item.product_id,
            item.sku_code,
            item.item_name,
            item.category,
            item.school_level,
            item.size,
            item.quantity,
            item.price_type,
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
        stockChanges,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async findAll({ limit = 100, offset = 0, ...filters }) {
    const { where, values } = buildFilters(filters);
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);
    values.push(safeLimit, safeOffset);

    const query = {
      text: `SELECT t.*, COALESCE(u.fullname, 'Histori UMKM') AS recorded_by,
                    (SELECT STRING_AGG(ti.item_name || ' ×' || ti.quantity, ' · ' ORDER BY ti.item_code, ti.id)
                     FROM transaction_items ti WHERE ti.transaction_id = t.id) AS items_summary,
                    EXISTS (SELECT 1 FROM transaction_items ti
                            WHERE ti.transaction_id = t.id AND ti.price_type = 'WHOLESALE') AS has_wholesale
             FROM transactions t
             LEFT JOIN users u ON u.id = t.user_id
             ${where}
             ORDER BY t.transaction_date DESC, t.created_at DESC, t.transaction_code DESC
             LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows;
  }

  async getSummary(filters) {
    const { where, values } = buildFilters(filters);

    const [summaryRes, todayRes, unitRes] = await Promise.all([
      this._pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COALESCE(SUM(t.total_amount), 0)::bigint AS total_revenue,
           COALESCE(SUM(t.total_qty), 0)::int AS total_items,
           COUNT(*) FILTER (WHERE t.customer_code <> 'UMUM')::int AS partner_count
         FROM transactions t
         ${where}`,
        values
      ),
      this._pool.query(
        `SELECT COUNT(*)::int AS today_count
         FROM transactions
         WHERE transaction_date = current_date`
      ),
      // total_items mixes pieces (pcs) and packs (bks); this splits it per product unit.
      this._pool.query(
        `SELECT COALESCE(p.unit, 'pcs') AS unit, COALESCE(SUM(ti.quantity), 0)::int AS qty
         FROM transactions t
         JOIN transaction_items ti ON ti.transaction_id = t.id
         LEFT JOIN products p ON p.id = ti.product_id
         ${where}
         GROUP BY 1`,
        values
      ),
    ]);

    const row = summaryRes.rows[0] || {};
    return {
      total: Number(row.total || 0),
      totalRevenue: Number(row.total_revenue || 0),
      totalItems: Number(row.total_items || 0),
      itemsByUnit: Object.fromEntries(unitRes.rows.map((r) => [r.unit, Number(r.qty)])),
      partnerCount: Number(row.partner_count || 0),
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
      `SELECT ti.*, p.unit
       FROM transaction_items ti
       LEFT JOIN products p ON p.id = ti.product_id
       WHERE ti.transaction_id = $1
       ORDER BY ti.item_code, ti.id`,
      [trx.id]
    );

    return {
      ...trx,
      items: itemsRes.rows,
    };
  }
}

export default new TransactionRepository();
