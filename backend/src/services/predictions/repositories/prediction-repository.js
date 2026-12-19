import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import {
  STOCK_STATUS_COLUMNS,
  computeStatus,
  isStatusWorse,
  restockQtySql,
  statusSql,
} from "../../../utils/stock-status.js";
import {
  buildDsRiskPredictionPayload,
  loadDsRiskPredictionsRaw,
} from "../utils/ds-risk-predictions.js";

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
      const productIds = [...new Set(recs.map((r) => r.product_id))];
      const beforeById = new Map();
      let stockChanges = [];

      if (productIds.length) {
        const beforeRes = await client.query(
          "SELECT id, current_stock, min_stock FROM products WHERE id = ANY($1::text[])",
          [productIds]
        );
        for (const row of beforeRes.rows) beforeById.set(row.id, row);
      }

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

      if (productIds.length) {
        const afterRes = await client.query(
          `SELECT id, sku_code, full_name, size, unit, current_stock, min_stock, order_up_to,
                  ${STOCK_STATUS_COLUMNS}
           FROM products WHERE id = ANY($1::text[])`,
          [productIds]
        );
        stockChanges = afterRes.rows
          .map((row) => {
            const before = beforeById.get(row.id);
            if (!before) return null;
            const previousStatus = computeStatus(before.current_stock, before.min_stock);
            const nextStatus = row.alert_status ?? computeStatus(row.current_stock, row.min_stock);
            if (!isStatusWorse(previousStatus, nextStatus)) return null;
            return { ...row, previous_status: previousStatus };
          })
          .filter(Boolean);
      }

      await client.query("COMMIT");
      return { runId, stockChanges };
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
                COALESCE(MAX(p.unit), 'pcs') AS unit,
                SUM(ti.quantity)::int AS total_sold
         FROM transaction_items ti
         JOIN transactions t ON t.id = ti.transaction_id
         LEFT JOIN products p ON p.id = ti.product_id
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

  /**
   * Agregat untuk AI Smart Insight (POST /insight/summary) pada periode [start, end] dan
   * periode pembanding [prevStart, prevEnd]. Filter jenjang berlaku untuk semua angka berbasis item.
   * Lihat docs/api-contract.md bagian Smart Insight.
   */
  async getSmartInsightInputs({ start, end, prevStart, prevEnd, schoolLevel }) {
    const level = schoolLevel ? `%${schoolLevel}%` : null;
    // $1..$4 = periode; $5 = filter jenjang (NULL = semua).
    const params = [start, end, prevStart, prevEnd, level];
    const levelCond = "($5::text IS NULL OR ti.school_level ILIKE $5)";
    const inCur = "t.transaction_date BETWEEN $1::date AND $2::date";
    const inPrev = "t.transaction_date BETWEEN $3::date AND $4::date";
    const itemsJoin = `FROM transaction_items ti JOIN transactions t ON t.id = ti.transaction_id`;
    // Kueri yang hanya memakai periode ini: $1 start, $2 end, $3 jenjang (Postgres menolak parameter tak terpakai).
    const curParams = [start, end, level];
    const curLevelCond = "($3::text IS NULL OR ti.school_level ILIKE $3)";

    const [totalsRes, monthlyRes, topRes, levelRes, paymentRes, stockRes, runRes, customerRes] = await Promise.all([
      this._pool.query(
        `SELECT
           COALESCE(SUM(ti.subtotal) FILTER (WHERE ${inCur}), 0)::float AS cur_revenue,
           COUNT(DISTINCT t.id) FILTER (WHERE ${inCur})::int AS cur_transactions,
           COALESCE(SUM(ti.quantity) FILTER (WHERE ${inCur}), 0)::float AS cur_qty,
           COALESCE(SUM(ti.subtotal) FILTER (WHERE ${inPrev}), 0)::float AS prev_revenue,
           COUNT(DISTINCT t.id) FILTER (WHERE ${inPrev})::int AS prev_transactions,
           COALESCE(SUM(ti.quantity) FILTER (WHERE ${inPrev}), 0)::float AS prev_qty
         ${itemsJoin}
         WHERE t.transaction_date BETWEEN $3::date AND $2::date AND ${levelCond}`,
        params
      ),
      this._pool.query(
        `SELECT to_char(t.transaction_date, 'YYYY-MM') AS month,
                COUNT(DISTINCT t.id)::int AS total_transactions,
                COALESCE(SUM(ti.quantity), 0)::float AS total_units,
                COALESCE(SUM(ti.subtotal), 0)::float AS total_revenue
         ${itemsJoin}
         WHERE ${inCur} AND ${curLevelCond}
         GROUP BY 1 ORDER BY 1`,
        curParams
      ),
      this._pool.query(
        `SELECT ti.sku_code, MAX(ti.item_name) AS item_name, MAX(ti.category) AS category,
                MAX(ti.school_level) AS school_level,
                COALESCE(MAX(p.unit), 'pcs') AS unit,
                COALESCE(SUM(ti.quantity) FILTER (WHERE ${inCur}), 0)::float AS total_sold,
                COALESCE(SUM(ti.quantity) FILTER (WHERE ${inPrev}), 0)::float AS previous_sold
         ${itemsJoin}
         LEFT JOIN products p ON p.id = ti.product_id
         WHERE t.transaction_date BETWEEN $3::date AND $2::date AND ${levelCond}
         GROUP BY ti.sku_code
         ORDER BY total_sold DESC
         LIMIT 10`,
        params
      ),
      this._pool.query(
        `SELECT ti.school_level,
                COALESCE(SUM(ti.quantity) FILTER (WHERE ${inCur}), 0)::float AS qty,
                COALESCE(SUM(ti.quantity) FILTER (WHERE ${inPrev}), 0)::float AS previous_qty
         ${itemsJoin}
         WHERE t.transaction_date BETWEEN $3::date AND $2::date AND ${levelCond}
         GROUP BY 1 ORDER BY qty DESC`,
        params
      ),
      this._pool.query(
        `SELECT t.payment_method,
                COUNT(DISTINCT t.id) FILTER (WHERE ${inCur})::int AS total_transactions,
                COUNT(DISTINCT t.id) FILTER (WHERE ${inPrev})::int AS previous_transactions
         ${itemsJoin}
         WHERE t.transaction_date BETWEEN $3::date AND $2::date AND ${levelCond}
         GROUP BY 1 ORDER BY total_transactions DESC`,
        params
      ),
      // Penjualan per SKU: hanya pembeli umum (sama dengan dasar stok minimum forecasting).
      this._pool.query(
        `WITH sold AS (
           SELECT ti.sku_code,
                  COALESCE(SUM(ti.quantity) FILTER (WHERE ${inCur} AND t.customer_code = 'UMUM'), 0)::float AS sold_in_period,
                  to_char(MAX(t.transaction_date), 'YYYY-MM-DD') AS last_sold_date
           ${itemsJoin}
           WHERE t.transaction_date <= $2::date
           GROUP BY ti.sku_code
         )
         SELECT p.id AS product_id, p.sku_code, p.full_name, p.category, p.school_level, p.size, p.unit,
                p.current_stock::float AS current_stock, p.min_stock::float AS min_stock,
                p.order_up_to::float AS order_up_to,
                COALESCE(s.sold_in_period, 0) AS sold_in_period, s.last_sold_date
         FROM products p
         LEFT JOIN sold s ON s.sku_code = p.sku_code
         WHERE ($3::text IS NULL OR p.school_level ILIKE $3)`,
        curParams
      ),
      this._pool.query(
        `SELECT to_char(start_date, 'YYYY-MM-DD') AS start_date,
                to_char(data_until, 'YYYY-MM-DD') AS data_until, weeks
         FROM forecasts ORDER BY generated_at DESC LIMIT 1`
      ),
      // Komposisi pembeli: sama dengan donut di Dasbor (tingkat nota, tanpa filter jenjang).
      this._pool.query(
        `SELECT CASE WHEN t.customer_code = 'UMUM' THEN 'UMUM' ELSE 'MITRA' END AS customer_type,
                COALESCE(SUM(t.total_qty) FILTER (WHERE ${inCur}), 0)::float AS total_units,
                COUNT(*) FILTER (WHERE ${inCur})::int AS total_transactions,
                COALESCE(SUM(t.total_qty) FILTER (WHERE ${inPrev}), 0)::float AS previous_units
         FROM transactions t
         WHERE t.transaction_date BETWEEN $3::date AND $2::date
         GROUP BY 1`,
        [start, end, prevStart, prevEnd]
      ),
    ]);

    const totals = totalsRes.rows[0] || {};
    const run = runRes.rows[0];
    // Hanya minggu yang belum lewat: ramalan lama tidak relevan untuk "ke depan".
    const weeks = (Array.isArray(run?.weeks) ? run.weeks : []).filter(
      (w) => String(w.week_end || w.week_start) >= end
    );

    return {
      current: {
        revenue: totals.cur_revenue || 0,
        transactions: totals.cur_transactions || 0,
        qty: totals.cur_qty || 0,
      },
      previous: {
        revenue: totals.prev_revenue || 0,
        transactions: totals.prev_transactions || 0,
        qty: totals.prev_qty || 0,
      },
      monthly_trend: monthlyRes.rows,
      top_products: topRes.rows.filter((r) => r.total_sold > 0),
      level_share: levelRes.rows,
      payment_methods: paymentRes.rows,
      customer_mix: customerRes.rows,
      stock: stockRes.rows.map((r) => ({ ...r, unit: r.unit || "pcs" })),
      // Ramalan berlaku untuk seluruh toko, jadi tidak dikirim saat filter jenjang aktif.
      forecast:
        weeks.length && !schoolLevel ? { start_date: run.start_date, data_until: run.data_until, weeks } : null,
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

  async getDsRiskPredictions({
    schoolLevel,
    riskLevel,
    limit,
    topLimit = 12,
    includePredictions = false,
  } = {}) {
    const raw = await loadDsRiskPredictionsRaw();
    if (!raw) {
      return null;
    }

    const [productsRes, forecastExistsRes] = await Promise.all([
      this._pool.query(
        `SELECT sku_code, current_stock, min_stock, unit, full_name, school_level, category, size
         FROM products`
      ),
      this._pool.query(`SELECT EXISTS (SELECT 1 FROM forecasts) AS has_forecast_run`),
    ]);
    const hasForecastRun = Boolean(forecastExistsRes.rows?.[0]?.has_forecast_run);

    return buildDsRiskPredictionPayload(raw, productsRes.rows, {
      schoolLevel,
      riskLevel,
      limit,
      topLimit,
      includePredictions,
      hasForecastRun,
    });
  }
}

export default new PredictionRepository();
