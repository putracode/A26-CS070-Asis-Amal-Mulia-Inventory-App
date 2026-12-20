import "dotenv/config";
import fs from "fs";
import os from "os";
import path from "path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import app from "../src/server/index.js";
import pool from "../src/config/database.js";
import { computeStatus, computeRestockQty } from "../src/utils/stock-status.js";
import { priceForLine } from "../src/services/transactions/repositories/transaction-repository.js";
import {
  DS_RISK_ACTIONS,
  buildDsRiskPredictionPayload,
  computeDsRiskLevel,
  loadDsRiskPredictionsRaw,
} from "../src/services/predictions/utils/ds-risk-predictions.js";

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

  it("aturan risiko stok DS mengikuti rumus bersama secara konsisten", () => {
    // current_stock <= floor(min_stock / 2) => TINGGI meski peluang rendah
    expect(computeDsRiskLevel(2, 5, 0.05)).toBe("TINGGI");
    // current_stock <= min_stock && p >= 0.35 => TINGGI
    expect(computeDsRiskLevel(4, 4, 0.35)).toBe("TINGGI");
    expect(computeDsRiskLevel(4, 4, 0.34)).toBe("SEDANG");
    // p >= 0.65 && current_stock <= min_stock + 2 => TINGGI
    expect(computeDsRiskLevel(6, 4, 0.65)).toBe("TINGGI");
    expect(computeDsRiskLevel(7, 4, 0.65)).toBe("SEDANG");
    // current_stock <= min_stock || p >= 0.40 => SEDANG
    expect(computeDsRiskLevel(15, 4, 0.4)).toBe("SEDANG");
    // selain itu => RENDAH
    expect(computeDsRiskLevel(15, 4, 0.39)).toBe("RENDAH");
  });

  it("enrichment prediksi DS menggabungkan stok live DB, menjaga satuan bks/pcs, dan menyaring jenjang", () => {
    const rawFixture = {
      generated_at: "2026-12-07",
      horizon_weeks: 4,
      period_label: "7 Des 2026 – 3 Jan 2027",
      selected_model: "HistGradientBoosting",
      probability_threshold: 0.45,
      target_name: "prioritas_jahit_4m",
      target_definition: "Permintaan pembeli umum 4 minggu ke depan >= 2 unit",
      synthetic_notice: "Data simulasi terkalibrasi; konfirmasi stok fisik gudang.",
      metrics_holdout_2026: {
        f1: 0.78,
        precision: 0.76,
        recall: 0.8,
        pr_auc: 0.82,
        roc_auc: 0.89,
        baseline_no_fe_f1: 0.72,
        baseline_no_fe_pr_auc: 0.77,
        baseline_no_fe_roc_auc: 0.84,
        f1_gain_from_fe: 0.06,
        pr_auc_gain_from_fe: 0.05,
        roc_auc_gain_from_fe: 0.05,
      },
      model_comparison: [],
      limitations: ["Perlu konfirmasi stok fisik."],
      predictions: [
        {
          sku_code: "SKU-SD-1",
          full_name: "Atasan Pendek - SD (Uk. M)",
          category: "Atasan Pendek",
          school_level: "SD",
          size: "M",
          unit: "pcs",
          abc_class: "Cepat",
          current_stock: 20,
          min_stock: 4,
          demand_prob_4w: 0.55,
          predicted_high_demand_4w: true,
        },
        {
          sku_code: "SKU-PRAM-BKS",
          full_name: "Kaos Kaki - PRAMUKA SD (Uk. All Size)",
          category: "Kaos Kaki",
          school_level: "Pramuka / SD",
          size: "All Size",
          unit: "bks",
          abc_class: "Sedang",
          current_stock: 2,
          min_stock: 6,
          demand_prob_4w: 0.25,
          predicted_high_demand_4w: false,
        },
        {
          sku_code: "SKU-SMA-1",
          full_name: "Celana Panjang - SMA (Uk. L)",
          category: "Celana Panjang",
          school_level: "SMA",
          size: "L",
          unit: "pcs",
          abc_class: "Lambat",
          current_stock: 30,
          min_stock: 4,
          demand_prob_4w: 0.12,
          predicted_high_demand_4w: false,
        },
      ],
    };

    const liveRows = [
      {
        sku_code: "SKU-SD-1",
        current_stock: 3,
        min_stock: 4,
        unit: "pcs",
        full_name: "Atasan Pendek - SD (Uk. M)",
        school_level: "SD",
        category: "Atasan Pendek",
        size: "M",
      },
    ];

    const allPayload = buildDsRiskPredictionPayload(rawFixture, liveRows, {
      includePredictions: true,
    });
    expect(allPayload.summary_counts).toEqual({
      total_sku: 3,
      high_risk_count: 2,
      medium_risk_count: 0,
      low_risk_count: 1,
    });
    expect(allPayload.top_priority_skus[0].sku_code).toBe("SKU-SD-1");
    expect(allPayload.top_priority_skus[0].current_stock).toBe(3);
    expect(allPayload.top_priority_skus[0].risk_level).toBe("TINGGI");
    expect(allPayload.top_priority_skus[0].recommended_action).toBe(DS_RISK_ACTIONS.TINGGI);

    const bksRow = allPayload.predictions.find((r) => r.sku_code === "SKU-PRAM-BKS");
    expect(bksRow.unit).toBe("bks");
    expect(bksRow.risk_level).toBe("TINGGI");

    const sdOnly = buildDsRiskPredictionPayload(rawFixture, liveRows, {
      schoolLevel: "SD",
      riskLevel: "TINGGI",
      limit: 1,
      includePredictions: true,
    });
    expect(sdOnly.summary_counts.total_sku).toBe(2);
    expect(sdOnly.predictions).toHaveLength(1);
    expect(sdOnly.predictions[0].sku_code).toBe("SKU-SD-1");
  });

  it("loadDsRiskPredictionsRaw mengembalikan null dengan aman jika file tidak ada", async () => {
    const prev = process.env.DS_RISK_PREDICTIONS_PATH;
    process.env.DS_RISK_PREDICTIONS_PATH = path.join(os.tmpdir(), `missing-ds-${Date.now()}.json`);
    try {
      const result = await loadDsRiskPredictionsRaw();
      expect(result).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.DS_RISK_PREDICTIONS_PATH;
      else process.env.DS_RISK_PREDICTIONS_PATH = prev;
    }
  });

  it("GET /openapi.json mendokumentasikan POST /chatbot/public sebagai endpoint publik", async () => {
    const res = await request(app).get("/openapi.json");
    expect(res.status).toBe(200);
    const publicChatbotOp = res.body?.paths?.["/chatbot/public"]?.post;
    expect(publicChatbotOp).toBeDefined();
    expect(publicChatbotOp.security).toEqual([]);
    expect(res.body?.components?.schemas?.PublicChatbotRequest).toBeDefined();
    expect(res.body?.components?.schemas?.PublicChatbotHistoryItem).toBeDefined();
  });
});

