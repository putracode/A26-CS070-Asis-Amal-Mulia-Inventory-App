import pool from "../../../config/database.js";
import { nanoid } from "nanoid";

class PredictionRepository {
  constructor() {
    this._pool = pool;
  }

  async saveForecast({
    weekStart,
    weekEnd,
    seasonPhase,
    predictedTransactions,
    predictedRevenue,
    modelName,
    recommendation,
  }) {
    const id = `fcst-${nanoid(16)}`;
    const query = {
      text: `INSERT INTO weekly_forecasts (
               id, week_start, week_end, season_phase,
               predicted_transactions, predicted_revenue, model_name, recommendation
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING *`,
      values: [
        id,
        weekStart,
        weekEnd,
        seasonPhase || null,
        predictedTransactions,
        predictedRevenue,
        modelName || null,
        recommendation || null,
      ],
    };

    const result = await this._pool.query(query);
    return result.rows[0];
  }

  async findAllForecasts({ limit = 20 }) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const result = await this._pool.query(
      `SELECT * FROM weekly_forecasts ORDER BY generated_at DESC, week_start ASC LIMIT $1`,
      [safeLimit]
    );
    return result.rows;
  }

  async getProductsAndCategoryShares({ schoolLevel, category } = {}) {
    const conditions = [];
    const values = [];

    if (schoolLevel) {
      values.push(`%${schoolLevel}%`);
      conditions.push(`school_level ILIKE $${values.length}`);
    }
    if (category) {
      values.push(`%${category}%`);
      conditions.push(`category ILIKE $${values.length}`);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [productsRes, sharesRes, itemSalesRes] = await Promise.all([
      this._pool.query(
        `SELECT id, sku_code, full_name, category, variant_name, school_level, size, unit,
                current_stock, min_stock_threshold, wholesale_price
         FROM products
         ${whereClause}
         ORDER BY current_stock ASC, sku_code ASC`,
        values
      ),
      this._pool.query(
        `SELECT LOWER(COALESCE(category, 'lainnya')) AS cat_key,
                SUM(quantity)::float AS qty
         FROM transaction_items
         WHERE item_name NOT ILIKE '(Rincian produk%'
         GROUP BY LOWER(COALESCE(category, 'lainnya'))`
      ),
      this._pool.query(
        `SELECT product_id,
                LOWER(COALESCE(item_name, '')) AS item_name_l,
                LOWER(COALESCE(category, '')) AS cat_l,
                LOWER(COALESCE(school_level, '')) AS level_l,
                SUM(quantity)::float AS qty
         FROM transaction_items
         WHERE item_name NOT ILIKE '(Rincian produk%'
         GROUP BY product_id, LOWER(COALESCE(item_name, '')), LOWER(COALESCE(category, '')), LOWER(COALESCE(school_level, ''))`
      ),
    ]);

    const totalQty = sharesRes.rows.reduce((acc, r) => acc + Number(r.qty || 0), 0) || 1;
    const categoryShares = {};
    for (const row of sharesRes.rows) {
      categoryShares[row.cat_key] = Number(row.qty || 0) / totalQty;
    }

    const salesByProductId = new Map();
    for (const row of itemSalesRes.rows) {
      if (row.product_id) {
        salesByProductId.set(
          row.product_id,
          (salesByProductId.get(row.product_id) || 0) + Number(row.qty || 0)
        );
      }
    }

    // Hitung jumlah ukuran per pasangan (category, variant_name) agar penjualan historis per produk
    // dibagi proporsional ke tiap ukuran miliknya.
    const variantSizeCount = new Map();
    for (const p of productsRes.rows) {
      const vKey = `${String(p.category || "").toLowerCase()}||${String(p.variant_name || "").toLowerCase()}`;
      variantSizeCount.set(vKey, (variantSizeCount.get(vKey) || 0) + 1);
    }

    const enrichedProducts = productsRes.rows.map((p) => {
      let histQty = salesByProductId.get(p.id) || 0;
      if (histQty === 0) {
        const catL = String(p.category || "").toLowerCase();
        const varL = String(p.variant_name || "").toLowerCase();
        const levelL = String(p.school_level || "").toLowerCase();
        const vKey = `${catL}||${varL}`;
        const sizeDivisor = Math.max(1, variantSizeCount.get(vKey) || 1);

        let matchedTotal = 0;
        for (const s of itemSalesRes.rows) {
          const catMatch = s.cat_l && (s.cat_l.includes(catL) || catL.includes(s.cat_l));
          const varMatch = varL.length >= 2 && s.item_name_l.includes(varL);
          const levelMatch = levelL && s.level_l.includes(levelL.split("/")[0].trim());
          if (catMatch && varMatch) {
            matchedTotal += Number(s.qty || 0);
          } else if (!varMatch && catMatch && levelMatch) {
            matchedTotal += Number(s.qty || 0) * 0.25;
          }
        }
        histQty = matchedTotal / sizeDivisor;
      }

      return {
        ...p,
        historical_sold_qty: Math.round(histQty * 100) / 100,
      };
    });

    return {
      products: enrichedProducts,
      categoryShares,
    };
  }

  async getDashboardInsights({ startDate, endDate, schoolLevel }) {
    const trxConditions = ["t.total_amount >= 0"];
    const trxValues = [];

    if (startDate) {
      trxValues.push(startDate);
      trxConditions.push(`t.transaction_date >= $${trxValues.length}`);
    }
    if (endDate) {
      trxValues.push(endDate);
      trxConditions.push(`t.transaction_date <= $${trxValues.length}`);
    }
    const trxWhere = `WHERE ${trxConditions.join(" AND ")}`;

    const itemConditions = ["t.total_amount >= 0"];
    const itemValues = [];
    if (startDate) {
      itemValues.push(startDate);
      itemConditions.push(`t.transaction_date >= $${itemValues.length}`);
    }
    if (endDate) {
      itemValues.push(endDate);
      itemConditions.push(`t.transaction_date <= $${itemValues.length}`);
    }
    if (schoolLevel) {
      itemValues.push(`%${schoolLevel}%`);
      itemConditions.push(`ti.school_level ILIKE $${itemValues.length}`);
    }
    const itemWhere = `WHERE ${itemConditions.join(" AND ")}`;

    const [topItemsRes, monthlyTrendRes, summaryRes, paymentMixRes] = await Promise.all([
      this._pool.query(
        `SELECT ti.item_name, ti.category, ti.school_level,
                SUM(ti.quantity)::int AS total_sold
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
         ${itemWhere}
         GROUP BY ti.item_name, ti.category, ti.school_level
         ORDER BY total_sold DESC
         LIMIT 10`,
        itemValues
      ),
      this._pool.query(
        `SELECT TO_CHAR(t.transaction_date, 'YYYY-MM') AS month,
                COUNT(*)::int AS total_transactions,
                COALESCE(SUM(t.total_amount), 0)::bigint AS total_revenue
         FROM transactions t
         ${trxWhere}
         GROUP BY TO_CHAR(t.transaction_date, 'YYYY-MM')
         ORDER BY month ASC`,
        trxValues
      ),
      this._pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM products) AS total_skus,
           (SELECT COALESCE(SUM(current_stock), 0)::int FROM products) AS total_stock,
           (SELECT COUNT(*)::int FROM products WHERE current_stock <= 5 OR current_stock <= (0.5 * min_stock_threshold)) AS kritis_count,
           (SELECT COUNT(*)::int FROM products WHERE current_stock > 5 AND current_stock > (0.5 * min_stock_threshold) AND current_stock <= min_stock_threshold) AS menipis_count,
           (SELECT COUNT(*)::int FROM transactions WHERE total_amount >= 0) AS total_transactions,
           (SELECT COALESCE(SUM(total_amount), 0)::bigint FROM transactions WHERE total_amount >= 0) AS total_revenue`
      ),
      this._pool.query(
        `SELECT t.payment_method,
                COUNT(*)::int AS total_transactions,
                COALESCE(SUM(t.total_amount), 0)::bigint AS total_revenue
         FROM transactions t
         ${trxWhere}
         GROUP BY t.payment_method
         ORDER BY total_transactions DESC`,
        trxValues
      ),
    ]);

    return {
      summary: summaryRes.rows[0],
      topProducts: topItemsRes.rows,
      monthlyTrend: monthlyTrendRes.rows,
      paymentMethods: paymentMixRes.rows,
    };
  }

  async getStockContext() {
    const res = await this._pool.query(
      `SELECT sku_code, full_name, category, school_level, size, unit,
              current_stock, min_stock_threshold, wholesale_price,
              CASE
                WHEN current_stock <= 5 OR current_stock <= (0.5 * min_stock_threshold) THEN 'KRITIS'
                WHEN current_stock <= min_stock_threshold THEN 'MENIPIS'
                ELSE 'AMAN'
              END AS alert_status
       FROM products
       ORDER BY
         CASE
           WHEN current_stock <= 5 OR current_stock <= (0.5 * min_stock_threshold) THEN 1
           WHEN current_stock <= min_stock_threshold THEN 2
           ELSE 3
         END ASC,
         current_stock ASC,
         sku_code ASC
       LIMIT 60`
    );
    return res.rows;
  }
}

export default new PredictionRepository();
