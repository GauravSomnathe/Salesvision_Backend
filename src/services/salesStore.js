import crypto from "crypto";
import { dbState } from "../config/db.js";
import { Sale } from "../models/Sale.js";
import { generateSeedSales } from "../data/seedData.js";

let memorySales = [];

export async function initializeSalesStore() {
  if (dbState.connected) {
    const existingCount = await Sale.countDocuments();
    if (existingCount === 0) {
      const seed = generateSeedSales(640).map(({ _id, ...rest }) => rest);
      await Sale.insertMany(seed);
      console.log(`[Seed] Inserted ${seed.length} sample sales into MongoDB.`);
    } else {
      console.log(`[Seed] MongoDB already contains ${existingCount} sales records.`);
    }
  } else {
    memorySales = generateSeedSales(640);
    console.log(`[Seed] Loaded ${memorySales.length} sample sales into in-memory store.`);
  }
}

function buildFilter(query = {}) {
  const { startDate, endDate, region, category, channel, search, status } = query;
  const start = startDate ? new Date(startDate) : null;
  const end = endDate ? new Date(endDate) : null;
  if (end) end.setHours(23, 59, 59, 999);
  const needle = (search || "").trim().toLowerCase();

  return { start, end, region, category, channel, status, needle };
}

export async function getFilteredSales(query = {}) {
  const { start, end, region, category, channel, status, needle } = buildFilter(query);

  if (dbState.connected) {
    const mongoFilter = {};
    if (start || end) {
      mongoFilter.date = {};
      if (start && !isNaN(start)) mongoFilter.date.$gte = start;
      if (end && !isNaN(end)) mongoFilter.date.$lte = end;
    }
    if (region && region !== "All") mongoFilter.region = region;
    if (category && category !== "All") mongoFilter.category = category;
    if (channel && channel !== "All") mongoFilter.channel = channel;
    if (status && status !== "All") mongoFilter.status = status;

    let docs = await Sale.find(mongoFilter).sort({ date: -1 }).lean();
    if (needle) {
      docs = docs.filter((s) =>
        `${s.orderId} ${s.product} ${s.category} ${s.region} ${s.customer} ${s.salesRep}`
          .toLowerCase()
          .includes(needle)
      );
    }
    return docs.map((d) => ({ ...d, _id: String(d._id), date: new Date(d.date).toISOString() }));
  }

  return memorySales.filter((s) => {
    const dt = new Date(s.date);
    if (start && !isNaN(start) && dt < start) return false;
    if (end && !isNaN(end) && dt > end) return false;
    if (region && region !== "All" && s.region !== region) return false;
    if (category && category !== "All" && s.category !== category) return false;
    if (channel && channel !== "All" && s.channel !== channel) return false;
    if (status && status !== "All" && s.status !== status) return false;
    if (
      needle &&
      !`${s.orderId} ${s.product} ${s.category} ${s.region} ${s.customer} ${s.salesRep}`
        .toLowerCase()
        .includes(needle)
    ) {
      return false;
    }
    return true;
  });
}

export async function createSale(data) {
  const quantity = Math.max(1, Number(data.quantity) || 1);
  const unitPrice = Math.max(0, Number(data.unitPrice) || 0);
  const revenue =
    data.revenue !== undefined && Number(data.revenue) > 0
      ? Number(data.revenue)
      : Number((quantity * unitPrice).toFixed(2));
  const cost =
    data.cost !== undefined && Number(data.cost) >= 0
      ? Number(data.cost)
      : Number((revenue * 0.32).toFixed(2));
  const profit = Number((revenue - cost).toFixed(2));

  const payload = {
    orderId: data.orderId || `SV-${Math.floor(20000 + Math.random() * 79999)}`,
    date: data.date ? new Date(data.date) : new Date(),
    product: String(data.product || "Custom Product").trim(),
    category: String(data.category || "SaaS Licenses").trim(),
    region: String(data.region || "North America").trim(),
    channel: String(data.channel || "Enterprise Direct").trim(),
    salesRep: String(data.salesRep || "Unassigned").trim(),
    customer: String(data.customer || "Customer").trim(),
    quantity,
    unitPrice: unitPrice || Number((revenue / quantity).toFixed(2)),
    revenue,
    cost,
    profit,
    status: ["Closed Won", "Processing", "Refunded"].includes(data.status)
      ? data.status
      : "Closed Won",
  };

  if (dbState.connected) {
    const doc = await Sale.create(payload);
    return { ...doc.toObject(), _id: String(doc._id), date: doc.date.toISOString() };
  }

  const record = {
    _id: `mem-${crypto.randomBytes(6).toString("hex")}`,
    ...payload,
    date: payload.date.toISOString(),
  };
  memorySales.unshift(record);
  memorySales.sort((a, b) => new Date(b.date) - new Date(a.date));
  return record;
}

export async function bulkInsertSales(records) {
  const prepared = [];
  for (const r of records) {
    const quantity = Math.max(1, Number(r.quantity) || 1);
    const unitPrice = Number(r.unitPrice) || 0;
    const revenue =
      Number(r.revenue) > 0 ? Number(r.revenue) : Number((quantity * unitPrice).toFixed(2));
    if (revenue <= 0) continue;
    const cost =
      Number(r.cost) > 0 ? Number(r.cost) : Number((revenue * 0.35).toFixed(2));
    const parsedDate = r.date ? new Date(r.date) : new Date();
    if (isNaN(parsedDate)) continue;

    prepared.push({
      orderId: r.orderId || `CSV-${Math.floor(30000 + Math.random() * 69999)}`,
      date: parsedDate,
      product: String(r.product || "Imported Item").trim(),
      category: String(r.category || "General").trim(),
      region: String(r.region || "North America").trim(),
      channel: String(r.channel || "Direct").trim(),
      salesRep: String(r.salesRep || "Imported").trim(),
      customer: String(r.customer || "Customer").trim(),
      quantity,
      unitPrice: unitPrice || Number((revenue / quantity).toFixed(2)),
      revenue: Number(revenue.toFixed(2)),
      cost: Number(cost.toFixed(2)),
      profit: Number((revenue - cost).toFixed(2)),
      status: ["Closed Won", "Processing", "Refunded"].includes(r.status) ? r.status : "Closed Won",
    });
  }

  if (prepared.length === 0) return 0;

  if (dbState.connected) {
    await Sale.insertMany(prepared);
    return prepared.length;
  }

  const withIds = prepared.map((p) => ({
    _id: `csv-${crypto.randomBytes(6).toString("hex")}`,
    ...p,
    date: p.date.toISOString(),
  }));
  memorySales = [...withIds, ...memorySales].sort((a, b) => new Date(b.date) - new Date(a.date));
  return withIds.length;
}

export async function deleteSaleById(id) {
  if (dbState.connected) {
    const deleted = await Sale.findByIdAndDelete(id);
    return Boolean(deleted);
  }
  const idx = memorySales.findIndex((s) => s._id === id);
  if (idx === -1) return false;
  memorySales.splice(idx, 1);
  return true;
}

export async function resetSeedData() {
  if (dbState.connected) {
    await Sale.deleteMany({});
    const seed = generateSeedSales(640).map(({ _id, ...rest }) => rest);
    await Sale.insertMany(seed);
    return seed.length;
  }
  memorySales = generateSeedSales(640);
  return memorySales.length;
}