describe("Asis Amal Mulia Inventory API", () => {
  let accessToken = "";
  let createdProductId = "";
  let createdProductSku = "";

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
    createdProductSku = uniqueSku;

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

  it("GET /ds-predictions without token returns 401", async () => {
    const res = await request(app).get("/ds-predictions");
    expect(res.status).toBe(401);
  });

  it("GET /ds-predictions & GET /insights handle missing DS file gracefully and enrich live stock dynamically", async () => {
    const prevOverride = process.env.DS_RISK_PREDICTIONS_PATH;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-risk-test-"));
    const fixturePath = path.join(tempDir, "ds_stockout_risk_predictions.json");

    try {
      // 1. Missing file fallback: never crashes /insights or /ds-predictions
      process.env.DS_RISK_PREDICTIONS_PATH = path.join(tempDir, "does-not-exist.json");
      const [missingDsRes, missingInsRes] = await Promise.all([
        auth(request(app).get("/ds-predictions")),
        auth(request(app).get("/insights")),
      ]);
      expect(missingDsRes.status).toBe(200);
      expect(missingDsRes.body.data).toBeNull();
      expect(missingInsRes.status).toBe(200);
      expect(missingInsRes.body.data.dsModelPrediction).toBeNull();

      // 2. Temporary fixture referencing our live DB test product (currently stock=1, min_stock=1)
      const fixtureData = {
        generated_at: "2026-12-07",
        horizon_weeks: 4,
        period_label: "7 Des 2026 – 3 Jan 2027",
        selected_model: "HistGradientBoosting",
        probability_threshold: 0.45,
        target_name: "prioritas_jahit_4m",
        target_definition: "Permintaan pembeli umum 4 minggu ke depan >= 2 unit",
        synthetic_notice:
          "Prediksi dilatih pada data transaksi simulasi terkalibrasi (2023–2025) dan diuji pada holdout 2026; tetap konfirmasi stok fisik gudang sebelum menjahit.",
        metrics_holdout_2026: {
          f1: 0.781,
          precision: 0.764,
          recall: 0.799,
          pr_auc: 0.823,
          roc_auc: 0.892,
          baseline_no_fe_f1: 0.721,
          baseline_no_fe_pr_auc: 0.774,
          baseline_no_fe_roc_auc: 0.845,
          f1_gain_from_fe: 0.06,
          pr_auc_gain_from_fe: 0.049,
          roc_auc_gain_from_fe: 0.047,
        },
        feature_engineering_summary: [
          {
            feature_group: "Musiman tahun ajaran",
            description: "Jarak menuju puncak Juli dan lag 52 minggu terhaluskan.",
          },
        ],
        model_comparison: [
          {
            model: "HistGradientBoosting",
            feature_set: "Baseline (Tanpa FE Musiman)",
            val_f1: 0.73,
            test_f1: 0.721,
            test_precision: 0.71,
            test_recall: 0.732,
            test_pr_auc: 0.774,
            test_roc_auc: 0.845,
          },
          {
            model: "HistGradientBoosting",
            feature_set: "Dengan Feature Engineering DS",
            val_f1: 0.79,
            test_f1: 0.781,
            test_precision: 0.764,
            test_recall: 0.799,
            test_pr_auc: 0.823,
            test_roc_auc: 0.892,
          },
        ],
        limitations: ["Data transaksi bersifat simulasi terkalibrasi."],
        summary_counts: {
          total_sku: 3,
          high_risk_count: 1,
          medium_risk_count: 1,
          low_risk_count: 1,
        },
        predictions: [
          {
            sku_code: createdProductSku,
            full_name: "Atasan Pendek - SD (Uk. M)",
            category: "Atasan Pendek",
            school_level: "SD",
            size: "M",
            unit: "pcs",
            abc_class: "Cepat",
            current_stock: 99,
            min_stock: 5,
            demand_prob_4w: 0.55,
            predicted_high_demand_4w: true,
            risk_level: "SEDANG",
            recommended_action: DS_RISK_ACTIONS.SEDANG,
          },
          {
            sku_code: "SKU-FIXTURE-SMP-BKS",
            full_name: "Kaos Kaki - SMP (Uk. All Size)",
            category: "Kaos Kaki",
            school_level: "SMP",
            size: "All Size",
            unit: "bks",
            abc_class: "Sedang",
            current_stock: 10,
            min_stock: 4,
            demand_prob_4w: 0.2,
            predicted_high_demand_4w: false,
            risk_level: "RENDAH",
            recommended_action: DS_RISK_ACTIONS.RENDAH,
          },
          {
            sku_code: "SKU-FIXTURE-PRAM-SD",
            full_name: "Topi Pramuka - SD (Uk. All Size)",
            category: "Topi",
            school_level: "Pramuka / SD",
            size: "All Size",
            unit: "pcs",
            abc_class: "Lambat",
            current_stock: 1,
            min_stock: 4,
            demand_prob_4w: 0.15,
            predicted_high_demand_4w: false,
            risk_level: "TINGGI",
            recommended_action: DS_RISK_ACTIONS.TINGGI,
          },
        ],
      };
      fs.writeFileSync(fixturePath, JSON.stringify(fixtureData, null, 2), "utf-8");
      process.env.DS_RISK_PREDICTIONS_PATH = fixturePath;

      // Live DB has current_stock=1 (and uninitialized min_stock=1 before forecast runs, so handoff min_stock=5 applies), demand_prob_4w=0.55 => TINGGI
      const [dsBefore, insSdRes] = await Promise.all([
        auth(request(app).get("/ds-predictions?schoolLevel=SD")),
        auth(request(app).get("/insights?schoolLevel=SD")),
      ]);

      expect(dsBefore.status).toBe(200);
      expect(dsBefore.body.data.summary_counts.total_sku).toBe(2);
      expect(dsBefore.body.data.summary_counts.high_risk_count).toBe(2);

      const testRowBefore = dsBefore.body.data.predictions.find((r) => r.sku_code === createdProductSku);
      expect(testRowBefore).toBeDefined();
      expect(testRowBefore.current_stock).toBe(1);
      expect(testRowBefore.min_stock).toBe(5);
      expect(testRowBefore.risk_level).toBe("TINGGI");
      expect(testRowBefore.recommended_action).toBe(DS_RISK_ACTIONS.TINGGI);

      expect(insSdRes.status).toBe(200);
      expect(insSdRes.body.data.dsModelPrediction.selected_model).toBe("HistGradientBoosting");
      expect(insSdRes.body.data.dsModelPrediction.summary_counts.total_sku).toBe(2);
      expect(insSdRes.body.data.dsModelPrediction.top_priority_skus.length).toBe(2);

      // Verify riskLevel and limit query parameters + unit=bks preservation
      const bksRes = await auth(request(app).get("/ds-predictions?schoolLevel=SMP&riskLevel=RENDAH&limit=1"));
      expect(bksRes.status).toBe(200);
      expect(bksRes.body.data.predictions).toHaveLength(1);
      expect(bksRes.body.data.predictions[0].unit).toBe("bks");

      // Add live stock (+20 -> current_stock=21, min_stock=1, p=0.55 => SEDANG)
      const addStockRes = await auth(request(app).post("/stock-movements")).send({
        productId: createdProductId,
        movementType: "IN",
        quantity: 20,
        notes: "Uji pembaruan risiko DS saat stok ditambah",
      });
      expect(addStockRes.status).toBe(201);

      const dsAfterAdd = await auth(request(app).get("/ds-predictions?schoolLevel=SD"));
      const testRowAfterAdd = dsAfterAdd.body.data.predictions.find((r) => r.sku_code === createdProductSku);
      expect(testRowAfterAdd.current_stock).toBe(21);
      expect(testRowAfterAdd.risk_level).toBe("SEDANG");
      expect(testRowAfterAdd.recommended_action).toBe(DS_RISK_ACTIONS.SEDANG);

      // Reduce live stock (-20 -> current_stock=1, min_stock=1, p=0.55 => TINGGI again)
      const reduceStockRes = await auth(request(app).post("/transactions")).send({
        paymentMethod: "Tunai",
        items: [{ productId: createdProductId, quantity: 20 }],
      });
      expect(reduceStockRes.status).toBe(201);

      const dsAfterReduce = await auth(request(app).get("/ds-predictions?schoolLevel=SD"));
      const testRowAfterReduce = dsAfterReduce.body.data.predictions.find((r) => r.sku_code === createdProductSku);
      expect(testRowAfterReduce.current_stock).toBe(1);
      expect(testRowAfterReduce.risk_level).toBe("TINGGI");
      expect(testRowAfterReduce.recommended_action).toBe(DS_RISK_ACTIONS.TINGGI);
    } finally {
      if (prevOverride === undefined) delete process.env.DS_RISK_PREDICTIONS_PATH;
      else process.env.DS_RISK_PREDICTIONS_PATH = prevOverride;
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("GET /ds-predictions & GET /insights serve real handoff artifact when present", async () => {
    const handoffPath = path.resolve(process.cwd(), "../data-science/handoff/ds_stockout_risk_predictions.json");
    if (!fs.existsSync(handoffPath)) {
      return;
    }

    const raw = JSON.parse(fs.readFileSync(handoffPath, "utf-8"));
    const [allRes, sdRes, insRes] = await Promise.all([
      auth(request(app).get("/ds-predictions")),
      auth(request(app).get("/ds-predictions?schoolLevel=SD&limit=10")),
      auth(request(app).get("/insights")),
    ]);

    expect(allRes.status).toBe(200);
    expect(allRes.body.data.summary_counts).toEqual(raw.summary_counts);
    expect(allRes.body.data.summary_counts.total_sku).toBe(401);
    expect(allRes.body.data.top_priority_skus.length).toBe(12);
    expect(allRes.body.data.model_comparison.length).toBeGreaterThanOrEqual(6);
    expect(allRes.body.data.predictions.some((r) => r.unit === "bks")).toBe(true);

    expect(sdRes.status).toBe(200);
    expect(sdRes.body.data.summary_counts.total_sku).toBeGreaterThan(0);
    expect(sdRes.body.data.summary_counts.total_sku).toBeLessThan(401);
    expect(sdRes.body.data.predictions.length).toBeLessThanOrEqual(10);

    expect(insRes.status).toBe(200);
    expect(insRes.body.data.dsModelPrediction.summary_counts.total_sku).toBe(401);
    expect(insRes.body.data.dsModelPrediction.top_priority_skus.length).toBe(12);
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
