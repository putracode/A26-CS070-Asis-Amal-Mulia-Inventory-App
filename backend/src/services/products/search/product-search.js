import pool from "../../../config/database.js";
import { getElasticsearchClient } from "../../../config/elasticsearch.js";

export const PRODUCTS_INDEX = "asis-products";

const SEARCH_FIELDS = [
  "sku_code^5",
  "size^4",
  "full_name^3",
  "variant_name^2",
  "category",
  "school_level",
];

const state = {
  ready: false,
  engine: "postgresql",
  lastError: null,
};

export function getProductSearchState() {
  return { ...state };
}

function toDocument(product) {
  return {
    id: product.id,
    sku_code: product.sku_code,
    category: product.category,
    variant_name: product.variant_name,
    full_name: product.full_name,
    school_level: product.school_level,
    size: product.size,
  };
}

function indexDefinition() {
  const textField = {
    type: "text",
    analyzer: "product_ngram",
    search_analyzer: "standard",
  };
  return {
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
      analysis: {
        filter: {
          product_edge_ngram: { type: "edge_ngram", min_gram: 1, max_gram: 20 },
        },
        analyzer: {
          product_ngram: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase", "asciifolding", "product_edge_ngram"],
          },
        },
      },
    },
    mappings: {
      properties: {
        id: { type: "keyword" },
        sku_code: textField,
        category: textField,
        variant_name: textField,
        full_name: textField,
        school_level: textField,
        size: textField,
      },
    },
  };
}

/**
 * Builds (or rebuilds) the product index from PostgreSQL. Runs on backend
 * startup so the index is never stale after a migration or reseed.
 */
export async function initProductSearch() {
  const client = getElasticsearchClient();
  if (!client) {
    state.ready = false;
    state.engine = "postgresql";
    return false;
  }

  try {
    const exists = await client.indices.exists({ index: PRODUCTS_INDEX });
    if (exists) await client.indices.delete({ index: PRODUCTS_INDEX });
    await client.indices.create({ index: PRODUCTS_INDEX, ...indexDefinition() });

    const { rows } = await pool.query(
      "SELECT id, sku_code, category, variant_name, full_name, school_level, size FROM products ORDER BY sku_code"
    );
    if (rows.length) {
      const operations = rows.flatMap((product) => [
        { index: { _index: PRODUCTS_INDEX, _id: product.id } },
        toDocument(product),
      ]);
      const bulkResult = await client.bulk({ refresh: true, operations });
      if (bulkResult.errors) {
        throw new Error("Sebagian dokumen produk gagal diindeks");
      }
    }

    state.ready = true;
    state.engine = "elasticsearch";
    state.lastError = null;
    console.log(`[search] Elasticsearch siap — ${rows.length} produk terindeks di '${PRODUCTS_INDEX}'`);
    return true;
  } catch (error) {
    state.ready = false;
    state.engine = "postgresql";
    state.lastError = error.message;
    console.warn(`[search] Elasticsearch tidak tersedia, memakai pencarian PostgreSQL: ${error.message}`);
    return false;
  }
}

/**
 * Returns ordered product IDs matching the query, or null when Elasticsearch
 * is not configured/ready so callers can fall back to PostgreSQL.
 */
export async function searchProductIds(query, limit = 500) {
  const client = getElasticsearchClient();
  const term = String(query ?? "").trim();
  if (!client || !state.ready || !term) return null;

  try {
    const result = await client.search({
      index: PRODUCTS_INDEX,
      size: Math.min(Math.max(Number(limit) || 500, 1), 500),
      track_total_hits: false,
      _source: false,
      query: {
        multi_match: {
          query: term,
          type: "cross_fields",
          operator: "and",
          fields: SEARCH_FIELDS,
        },
      },
    });
    return result.hits.hits.map((hit) => hit._id).filter(Boolean);
  } catch (error) {
    state.lastError = error.message;
    console.warn(`[search] Query Elasticsearch gagal, fallback PostgreSQL: ${error.message}`);
    return null;
  }
}

export async function indexProductInSearch(product) {
  const client = getElasticsearchClient();
  if (!client || !state.ready || !product?.id) return false;
  try {
    await client.index({
      index: PRODUCTS_INDEX,
      id: product.id,
      document: toDocument(product),
      refresh: true,
    });
    return true;
  } catch (error) {
    state.lastError = error.message;
    console.warn(`[search] Gagal memperbarui indeks produk ${product.id}: ${error.message}`);
    return false;
  }
}

export async function removeProductFromSearch(productId) {
  const client = getElasticsearchClient();
  if (!client || !state.ready || !productId) return false;
  try {
    await client.delete({ index: PRODUCTS_INDEX, id: productId, refresh: true });
    return true;
  } catch (error) {
    if (error.meta?.statusCode === 404) return true;
    state.lastError = error.message;
    console.warn(`[search] Gagal menghapus indeks produk ${productId}: ${error.message}`);
    return false;
  }
}
