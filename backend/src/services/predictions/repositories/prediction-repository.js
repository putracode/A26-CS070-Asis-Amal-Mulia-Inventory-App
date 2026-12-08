import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import { STOCK_STATUS_COLUMNS, restockQtySql, statusSql } from "../../../utils/stock-status.js";

// Histori yang dikirim ke AI service: fitur musiman memakai lag sampai 106 minggu.
const HISTORY_WEEKS = 160;
const SKU_HISTORY_WEEKS = 110;
const UPDATE_CHUNK = 500;

// week_start sudah berupa teks YYYY-MM-DD dari SQL (to_char), jadi tidak bergeser oleh zona waktu server.
// Jangan memakai toISOString() pada kolom DATE: node-pg membacanya sebagai tengah malam waktu lokal,
// sehingga di zona WIB tanggalnya mundur sehari dan seluruh histori mingguan bergeser satu minggu.
const toDate = (d) => String(d).slice(0, 10);

class PredictionRepository {
  constructor() {
    this._pool = pool;
  }

  /** Data yang dibutuhkan AI service untuk meramal (semua produk; filter diterapkan setelahnya). */
  async getForecastInputs() {
    const [productsRes, weeklyRes, skuRes] = await Promise.all([
      this._pool.query(
        `SELECT id, sku_code, full_name, category, variant_name, school_level, size, unit,
                current_stock, retail_price, wholesale_price, min_wholesale_qty
         FROM products
         ORDER BY sku_code ASC`
      ),
      this._pool.query(
        `WITH last AS (SELECT MAX(transaction_date) AS d FROM transactions)
         SELECT to_char(date_trunc('week', t.transaction_date), 'YYYY-MM-DD') AS week_start,
                COALESCE(SUM(t.total_qty) FILTER (WHERE t.customer_code = 'UMUM'), 0)::float AS units_umum,
                COUNT(*)::float AS transactions,
                COALESCE(SUM(t.total_amount) FILTER (WHERE t.customer_code = 'UMUM'), 0)::float AS revenue
         FROM transactions t, last
         WHERE t.transaction_date > last.d - ($1::int * 7)
         GROUP BY 1
         ORDER BY 1`,
        [HISTORY_WEEKS]
      ),
      this._pool.query(
        `WITH last AS (SELECT MAX(transaction_date) AS d FROM transactions)
         SELECT ti.sku_code,
                to_char(date_trunc('week', t.transaction_date), 'YYYY-MM-DD') AS week_start,
                SUM(ti.quantity)::float AS qty
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id, last
         WHERE t.customer_code = 'UMUM'
           AND t.transaction_date > last.d - ($1::int * 7)
         GROUP BY 1, 2`,
        [SKU_HISTORY_WEEKS]
      ),
    ]);

    return {
      products: productsRes.rows,
      weeklyHistory: weeklyRes.rows.map((r) => ({ ...r, week_start: toDate(r.week_start) })),
      skuWeeklySales: skuRes.rows.map((r) => ({ ...r, week_start: toDate(r.week_start) })),
    };
  }

