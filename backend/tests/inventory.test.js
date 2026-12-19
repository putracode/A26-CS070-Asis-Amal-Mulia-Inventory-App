import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import app from "../src/server/index.js";
import pool from "../src/config/database.js";
import { computeStatus, computeRestockQty } from "../src/utils/stock-status.js";
import { priceForLine } from "../src/services/transactions/repositories/transaction-repository.js";

describe("Aturan stok & harga (tanpa database)", () => {
  it("status stok mengikuti stok minimum dari model", () => {
    expect(computeStatus(0, 1)).toBe("KRITIS");
    expect(computeStatus(1, 1)).toBe("MENIPIS");
    expect(computeStatus(2, 1)).toBe("AMAN");
    expect(computeStatus(3, 6)).toBe("KRITIS");
    expect(computeStatus(5, 6)).toBe("MENIPIS");
    expect(computeRestockQty(1, 1, 4)).toBe(3);
    expect(computeRestockQty(5, 1, 4)).toBe(0);
  });

  it("harga grosir otomatis bila qty >= min_wholesale_qty", () => {
    const product = { retail_price: 70000, wholesale_price: 65000, min_wholesale_qty: 11 };
    expect(priceForLine(product, 10)).toEqual({ priceType: "RETAIL", unitPrice: 70000 });
    expect(priceForLine(product, 11)).toEqual({ priceType: "WHOLESALE", unitPrice: 65000 });
  });
});

