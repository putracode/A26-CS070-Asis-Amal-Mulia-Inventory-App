import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import app from "../src/server/index.js";
import pool from "../src/config/database.js";

describe("Asis Amal Mulia Inventory API (DS Schema)", () => {
  let accessToken = "";
  let createdProductId = "";

  beforeAll(async () => {
    const res = await request(app).post("/authentications").send({
      email: process.env.ADMIN_EMAIL || "owner@asisamalmulia.com",
      password: process.env.ADMIN_PASSWORD || "password",
    });
    accessToken = res.body?.data?.accessToken || "";
  });

  afterAll(async () => {
    if (createdProductId) {
      await pool.query(
        "DELETE FROM transactions WHERE id IN (SELECT transaction_id FROM transaction_items WHERE product_id = $1)",
        [createdProductId]
      );
      await pool.query("DELETE FROM products WHERE id = $1", [createdProductId]);
    }
    await pool.end();
  });

  it("GET /health returns 200", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });

  it("GET /products without token returns 401", async () => {
    const res = await request(app).get("/products");
    expect(res.status).toBe(401);
  });

  it("POST /authentications with wrong password returns 401", async () => {
    const res = await request(app).post("/authentications").send({
      email: process.env.ADMIN_EMAIL || "owner@asisamalmulia.com",
      password: "wrong-password-123",
    });
    expect(res.status).toBe(401);
  });

  it("POST /products creates a product and GET /products finds it", async () => {
    const uniqueSku = `SKU-TEST-${Date.now()}`;
    const createRes = await request(app)
      .post("/products")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        sku_code: uniqueSku,
        category: "Atasan Pendek",
        variant_name: "SD",
        school_level: "SD",
        size: "M",
        unit: "pcs",
        current_stock: 10,
        min_stock_threshold: 15,
        wholesale_price: 65000,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.alert_status).toBe("MENIPIS");
    createdProductId = createRes.body.data.id;

    const listRes = await request(app)
      .get(`/products?search=${uniqueSku}`)
      .set("Authorization", `Bearer ${accessToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((p) => p.id === createdProductId)).toBe(true);
  });

  it("POST /stock-movements rejects quantity <= 0", async () => {
    const res = await request(app)
      .post("/stock-movements")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        productId: createdProductId,
        movementType: "IN",
        quantity: 0,
      });

    expect(res.status).toBe(400);
  });

  it("POST /stock-movements adds stock and records stock_before/stock_after", async () => {
    const res = await request(app)
      .post("/stock-movements")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        productId: createdProductId,
        movementType: "IN",
        quantity: 20,
        notes: "Uji tambah stok",
      });

    expect(res.status).toBe(201);
    expect(res.body.data.movement.stock_before).toBe(10);
    expect(res.body.data.movement.stock_after).toBe(30);
    expect(res.body.data.product.alert_status).toBe("AMAN");
  });

  it("POST /transactions rejects quantity exceeding stock", async () => {
    const res = await request(app)
      .post("/transactions")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        channel: "whatsapp",
        paymentMethod: "Transfer",
        items: [{ productId: createdProductId, quantity: 999 }],
      });

    expect(res.status).toBe(400);
  });

  it("POST /transactions deducts stock and triggers KRITIS alert", async () => {
    const res = await request(app)
      .post("/transactions")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        channel: "whatsapp",
        paymentMethod: "Transfer",
        items: [{ productId: createdProductId, quantity: 26 }],
      });

    expect(res.status).toBe(201);
    expect(Number(res.body.data.transaction.total_amount)).toBe(1690000);
    expect(res.body.data.lowStockAlerts.length).toBe(1);
    expect(res.body.data.lowStockAlerts[0].current_stock).toBe(4);
    expect(res.body.data.lowStockAlerts[0].alert_status).toBe("KRITIS");
  });

  it("GET /forecasts and GET /insights return real seeded data", async () => {
    const [fcstRes, insRes] = await Promise.all([
      request(app).get("/forecasts").set("Authorization", `Bearer ${accessToken}`),
      request(app).get("/insights").set("Authorization", `Bearer ${accessToken}`),
    ]);

    expect(fcstRes.status).toBe(200);
    expect(Array.isArray(fcstRes.body.data)).toBe(true);
    expect(insRes.status).toBe(200);
    expect(insRes.body.data.summary.total_skus).toBeGreaterThanOrEqual(401);
  });

  it("GET /chatbot/health returns status and POST /chatbot validates payload", async () => {
    const [healthRes, invalidRes] = await Promise.all([
      request(app).get("/chatbot/health").set("Authorization", `Bearer ${accessToken}`),
      request(app)
        .post("/chatbot")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ question: "" }),
    ]);

    expect(healthRes.status).toBe(200);
    expect(typeof healthRes.body.data.online).toBe("boolean");
    expect(invalidRes.status).toBe(400);
  });
});
