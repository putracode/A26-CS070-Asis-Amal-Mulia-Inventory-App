import { Client } from "@elastic/elasticsearch";

const url = process.env.ELASTICSEARCH_URL?.trim();
let client = null;

export const isElasticsearchConfigured = Boolean(url);

/** Shared Elasticsearch client; returns null when ELASTICSEARCH_URL is not set. */
export function getElasticsearchClient() {
  if (!url) return null;
  if (!client) {
    client = new Client({
      node: url,
      requestTimeout: 4000,
      maxRetries: 1,
      sniffOnStart: false,
    });
  }
  return client;
}
