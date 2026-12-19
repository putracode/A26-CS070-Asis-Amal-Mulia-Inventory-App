import fs from "fs";
import os from "os";
import path from "path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../src/server/index.js";
import pool from "../src/config/database.js";
import TokenManager from "../src/security/token-manager.js";
import {
  DS_RISK_ACTIONS,
  computeDsRiskLevel,
} from "../src/services/predictions/utils/ds-risk-predictions.js";

function makeFixturePredictions(count = 15) {
  const base = [
    {
      sku_code: "SKU-LIVE-SD",
      full_name: "Atasan Pendek - SD PUTIH (Uk. M)",
      category: "Atasan Pendek",
      school_level: "SD",
      size: "M",
      unit: "pcs",
      abc_class: "Cepat",
      current_stock: 50,
      min_stock: 6,
      demand_prob_4w: 0.58,
      predicted_high_demand_4w: true,
      risk_level: "SEDANG",
      recommended_action: DS_RISK_ACTIONS.SEDANG,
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
      demand_prob_4w: 0.28,
      predicted_high_demand_4w: false,
      risk_level: "TINGGI",
      recommended_action: DS_RISK_ACTIONS.TINGGI,
    },
    {
      sku_code: "SKU-SMA-LOW",
      full_name: "Celana Panjang - SMA ABU (Uk. L)",
      category: "Celana Panjang",
      school_level: "SMA",
      size: "L",
      unit: "pcs",
      abc_class: "Lambat",
      current_stock: 25,
      min_stock: 4,
      demand_prob_4w: 0.15,
      predicted_high_demand_4w: false,
      risk_level: "RENDAH",
      recommended_action: DS_RISK_ACTIONS.RENDAH,
    },
  ];

  for (let i = base.length; i < count; i += 1) {
    base.push({
      sku_code: `SKU-SMP-${String(i).padStart(3, "0")}`,
      full_name: `Rok Panjang - SMP BIRU (Uk. ${i})`,
      category: "Rok Panjang",
      school_level: "SMP",
      size: String(i),
      unit: i % 4 === 0 ? "bks" : "pcs",
      abc_class: i % 3 === 0 ? "Cepat" : i % 3 === 1 ? "Sedang" : "Lambat",
      current_stock: i % 2 === 0 ? 1 : 20,
      min_stock: 4,
      demand_prob_4w: Number((0.2 + (i % 7) * 0.08).toFixed(4)),
      predicted_high_demand_4w: i % 2 === 0,
    });
  }

  return {
    generated_at: "2026-12-07",
    horizon_weeks: 4,
    period_label: "7 Des 2026 – 3 Jan 2027",
    selected_model: "HistGradientBoosting",
    probability_threshold: 0.45,
    target_name: "prioritas_jahit_4m",
    target_definition: "Permintaan pembeli umum 4 minggu ke depan >= 2 unit per SKU",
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
        feature_group: "Kalender & musim tahun ajaran",
        description: "sin_week, cos_week, jarak puncak Juli, dan lag 52 minggu terhaluskan.",
      },
    ],
    model_comparison: [
      {
        model: "Logistic Regression",
        feature_set: "Baseline (Tanpa FE Musiman)",
        val_f1: 0.68,
        test_f1: 0.67,
        test_precision: 0.65,
        test_recall: 0.69,
        test_pr_auc: 0.71,
        test_roc_auc: 0.8,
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
    limitations: [
      "Dilatih pada data transaksi simulasi terkalibrasi (2023–2025).",
      "Pesanan mendadak mitra sekolah tidak selalu tercermin pada pola pembeli umum.",
    ],
    summary_counts: {
      total_sku: base.length,
      high_risk_count: 1,
      medium_risk_count: 1,
      low_risk_count: base.length - 2,
    },
    predictions: base,
  };
}