  /**
   * Simpan satu kali prediksi (1 baris di forecasts) dan tulis stok minimum baru ke products,
   * dalam satu transaksi DB.
   */
  async saveRun({ userId, result }) {
    const client = await this._pool.connect();
    const runId = `fcst-${nanoid(16)}`;
    const weeks = (result.forecasts || []).map((f) => ({
      week_start: f.week_start,
      week_end: f.week_end,
      season_phase: f.season_phase || null,
      predicted_units: Math.max(0, Math.round(f.predicted_units ?? 0)),
      predicted_transactions: Math.max(0, Math.round(f.predicted_transactions ?? 0)),
      predicted_revenue: Math.max(0, Math.round(f.predicted_revenue ?? 0)),
    }));

    try {
      await client.query("BEGIN");

      await client.query(
        `INSERT INTO forecasts (id, start_date, data_until, models, weeks, user_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          runId,
          result.start_date,
          result.data_until || null,
          JSON.stringify(result.models || {}),
          JSON.stringify(weeks),
          userId || null,
        ]
      );

      // Stok minimum & stok sasaran per SKU langsung ditulis ke products (dipakai status KRITIS/MENIPIS/AMAN).
      const recs = (result.sku_recommendations || []).filter((r) => r.product_id);
      for (let i = 0; i < recs.length; i += UPDATE_CHUNK) {
        const chunk = recs.slice(i, i + UPDATE_CHUNK);
        await client.query(
          `UPDATE products p
           SET min_stock = v.min_stock, order_up_to = v.order_up_to, updated_at = current_timestamp
           FROM unnest($1::varchar[], $2::int[], $3::int[]) AS v(id, min_stock, order_up_to)
           WHERE p.id = v.id`,
          [
            chunk.map((r) => r.product_id),
            chunk.map((r) => Math.max(0, Math.round(r.min_stock ?? 0))),
            chunk.map((r) => Math.max(0, Math.round(r.order_up_to ?? 0))),
          ]
        );
      }

      await client.query("COMMIT");
      return runId;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /** Prediksi terakhir (atau berdasarkan id) beserta daftar stok minimum per SKU dari products. */
  async findRun(runId) {
    const runRes = await this._pool.query(
      runId
        ? "SELECT * FROM forecasts WHERE id = $1"
        : "SELECT * FROM forecasts ORDER BY generated_at DESC LIMIT 1",
      runId ? [runId] : []
    );
    if (!runRes.rows.length) return null;
    const run = runRes.rows[0];

    // Status & jumlah pesan dihitung dari stok TERKINI, jadi tetap benar setelah ada
    // penjualan / barang masuk sejak prediksi dibuat.
    const recsRes = await this._pool.query(
      `SELECT p.id AS product_id, p.sku_code, p.full_name, p.category, p.school_level, p.size, p.unit,
              p.current_stock, p.min_stock, p.order_up_to,
              ${statusSql("p")} AS status,
              ${restockQtySql("p")} AS recommended_order_qty
       FROM products p`
    );

    const rank = { KRITIS: 0, MENIPIS: 1, AMAN: 2 };
    const recommendations = recsRes.rows.sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        b.recommended_order_qty - a.recommended_order_qty ||
        a.sku_code.localeCompare(b.sku_code)
    );

    return { run, forecasts: Array.isArray(run.weeks) ? run.weeks : [], recommendations };
  }

  /** Ramalan mingguan dari prediksi-prediksi terakhir, dibuka per minggu (dipakai chatbot). */
  async findAllForecasts({ limit = 20 }) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const result = await this._pool.query(
      `SELECT w.week_start, w.week_end, w.season_phase,
              w.predicted_units, w.predicted_transactions, w.predicted_revenue,
              f.id AS run_id, f.generated_at, f.models ->> 'units_umum' AS model_info
       FROM forecasts f
       CROSS JOIN LATERAL jsonb_to_recordset(f.weeks) AS w(
         week_start text, week_end text, season_phase text,
         predicted_units int, predicted_transactions int, predicted_revenue bigint
       )
       ORDER BY f.generated_at DESC, w.week_start ASC
       LIMIT $1`,
      [safeLimit]
    );
    return result.rows;
  }

  async getDashboardInsights({ startDate, endDate, schoolLevel }) {
    const trxConditions = [];
    const trxValues = [];
    if (startDate) {
      trxValues.push(startDate);
      trxConditions.push(`t.transaction_date >= $${trxValues.length}`);
    }
    if (endDate) {
      trxValues.push(endDate);
      trxConditions.push(`t.transaction_date <= $${trxValues.length}`);
    }
    const trxWhere = trxConditions.length ? `WHERE ${trxConditions.join(" AND ")}` : "";

    const itemConditions = [...trxConditions];
    const itemValues = [...trxValues];
    if (schoolLevel) {
      itemValues.push(`%${schoolLevel}%`);
      itemConditions.push(`ti.school_level ILIKE $${itemValues.length}`);
    }
    const itemWhere = itemConditions.length ? `WHERE ${itemConditions.join(" AND ")}` : "";

    const [topItemsRes, monthlyTrendRes, summaryRes, paymentMixRes, customerMixRes] = await Promise.all([
      this._pool.query(
        `SELECT ti.sku_code, ti.item_name, ti.category, ti.school_level,
                SUM(ti.quantity)::int AS total_sold
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
         ${itemWhere}
         GROUP BY ti.sku_code, ti.item_name, ti.category, ti.school_level
         ORDER BY total_sold DESC
         LIMIT 10`,
        itemValues
      ),
      this._pool.query(
        `SELECT TO_CHAR(t.transaction_date, 'YYYY-MM') AS month,
                COUNT(*)::int AS total_transactions,
                COALESCE(SUM(t.total_qty), 0)::int AS total_units,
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
           (SELECT COUNT(*)::int FROM products WHERE current_stock <= (min_stock / 2)) AS kritis_count,
           (SELECT COUNT(*)::int FROM products WHERE current_stock > (min_stock / 2) AND current_stock <= min_stock) AS menipis_count,
           (SELECT COUNT(*)::int FROM transactions) AS total_transactions,
           (SELECT COALESCE(SUM(total_amount), 0)::bigint FROM transactions) AS total_revenue,
           (SELECT MAX(generated_at) FROM forecasts) AS last_forecast_at`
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
      this._pool.query(
        `SELECT CASE WHEN t.customer_code = 'UMUM' THEN 'UMUM' ELSE 'MITRA' END AS customer_type,
                COUNT(*)::int AS total_transactions,
                COALESCE(SUM(t.total_qty), 0)::int AS total_units,
                COALESCE(SUM(t.total_amount), 0)::bigint AS total_revenue
         FROM transactions t
         ${trxWhere}
         GROUP BY 1
         ORDER BY 1`,
        trxValues
      ),
    ]);

    return {
      summary: summaryRes.rows[0],
      topProducts: topItemsRes.rows,
      monthlyTrend: monthlyTrendRes.rows,
      paymentMethods: paymentMixRes.rows,
      customerTypes: customerMixRes.rows,
    };
  }

  async getStockContext() {
    const res = await this._pool.query(
      `SELECT sku_code, full_name, category, school_level, size, unit,
              current_stock, min_stock, order_up_to, retail_price, wholesale_price, min_wholesale_qty,
              ${STOCK_STATUS_COLUMNS}
       FROM products
       ORDER BY
         CASE
           WHEN current_stock <= (min_stock / 2) THEN 1
           WHEN current_stock <= min_stock THEN 2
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
