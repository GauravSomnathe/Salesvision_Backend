import express from "express";
import { getFilteredSales } from "../services/salesStore.js";
import {
  fallbackForecast,
  fallbackAnomalies,
  fallbackInsights,
  fallbackAsk,
} from "../services/flaskFallback.js";

const router = express.Router();

function flaskBaseUrl() {
  return (process.env.FLASK_URL || "http://127.0.0.1:5001").replace(/\/+$/, "");
}

async function callFlask(endpoint, body, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${flaskBaseUrl()}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Flask returned HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

router.get("/status", async (_req, res) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const r = await fetch(`${flaskBaseUrl()}/health`, { signal: controller.signal });
    if (r.ok) {
      const data = await r.json();
      return res.json({ online: true, engine: "flask-ml", ...data });
    }
    return res.json({ online: false, engine: "node-fallback" });
  } catch {
    return res.json({ online: false, engine: "node-fallback" });
  } finally {
    clearTimeout(timer);
  }
});

router.get("/forecast", async (req, res, next) => {
  try {
    const horizon = Math.max(1, Math.min(18, parseInt(req.query.horizon, 10) || 6));
    const scenarioPct = Math.max(-50, Math.min(100, Number(req.query.scenarioPct) || 0));
    const records = await getFilteredSales(req.query);
    try {
      const result = await callFlask("/forecast", { records, horizon, scenarioPct });
      return res.json(result);
    } catch {
      return res.json(fallbackForecast(records, horizon, scenarioPct));
    }
  } catch (err) {
    next(err);
  }
});

router.get("/anomalies", async (req, res, next) => {
  try {
    const contamination = Number(req.query.contamination) || 0.08;
    const records = await getFilteredSales(req.query);
    try {
      const result = await callFlask("/anomalies", { records, contamination });
      return res.json(result);
    } catch {
      return res.json(fallbackAnomalies(records));
    }
  } catch (err) {
    next(err);
  }
});

router.get("/insights", async (req, res, next) => {
  try {
    const records = await getFilteredSales(req.query);
    try {
      const result = await callFlask("/insights", { records });
      return res.json(result);
    } catch {
      return res.json(fallbackInsights(records));
    }
  } catch (err) {
    next(err);
  }
});

router.post("/ask", async (req, res, next) => {
  try {
    const { question, filters } = req.body || {};
    if (!question || !String(question).trim()) {
      return res.status(400).json({ error: "Please enter a question." });
    }
    const records = await getFilteredSales(filters || {});
    try {
      const result = await callFlask("/ask", { question: String(question).trim(), records });
      return res.json(result);
    } catch {
      return res.json(fallbackAsk(String(question).trim(), records));
    }
  } catch (err) {
    next(err);
  }
});

export default router;