describe("DS Risk Predictions HTTP endpoints (Express + live stock enrichment)", () => {
  let prevAccessKey;
  let prevDsPath;
  let tempDir;
  let accessToken;
  let liveProducts;

  beforeEach(() => {
    prevAccessKey = process.env.ACCESS_TOKEN_KEY;
    prevDsPath = process.env.DS_RISK_PREDICTIONS_PATH;
    process.env.ACCESS_TOKEN_KEY = "test-access-secret-for-ds-predictions";
    accessToken = TokenManager.generateAccessToken({ id: "user-test-owner" });
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-http-test-"));

    liveProducts = [
      {
        sku_code: "SKU-LIVE-SD",
        current_stock: 2,
        min_stock: 6,
        unit: "pcs",
        full_name: "Atasan Pendek - SD PUTIH (Uk. M)",
        school_level: "SD",
        category: "Atasan Pendek",
        size: "M",
      },
      {
        sku_code: "SKU-PRAM-BKS",
        current_stock: 2,
        min_stock: 6,
        unit: "bks",
        full_name: "Kaos Kaki - PRAMUKA SD (Uk. All Size)",
        school_level: "Pramuka / SD",
        category: "Kaos Kaki",
        size: "All Size",
      },
    ];

    vi.spyOn(pool, "query").mockImplementation(async (sql) => {
      const text = typeof sql === "string" ? sql : sql?.text || "";
      if (text.includes("FROM users WHERE id = $1")) {
        return {
          rows: [{ id: "user-test-owner", email: "owner@asisamalmulia.com", fullname: "Owner", role: "owner" }],
        };
      }
      if (text.includes("SELECT sku_code, current_stock, min_stock, unit")) {
        return { rows: liveProducts };
      }
      if (text.includes("AS total_skus")) {
        return {
          rows: [
            {
              total_skus: 401,
              total_stock: 9500,
              kritis_count: 10,
              menipis_count: 20,
              total_transactions: 1000,
              total_revenue: 100000000,
              last_forecast_at: null,
            },
          ],
        };
      }
      return { rows: [] };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevAccessKey === undefined) delete process.env.ACCESS_TOKEN_KEY;
    else process.env.ACCESS_TOKEN_KEY = prevAccessKey;
    if (prevDsPath === undefined) delete process.env.DS_RISK_PREDICTIONS_PATH;
    else process.env.DS_RISK_PREDICTIONS_PATH = prevDsPath;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const auth = (req) => req.set("Authorization", `Bearer ${accessToken}`);

  it("GET /ds-predictions rejects unauthenticated requests with 401", async () => {
    const res = await request(app).get("/ds-predictions");
    expect(res.status).toBe(401);
  });

  it("handles missing or malformed DS JSON gracefully on GET /ds-predictions and GET /insights", async () => {
    process.env.DS_RISK_PREDICTIONS_PATH = path.join(tempDir, "nonexistent.json");
    const [dsMissing, insMissing] = await Promise.all([
      auth(request(app).get("/ds-predictions")),
      auth(request(app).get("/insights")),
    ]);
    expect(dsMissing.status).toBe(200);
    expect(dsMissing.body.data).toBeNull();
    expect(insMissing.status).toBe(200);
    expect(insMissing.body.data.dsModelPrediction).toBeNull();

    const brokenPath = path.join(tempDir, "broken.json");
    fs.writeFileSync(brokenPath, "{ invalid json", "utf-8");
    process.env.DS_RISK_PREDICTIONS_PATH = brokenPath;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const dsBroken = await auth(request(app).get("/ds-predictions"));
    expect(dsBroken.status).toBe(200);
    expect(dsBroken.body.data).toBeNull();
    errSpy.mockRestore();
  });

  it("enriches live stock, recomputes risk dynamically on stock changes, and filters schoolLevel/riskLevel/limit", async () => {
    const fixturePath = path.join(tempDir, "ds_stockout_risk_predictions.json");
    fs.writeFileSync(fixturePath, JSON.stringify(makeFixturePredictions(15), null, 2), "utf-8");
    process.env.DS_RISK_PREDICTIONS_PATH = fixturePath;

    // 1. GET /insights embeds dsModelPrediction with top 12 SKUs
    const insAll = await auth(request(app).get("/insights"));
    expect(insAll.status).toBe(200);
    const dsInInsights = insAll.body.data.dsModelPrediction;
    expect(dsInInsights).toBeTruthy();
    expect(dsInInsights.summary_counts.total_sku).toBe(15);
    expect(dsInInsights.top_priority_skus).toHaveLength(12);
    expect(dsInInsights.predictions).toBeUndefined();

    // 2. GET /ds-predictions?schoolLevel=SD includes both SD and Pramuka / SD
    const dsSd = await auth(request(app).get("/ds-predictions?schoolLevel=SD"));
    expect(dsSd.status).toBe(200);
    expect(dsSd.body.data.summary_counts).toEqual({
      total_sku: 2,
      high_risk_count: 2,
      medium_risk_count: 0,
      low_risk_count: 0,
    });
    const liveRow = dsSd.body.data.predictions.find((r) => r.sku_code === "SKU-LIVE-SD");
    expect(liveRow.current_stock).toBe(2);
    expect(liveRow.risk_level).toBe("TINGGI");
    expect(liveRow.recommended_action).toBe(DS_RISK_ACTIONS.TINGGI);

    const bksRow = dsSd.body.data.predictions.find((r) => r.sku_code === "SKU-PRAM-BKS");
    expect(bksRow.unit).toBe("bks");

    // 3. Simulate live stock restock in PostgreSQL (2 -> 24): TINGGI becomes SEDANG (p=0.58 >= 0.40)
    liveProducts[0].current_stock = 24;
    const dsSdAfterRestock = await auth(request(app).get("/ds-predictions?schoolLevel=SD"));
    const updatedRow = dsSdAfterRestock.body.data.predictions.find((r) => r.sku_code === "SKU-LIVE-SD");
    expect(updatedRow.current_stock).toBe(24);
    expect(updatedRow.risk_level).toBe("SEDANG");
    expect(updatedRow.recommended_action).toBe(DS_RISK_ACTIONS.SEDANG);
    expect(dsSdAfterRestock.body.data.summary_counts).toEqual({
      total_sku: 2,
      high_risk_count: 1,
      medium_risk_count: 1,
      low_risk_count: 0,
    });

    // 4. Filter by riskLevel=TINGGI and limit=1
    const filtered = await auth(request(app).get("/ds-predictions?schoolLevel=SD&riskLevel=tinggi&limit=1"));
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.predictions).toHaveLength(1);
    expect(filtered.body.data.predictions[0].sku_code).toBe("SKU-PRAM-BKS");
    expect(filtered.body.data.summary_counts.total_sku).toBe(2);

    // 5. SKU absent from DB falls back cleanly to JSON row values
    const smaRes = await auth(request(app).get("/ds-predictions?schoolLevel=SMA"));
    expect(smaRes.status).toBe(200);
    expect(smaRes.body.data.predictions).toHaveLength(1);
    expect(smaRes.body.data.predictions[0].sku_code).toBe("SKU-SMA-LOW");
    expect(smaRes.body.data.predictions[0].current_stock).toBe(25);
    expect(smaRes.body.data.predictions[0].risk_level).toBe("RENDAH");
  });

  it("validates real data-science/handoff/ds_stockout_risk_predictions.json when available", async () => {
    delete process.env.DS_RISK_PREDICTIONS_PATH;
    const realPath = path.resolve(process.cwd(), "../data-science/handoff/ds_stockout_risk_predictions.json");
    if (!fs.existsSync(realPath)) {
      return;
    }

    const raw = JSON.parse(fs.readFileSync(realPath, "utf-8"));
    // Test freshly seeded DB (hasForecastRun=false, live min_stock=1) preserves handoff min_stock & 401-SKU risk parity
    liveProducts = raw.predictions.map((r) => ({
      sku_code: r.sku_code,
      current_stock: r.current_stock,
      min_stock: 1,
      unit: r.unit,
      full_name: r.full_name,
      school_level: r.school_level,
      category: r.category,
      size: r.size,
    }));

    const [allRes, sdRes, insRes] = await Promise.all([
      auth(request(app).get("/ds-predictions")),
      auth(request(app).get("/ds-predictions?schoolLevel=SD&limit=10")),
      auth(request(app).get("/insights")),
    ]);

    expect(allRes.status).toBe(200);
    expect(allRes.body.data.summary_counts).toEqual(raw.summary_counts);
    expect(allRes.body.data.summary_counts.total_sku).toBe(401);
    expect(allRes.body.data.top_priority_skus).toHaveLength(12);
    expect(allRes.body.data.model_comparison.length).toBeGreaterThanOrEqual(6);
    expect(allRes.body.data.predictions.some((r) => r.unit === "bks")).toBe(true);
    expect(allRes.body.data.predictions.some((r) => r.unit === "pcs")).toBe(true);
    expect(allRes.body.data.top_priority_skus.some((r) => r.unit === "bks")).toBe(true);

    // Every SKU risk_level recomputed by Node must match Python's risk_level identically
    const rawBySku = new Map(raw.predictions.map((r) => [r.sku_code, r]));
    for (const row of allRes.body.data.predictions) {
      const orig = rawBySku.get(row.sku_code);
      expect(row.risk_level).toBe(computeDsRiskLevel(orig.current_stock, orig.min_stock, orig.demand_prob_4w));
      expect(row.risk_level).toBe(orig.risk_level);
      expect(row.recommended_action).toBe(orig.recommended_action);
    }

    for (const lvl of ["SD", "SMP", "SMA", "Pramuka"]) {
      const lvlRes = await auth(request(app).get(`/ds-predictions?schoolLevel=${encodeURIComponent(lvl)}`));
      expect(lvlRes.status).toBe(200);
      expect(lvlRes.body.data.summary_counts.total_sku).toBeGreaterThan(0);
      expect(lvlRes.body.data.summary_counts.total_sku).toBeLessThan(401);
      expect(
        lvlRes.body.data.predictions.every((r) =>
          String(r.school_level || "").toLowerCase().includes(lvl.toLowerCase())
        )
      ).toBe(true);
    }

    expect(sdRes.status).toBe(200);
    expect(sdRes.body.data.summary_counts.total_sku).toBeGreaterThan(0);
    expect(sdRes.body.data.summary_counts.total_sku).toBeLessThan(401);
    expect(sdRes.body.data.predictions.length).toBeLessThanOrEqual(10);

    expect(insRes.status).toBe(200);
    expect(insRes.body.data.dsModelPrediction.summary_counts).toEqual(raw.summary_counts);
    expect(insRes.body.data.dsModelPrediction.top_priority_skus).toHaveLength(12);
  });
});