describe("Asis Amal Mulia Inventory API", () => {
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

  const auth = (req) => req.set("Authorization", `Bearer ${accessToken}`);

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

  const baseProduct = (sku) => ({
    sku_code: sku,
    category: "Atasan Pendek",
    variant_name: "SD",
    school_level: "SD",
    size: "M",
    unit: "pcs",
    current_stock: 30,
    retail_price: 70000,
    wholesale_price: 65000,
    min_wholesale_qty: 11,
  });

  it("POST /products rejects wholesale price above retail price", async () => {
    const res = await auth(request(app).post("/products")).send({
      ...baseProduct(`SKU-TEST-BAD-${Date.now()}`),
      wholesale_price: 80000,
    });
    expect(res.status).toBe(400);
  });

  it("POST /products creates a product with default stock policy and GET /products finds it", async () => {
    const uniqueSku = `SKU-TEST-${Date.now()}`;
    const createRes = await auth(request(app).post("/products")).send({
      ...baseProduct(uniqueSku),
      min_stock_threshold: 99, // field lama: diabaikan, stok minimum dihitung model
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.min_stock).toBe(1);
    expect(createRes.body.data.alert_status).toBe("AMAN");
    expect(createRes.body.data).not.toHaveProperty("min_stock_threshold");
    createdProductId = createRes.body.data.id;

    const listRes = await auth(request(app).get(`/products?search=${uniqueSku}`));
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((p) => p.id === createdProductId)).toBe(true);
  });

  it("POST /stock-movements rejects quantity <= 0", async () => {
    const res = await auth(request(app).post("/stock-movements")).send({
      productId: createdProductId,
      movementType: "IN",
      quantity: 0,
    });
    expect(res.status).toBe(400);
  });

  it("POST /stock-movements adds stock and records stock_before/stock_after", async () => {
    const res = await auth(request(app).post("/stock-movements")).send({
      productId: createdProductId,
      movementType: "IN",
      quantity: 20,
      notes: "Uji tambah stok",
    });

    expect(res.status).toBe(201);
    expect(res.body.data.movement.stock_before).toBe(30);
    expect(res.body.data.movement.stock_after).toBe(50);
    expect(res.body.data.product.alert_status).toBe("AMAN");
  });

  it("POST /transactions rejects quantity exceeding stock", async () => {
    const res = await auth(request(app).post("/transactions")).send({
      paymentMethod: "Transfer",
      items: [{ productId: createdProductId, quantity: 999 }],
    });
    expect(res.status).toBe(400);
  });

  it("POST /transactions rejects invalid customer code", async () => {
    const res = await auth(request(app).post("/transactions")).send({
      customerCode: "bukan kode",
      items: [{ productId: createdProductId, quantity: 1 }],
    });
    expect(res.status).toBe(400);
  });

  it("POST /transactions uses retail price below min_wholesale_qty", async () => {
    const res = await auth(request(app).post("/transactions")).send({
      paymentMethod: "Tunai",
      items: [{ productId: createdProductId, quantity: 5, unitPrice: 1 }], // unitPrice dari klien diabaikan
    });

    expect(res.status).toBe(201);
    expect(res.body.data.transaction.customer_code).toBe("UMUM");
    expect(res.body.data.transaction.total_qty).toBe(5);
    expect(Number(res.body.data.transaction.total_amount)).toBe(350000);
    expect(res.body.data.items[0].price_type).toBe("RETAIL");
    expect(res.body.data.lowStockAlerts.length).toBe(0);
  });

  it("POST /transactions applies wholesale price automatically and raises stock alert", async () => {
    const res = await auth(request(app).post("/transactions")).send({
      customerCode: "SD-01",
      paymentMethod: "Transfer",
      items: [{ productId: createdProductId, quantity: 44 }],
    });

    expect(res.status).toBe(201);
    expect(res.body.data.transaction.customer_code).toBe("SD-01");
    expect(res.body.data.items[0].price_type).toBe("WHOLESALE");
    expect(res.body.data.items[0].unit_price).toBe(65000);
    expect(Number(res.body.data.transaction.total_amount)).toBe(44 * 65000);
    expect(res.body.data.lowStockAlerts.length).toBe(1);
    expect(res.body.data.lowStockAlerts[0].current_stock).toBe(1);
    expect(res.body.data.lowStockAlerts[0].alert_status).toBe("MENIPIS");
  });

  it("GET /transactions filters partner (mitra) transactions", async () => {
    const res = await auth(request(app).get("/transactions?customerType=mitra&limit=5"));
    expect(res.status).toBe(200);
    expect(res.body.data.every((t) => t.customer_code !== "UMUM")).toBe(true);
  });

  it("GET /transactions meta splits totalItems per product unit", async () => {
    const res = await auth(request(app).get("/transactions?limit=1"));
    expect(res.status).toBe(200);
    const { totalItems, itemsByUnit } = res.body.meta;
    // Earlier tests sold 5 + 44 of the test product, which is sold per piece.
    expect(itemsByUnit.pcs).toBeGreaterThanOrEqual(49);
    // totalItems mixes pieces and packs; the split must add up to it.
    const sum = Object.values(itemsByUnit).reduce((s, n) => s + n, 0);
    expect(sum).toBe(totalItems);
  });

  it("GET /forecasts, /forecasts/latest and /insights respond", async () => {
    const [fcstRes, latestRes, insRes] = await Promise.all([
      auth(request(app).get("/forecasts")),
      auth(request(app).get("/forecasts/latest")),
      auth(request(app).get("/insights")),
    ]);

    expect(fcstRes.status).toBe(200);
    expect(Array.isArray(fcstRes.body.data)).toBe(true);
    expect(latestRes.status).toBe(200);
    expect(insRes.status).toBe(200);
    expect(insRes.body.data.summary.total_skus).toBeGreaterThanOrEqual(401);
  });

  it("GET /chatbot/health returns status and POST /chatbot validates payload", async () => {
    const [healthRes, invalidRes] = await Promise.all([
      auth(request(app).get("/chatbot/health")),
      auth(request(app).post("/chatbot")).send({ question: "" }),
    ]);

    expect(healthRes.status).toBe(200);
    expect(typeof healthRes.body.data.online).toBe("boolean");
    expect(invalidRes.status).toBe(400);
  });

  it("POST /users, PUT /users/:id, and DELETE /users/:id manage user accounts", async () => {
    const email = `staff-test-${Date.now()}@amalmulia.id`;
    const created = await auth(request(app).post("/users")).send({
      fullname: "Staf Uji",
      email,
      password: "password123",
      role: "staff",
    });
    expect(created.status).toBe(201);
    const userId = created.body.data.id;

    const updated = await auth(request(app).put(`/users/${userId}`)).send({
      fullname: "Staf Uji Diperbarui",
      role: "owner",
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.fullname).toBe("Staf Uji Diperbarui");
    expect(updated.body.data.role).toBe("owner");

    const deleted = await auth(request(app).delete(`/users/${userId}`));
    expect(deleted.status).toBe(200);
  });

  it("POST /chatbot/public validates payload without requiring auth token", async () => {
    const invalid = await request(app).post("/chatbot/public").send({ question: "" });
    expect(invalid.status).toBe(400);
  });
});
