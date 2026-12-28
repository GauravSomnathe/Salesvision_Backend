import express from "express";
import multer from "multer";
import {
  getFilteredSales,
  createSale,
  bulkInsertSales,
  deleteSaleById,
  resetSeedData,
} from "../services/salesStore.js";
import { buildDashboardSummary } from "../services/analyticsService.js";
import { parseCSV, toCSV } from "../utils/csv.js";

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function pickField(row, aliases, fallback = "") {
  for (const key of aliases) {
    if (row[key] !== undefined && row[key] !== "") return row[key];
  }
  return fallback;
}

router.get("/summary", async (req, res, next) => {
  try {
    const [filtered, all] = await Promise.all([getFilteredSales(req.query), getFilteredSales({})]);
    const summary = buildDashboardSummary(filtered, all);
    res.json({ ...summary, recordCount: filtered.length });
  } catch (err) {
    next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const sales = await getFilteredSales(req.query);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const sortBy = req.query.sortBy || "date";
    const sortDir = req.query.sortDir === "asc" ? 1 : -1;

    const allowedSort = new Set(["date", "revenue", "profit", "quantity", "product", "region", "category"]);
    const field = allowedSort.has(sortBy) ? sortBy : "date";

    sales.sort((a, b) => {
      if (field === "date") return (new Date(a.date) - new Date(b.date)) * sortDir;
      if (typeof a[field] === "number") return (a[field] - b[field]) * sortDir;
      return String(a[field] || "").localeCompare(String(b[field] || "")) * sortDir;
    });

    const total = sales.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = sales.slice((safePage - 1) * limit, safePage * limit);

    res.json({ items, total, page: safePage, limit, totalPages });
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { product, revenue, unitPrice, quantity } = req.body || {};
    if (!product || (!Number(revenue) && !(Number(unitPrice) && Number(quantity)))) {
      return res.status(400).json({ error: "Product and positive revenue (or unitPrice + quantity) are required." });
    }
    const created = await createSale(req.body);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const deleted = await deleteSaleById(req.params.id);
    if (!deleted) return res.status(404).json({ error: "Sale record not found." });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

router.post("/upload", upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Please attach a CSV file under field 'file'." });
    const text = req.file.buffer.toString("utf-8");
    const rawRows = parseCSV(text);
    if (rawRows.length === 0) {
      return res.status(400).json({ error: "CSV file appears empty or malformed." });
    }

    const mapped = rawRows.map((row) => ({
      orderId: pickField(row, ["order_id", "orderid", "id", "invoice"]),
      date: pickField(row, ["date", "order_date", "sale_date", "created_at"], new Date().toISOString()),
      product: pickField(row, ["product", "item", "product_name", "sku"], "Imported Product"),
      category: pickField(row, ["category", "segment", "department", "type"], "General"),
      region: pickField(row, ["region", "country", "market", "territory", "area"], "North America"),
      channel: pickField(row, ["channel", "source", "acquisition"], "Direct"),
      salesRep: pickField(row, ["sales_rep", "salesrep", "rep", "agent", "owner"], "Imported"),
      customer: pickField(row, ["customer", "client", "account", "company"], "Customer"),
      quantity: Number(pickField(row, ["quantity", "qty", "units", "count"], 1)) || 1,
      unitPrice: Number(String(pickField(row, ["unit_price", "price", "rate"], 0)).replace(/[$,]/g, "")) || 0,
      revenue: Number(String(pickField(row, ["revenue", "amount", "total", "sales"], 0)).replace(/[$,]/g, "")) || 0,
      cost: Number(String(pickField(row, ["cost", "cogs", "expense"], 0)).replace(/[$,]/g, "")) || 0,
      status: pickField(row, ["status", "state"], "Closed Won"),
    }));

    const inserted = await bulkInsertSales(mapped);
    if (inserted === 0) {
      return res.status(400).json({ error: "No valid rows found. Ensure your CSV includes date and revenue (or unit_price & quantity)." });
    }
    res.status(201).json({ inserted, totalRows: rawRows.length });
  } catch (err) {
    next(err);
  }
});

router.get("/export", async (req, res, next) => {
  try {
    const sales = await getFilteredSales(req.query);
    const csv = toCSV(
      sales.map((s) => ({
        ...s,
        date: String(s.date).slice(0, 10),
      })),
      ["orderId", "date", "product", "category", "region", "channel", "salesRep", "customer", "quantity", "unitPrice", "revenue", "cost", "profit", "status"]
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="salesvision-export.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

router.post("/reset-demo", async (_req, res, next) => {
  try {
    const count = await resetSeedData();
    res.json({ reset: true, count });
  } catch (err) {
    next(err);
  }
});

export default router;
