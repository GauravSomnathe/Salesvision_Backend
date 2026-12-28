/**
 * Deterministic PRNG so the 18-month demo dataset is rich, realistic, and reproducible.
 */
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATALOG = [
  { product: "SalesVision Pro Suite", category: "SaaS Licenses", basePrice: 1250, margin: 0.78 },
  { product: "Revenue Copilot Add-on", category: "AI Modules", basePrice: 680, margin: 0.84 },
  { product: "Enterprise Data Connector", category: "Integrations", basePrice: 920, margin: 0.71 },
  { product: "Forecast Studio Annual", category: "AI Modules", basePrice: 1580, margin: 0.81 },
  { product: "CRM Sync Gateway", category: "Integrations", basePrice: 540, margin: 0.67 },
  { product: "Analytics Core Seat", category: "SaaS Licenses", basePrice: 390, margin: 0.76 },
  { product: "Executive BI Bundle", category: "SaaS Licenses", basePrice: 2150, margin: 0.74 },
  { product: "Onboarding Workshop", category: "Services", basePrice: 1800, margin: 0.54 },
  { product: "Custom ML Pipeline", category: "Services", basePrice: 3400, margin: 0.58 },
  { product: "Support SLA Platinum", category: "Support", basePrice: 760, margin: 0.69 },
  { product: "Mobile Pulse Pack", category: "Integrations", basePrice: 420, margin: 0.72 },
  { product: "Data Hygiene Audit", category: "Services", basePrice: 1200, margin: 0.61 },
];

const REGIONS = [
  { name: "North America", weight: 0.36 },
  { name: "Europe", weight: 0.27 },
  { name: "Asia Pacific", weight: 0.22 },
  { name: "Latin America", weight: 0.09 },
  { name: "Middle East", weight: 0.06 },
];

const CHANNELS = ["Enterprise Direct", "Self-Serve Web", "Partner Reseller", "Inbound Sales"];
const REPS = [
  "Aarav Mehta",
  "Elena Vance",
  "Marcus Chen",
  "Priya Nair",
  "Liam O'Connor",
  "Sofia Morales",
  "Devon Brooks",
  "Hannah Kim",
];
const CUSTOMERS = [
  "Northwind Retail",
  "Helios Logistics",
  "Kestrel Health",
  "Vanguard Cloud",
  "Meridian FinTech",
  "Cinder Media",
  "BluePeak Energy",
  "Apex Manufacturing",
  "Pulse Commerce",
  "Cobalt Security",
  "Stratos Telecom",
  "Harbor Supply Co.",
  "Solstice Foods",
  "Orbit BioLabs",
  "Vertex Mobility",
];

function pickWeighted(rng, list) {
  const r = rng();
  let sum = 0;
  for (const item of list) {
    sum += item.weight;
    if (r <= sum) return item.name;
  }
  return list[list.length - 1].name;
}

export function generateSeedSales(count = 640) {
  const rng = mulberry32(20261228);
  const now = new Date();
  // Anchor end date to current month
  const start = new Date(now.getFullYear(), now.getMonth() - 17, 1);
  const totalDays = Math.max(30, Math.floor((now.getTime() - start.getTime()) / 86400000));

  const sales = [];
  for (let i = 0; i < count; i++) {
    const progress = rng();
    const dayOffset = Math.floor(progress * totalDays);
    const date = new Date(start.getTime() + dayOffset * 86400000);
    const month = date.getMonth();

    // Upward business growth + Q4 holiday lift + subtle Q1 dip
    const trendFactor = 0.78 + (dayOffset / totalDays) * 0.55;
    const seasonFactor =
      month === 10 || month === 11 ? 1.28 : month === 0 || month === 1 ? 0.88 : month === 5 ? 1.1 : 1.0;

    // Deliberate anomalies so ML anomaly detection shines out of the box
    const isSpikeDay = i % 97 === 11;
    const isDipDay = i % 131 === 29;

    const item = CATALOG[Math.floor(rng() * CATALOG.length)];
    const region = pickWeighted(rng, REGIONS);
    const channel = CHANNELS[Math.floor(rng() * CHANNELS.length)];
    const salesRep = REPS[Math.floor(rng() * REPS.length)];
    const customer = CUSTOMERS[Math.floor(rng() * CUSTOMERS.length)];

    let quantity = Math.max(1, Math.round((1 + rng() * 5) * trendFactor * seasonFactor));
    if (isSpikeDay) quantity = Math.round(quantity * 2.9);
    if (isDipDay) quantity = 1;

    const priceJitter = 0.92 + rng() * 0.16;
    const unitPrice = Number((item.basePrice * priceJitter).toFixed(2));
    const revenue = Number((unitPrice * quantity * (isDipDay ? 0.45 : 1)).toFixed(2));
    const marginJitter = Math.max(0.35, Math.min(0.92, item.margin + (rng() - 0.5) * 0.08));
    const cost = Number((revenue * (1 - marginJitter)).toFixed(2));
    const profit = Number((revenue - cost).toFixed(2));

    const statusRoll = rng();
    const status = statusRoll > 0.96 ? "Refunded" : statusRoll > 0.89 ? "Processing" : "Closed Won";

    sales.push({
      _id: `seed-${1000 + i}`,
      orderId: `SV-${String(10400 + i)}`,
      date: date.toISOString(),
      product: item.product,
      category: item.category,
      region,
      channel,
      salesRep,
      customer,
      quantity,
      unitPrice,
      revenue,
      cost,
      profit,
      status,
    });
  }

  // Sort newest first
  sales.sort((a, b) => new Date(b.date) - new Date(a.date));
  return sales;
}
