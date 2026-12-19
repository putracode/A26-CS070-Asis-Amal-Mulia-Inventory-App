import pool from "../../../config/database.js";
import { nanoid } from "nanoid";
import NotFoundError from "../../../exceptions/not-found-error.js";
import InvariantError from "../../../exceptions/invariant-error.js";
import { STOCK_STATUS_COLUMNS, STATUS_FILTER_SQL } from "../../../utils/stock-status.js";
import {
  indexProductInSearch,
  removeProductFromSearch,
  searchProductIds,
} from "../search/product-search.js";

const EDITABLE_FIELDS = [
  "sku_code",
  "category",
  "variant_name",
  "full_name",
  "school_level",
  "size",
  "unit",
  "retail_price",
  "wholesale_price",
  "min_wholesale_qty",
];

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
    retail_price,
    wholesale_price,
    min_wholesale_qty = 11,
  }) {
    const id = `prod-${nanoid(16)}`;
    const computedFullName = full_name || `${category} - ${variant_name} (Uk. ${size})`;
    const query = {
      text: `INSERT INTO products (
               id, sku_code, category, variant_name, full_name,
               school_level, size, unit, current_stock,
               retail_price, wholesale_price, min_wholesale_qty
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
             RETURNING *, ${STOCK_STATUS_COLUMNS}`,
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
        retail_price,
        wholesale_price,
        min_wholesale_qty,
      ],
    };

    const result = await this._pool.query(query);
    const product = result.rows[0];
    await indexProductInSearch(product);
    return product;
  }

  async findAll({ search, category, school_level, size, alert_status, lowStockOnly, limit = 100, offset = 0 }) {
    const conditions = [];
    const values = [];

    if (search) {
      // Elasticsearch narrows down IDs; PostgreSQL hydrates full rows and live stock status.
      const matchedIds = await searchProductIds(search, 500);
      if (matchedIds !== null) {
        if (!matchedIds.length) return [];
        values.push(matchedIds);
        conditions.push(`id = ANY($${values.length}::text[])`);
      } else {
        values.push(`%${search}%`);
        conditions.push(
          `(full_name ILIKE $${values.length} OR sku_code ILIKE $${values.length} OR variant_name ILIKE $${values.length})`
        );
      }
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
      conditions.push(`(${STATUS_FILTER_SQL.LOW})`);
    }
    if (alert_status) {
      const filter = STATUS_FILTER_SQL[String(alert_status).toUpperCase()];
      if (filter && filter !== STATUS_FILTER_SQL.LOW) conditions.push(`(${filter})`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    values.push(safeLimit, safeOffset);

    const query = {
      text: `SELECT *, ${STOCK_STATUS_COLUMNS}
             FROM products
             ${whereClause}
             ORDER BY sku_code ASC
             LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    };

    const result = await this._pool.query(query);
    return result.rows;
  }

  /** Fast relevance-ordered search for the header picker; ES IDs hydrate from live product rows. */
  async search(query, { limit = 6 } = {}) {
    const term = String(query ?? "").trim();
    const safeLimit = Math.min(Math.max(Number(limit) || 6, 1), 50);
    if (!term) return { products: [], engine: "postgresql" };

    const matchedIds = await searchProductIds(term, safeLimit);
    let ids;
    let engine = "postgresql";

    if (matchedIds !== null) {
      ids = matchedIds;
      engine = "elasticsearch";
    } else {
      const result = await this._pool.query({
        text: `SELECT id FROM products
               WHERE full_name ILIKE $1 OR sku_code ILIKE $1 OR variant_name ILIKE $1
               ORDER BY sku_code ASC
               LIMIT $2`,
        values: [`%${term}%`, safeLimit],
      });
      ids = result.rows.map((row) => row.id);
    }

    if (!ids.length) return { products: [], engine };

    const result = await this._pool.query({
      text: `SELECT *, ${STOCK_STATUS_COLUMNS} FROM products WHERE id = ANY($1::text[])`,
      values: [ids],
    });
    const byId = new Map(result.rows.map((row) => [row.id, row]));
    return { products: ids.map((id) => byId.get(id)).filter(Boolean), engine };
  }

  async findById(id) {
    const result = await this._pool.query(
      `SELECT *, ${STOCK_STATUS_COLUMNS} FROM products WHERE id = $1`,
      [id]
    );
    if (!result.rows.length) {
      throw new NotFoundError("Produk tidak ditemukan");
    }
    return result.rows[0];
  }

  async update(id, payload) {
    const existing = await this.findById(id);

    const retail = payload.retail_price ?? existing.retail_price;
    const wholesale = payload.wholesale_price ?? existing.wholesale_price;
    if (wholesale > retail) {
      throw new InvariantError("Harga grosir tidak boleh lebih tinggi dari harga eceran");
    }

    const fields = [];
    const values = [];
    for (const key of EDITABLE_FIELDS) {
      if (payload[key] !== undefined) {
        values.push(payload[key]);
        fields.push(`${key} = $${values.length}`);
      }
    }

    if (!fields.length) {
      return existing;
    }

    values.push(id);
    const query = {
      text: `UPDATE products
             SET ${fields.join(", ")}, updated_at = current_timestamp
             WHERE id = $${values.length}
             RETURNING *, ${STOCK_STATUS_COLUMNS}`,
      values,
    };

    const result = await this._pool.query(query);
    const product = result.rows[0];
    await indexProductInSearch(product);
    return product;
  }

  async deleteById(id) {
    const result = await this._pool.query(
      "DELETE FROM products WHERE id = $1 RETURNING id",
      [id]
    );
    if (!result.rows.length) {
      throw new NotFoundError("Produk tidak ditemukan");
    }
    await removeProductFromSearch(result.rows[0].id);
    return result.rows[0];
  }
}

export default new ProductRepository();
