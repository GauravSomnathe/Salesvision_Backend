/**
 * Pure JavaScript statistical fallbacks used only when the Flask Python ML microservice
 * is unreachable, guaranteeing the dashboard remains interactive at all times.
 */

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function groupMonthly(records) {
  const map = new Map();
  for (const r of records) {
    const d = new Date(r.date);
    if (isNaN(d)) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const curr = map.get(key) || { period: key, year: d.getFullYear(), month: d.getMonth(), revenue: 0, profit: 0, orders: 0 };
    curr.revenue += Number(r.revenue) || 0;
    curr.profit += Number(r.profit) || 0;
    curr.orders += 1;
    map.set(key, curr);
  }
  return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
}

export function fallbackForecast(records, horizon = 6, scenarioPct = 0) {
  const monthly = groupMonthly(records);
  if (monthly.length < 2) {
    return {
      engine: "node-fallback",
      model: "Linear Trend (Fallback)",
      horizon,
      scenarioPct,
      historical: [],
      forecast: [],
      metrics: { r2: 0, mae: 0, mape: 0, monthlyTrend: 0, growthRatePct: 0, projectedTotal: 0, avgOrderValue: 0, avgMarginPct: 0 },
    };
  }

  const n = monthly.length;
  const xs = monthly.map((_, i) => i);
  const ys = monthly.map((m) => m.revenue);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den ? num / den : 0;
  const intercept = meanY - slope * meanX;

  const fitted = xs.map((x) => Math.max(0, intercept + slope * x));
  const ssRes = ys.reduce((acc, y, i) => acc + (y - fitted[i]) ** 2, 0);
  const ssTot = ys.reduce((acc, y) => acc + (y - meanY) ** 2, 0) || 1;
  const r2 = Math.max(0, 1 - ssRes / ssTot);
  const mae = ys.reduce((acc, y, i) => acc + Math.abs(y - fitted[i]), 0) / n;
  const mape = (ys.reduce((acc, y, i) => acc + Math.abs((y - fitted[i]) / (y || 1)), 0) / n) * 100;
  const stdResid = Math.sqrt(ssRes / Math.max(1, n - 2));

  const totalRev = monthly.reduce((a, m) => a + m.revenue, 0);
  const totalProfit = monthly.reduce((a, m) => a + m.profit, 0);
  const totalOrders = monthly.reduce((a, m) => a + m.orders, 0);
  const aov = totalRev / Math.max(1, totalOrders);
  const avgMargin = totalProfit / Math.max(1, totalRev);

  const historical = monthly.map((m, i) => ({
    period: m.period,
    label: `${MONTH_NAMES[m.month]} ${m.year}`,
    actual: Number(m.revenue.toFixed(2)),
    fitted: Number(fitted[i].toFixed(2)),
    profit: Number(m.profit.toFixed(2)),
    orders: m.orders,
  }));

  const last = monthly[n - 1];
  const mult = 1 + Number(scenarioPct) / 100;
  const forecast = [];
  let projectedTotal = 0;

  for (let s = 1; s <= horizon; s++) {
    const dt = new Date(last.year, last.month + s, 1);
    const base = Math.max(0, intercept + slope * (n - 1 + s));
    const adj = base * mult;
    const band = 1.645 * stdResid * Math.sqrt(1 + s * 0.12);
    projectedTotal += adj;
    forecast.push({
      period: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`,
      label: `${MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear()}`,
      forecast: Number(adj.toFixed(2)),
      baseline: Number(base.toFixed(2)),
      lower: Number(Math.max(0, adj - band).toFixed(2)),
      upper: Number((adj + band).toFixed(2)),
      projectedProfit: Number((adj * avgMargin).toFixed(2)),
      projectedOrders: Math.round(adj / Math.max(1, aov)),
    });
  }

  const tailSum = monthly.slice(-Math.min(n, horizon)).reduce((a, m) => a + m.revenue, 0) || 1;
  return {
    engine: "node-fallback",
    model: "Linear Trend (Flask offline fallback)",
    horizon,
    scenarioPct,
    historical,
    forecast,
    metrics: {
      r2: Number(r2.toFixed(3)),
      mae: Number(mae.toFixed(2)),
      mape: Number(mape.toFixed(1)),
      monthlyTrend: Number(slope.toFixed(2)),
      growthRatePct: Number((((projectedTotal - tailSum) / tailSum) * 100).toFixed(1)),
      projectedTotal: Number(projectedTotal.toFixed(2)),
      avgOrderValue: Number(aov.toFixed(2)),
      avgMarginPct: Number((avgMargin * 100).toFixed(1)),
    },
  };
}

export function fallbackAnomalies(records) {
  const dailyMap = new Map();
  for (const r of records) {
    const day = String(r.date).slice(0, 10);
    const curr = dailyMap.get(day) || { date: day, revenue: 0, orders: 0, category: r.category, region: r.region };
    curr.revenue += Number(r.revenue) || 0;
    curr.orders += 1;
    dailyMap.set(day, curr);
  }
  const days = Array.from(dailyMap.values());
  if (days.length < 5) {
    return { engine: "node-fallback", anomalies: [], summary: { total: 0, spikes: 0, drops: 0 } };
  }
  const mean = days.reduce((a, d) => a + d.revenue, 0) / days.length;
  const variance = days.reduce((a, d) => a + (d.revenue - mean) ** 2, 0) / days.length;
  const std = Math.sqrt(variance) || 1;

  const flagged = days
    .map((d) => ({ ...d, z: (d.revenue - mean) / std }))
    .filter((d) => Math.abs(d.z) >= 2.0)
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
    .slice(0, 10);

  let spikes = 0;
  let drops = 0;
  const anomalies = flagged.map((d) => {
    const type = d.z >= 0 ? "spike" : "drop";
    if (type === "spike") spikes++;
    else drops++;
    const pct = ((d.revenue - mean) / (mean || 1)) * 100;
    return {
      date: d.date,
      type,
      label: type === "spike" ? "Demand Spike" : "Revenue Dip",
      severity: Math.abs(d.z) >= 2.8 ? "high" : "medium",
      revenue: Number(d.revenue.toFixed(2)),
      baseline: Number(mean.toFixed(2)),
      deviationPct: Number(pct.toFixed(1)),
      zScore: Number(d.z.toFixed(2)),
      orders: d.orders,
      category: d.category,
      region: d.region,
      explanation: `${d.category} activity in ${d.region} shifted revenue ${Math.abs(pct).toFixed(1)}% ${type === "spike" ? "above" : "below"} daily average.`,
    };
  });

  return {
    engine: "node-fallback",
    method: "Z-Score (Flask offline fallback)",
    baselineDailyRevenue: Number(mean.toFixed(2)),
    anomalies,
    summary: { total: anomalies.length, spikes, drops },
  };
}

export function fallbackInsights(records) {
  const totalRev = records.reduce((a, r) => a + r.revenue, 0);
  const totalProfit = records.reduce((a, r) => a + r.profit, 0);
  const marginPct = totalRev > 0 ? (totalProfit / totalRev) * 100 : 0;

  const group = (field) => {
    const m = new Map();
    for (const r of records) {
      const k = r[field] || "Other";
      const cur = m.get(k) || { key: k, revenue: 0, profit: 0, orders: 0, units: 0, category: r.category };
      cur.revenue += r.revenue;
      cur.profit += r.profit;
      cur.orders += 1;
      cur.units += r.quantity;
      m.set(k, cur);
    }
    return Array.from(m.values()).sort((a, b) => b.revenue - a.revenue);
  };

  const regions = group("region");
  const cats = group("category");
  const prods = group("product");
  const reps = group("salesRep");

  let cum = 0;
  const abcProducts = prods.slice(0, 15).map((p) => {
    const sharePct = totalRev > 0 ? (p.revenue / totalRev) * 100 : 0;
    cum += sharePct;
    return {
      product: p.key,
      category: p.category,
      revenue: Number(p.revenue.toFixed(2)),
      profit: Number(p.profit.toFixed(2)),
      marginPct: p.revenue > 0 ? Number(((p.profit / p.revenue) * 100).toFixed(1)) : 0,
      units: p.units,
      orders: p.orders,
      sharePct: Number(sharePct.toFixed(1)),
      cumulativePct: Number(cum.toFixed(1)),
      tier: cum <= 80 ? "A" : cum <= 95 ? "B" : "C",
    };
  });

  const insights = [];
  if (regions[0]) {
    const share = (regions[0].revenue / (totalRev || 1)) * 100;
    insights.push({
      id: "region-lead",
      title: `${regions[0].key} Leads Revenue Share`,
      category: "Geography",
      impact: "info",
      metric: `${share.toFixed(1)}% Share`,
      detail: `${regions[0].key} generated $${regions[0].revenue.toLocaleString("en-US", { maximumFractionDigits: 0 })} across ${regions[0].orders} orders.`,
    });
  }
  if (cats[0]) {
    const catM = (cats[0].profit / (cats[0].revenue || 1)) * 100;
    insights.push({
      id: "cat-lead",
      title: `${cats[0].key} Tops Portfolio Revenue`,
      category: "Profitability",
      impact: "positive",
      metric: `${catM.toFixed(1)}% Margin`,
      detail: `Blended gross margin is ${marginPct.toFixed(1)}% across $${totalRev.toLocaleString("en-US", { maximumFractionDigits: 0 })} revenue.`,
    });
  }
  if (reps[0]) {
    insights.push({
      id: "rep-lead",
      title: `Top Performer: ${reps[0].key}`,
      category: "Team",
      impact: "positive",
      metric: `$${reps[0].revenue.toLocaleString("en-US", { maximumFractionDigits: 0 })}`,
      detail: `Closed ${reps[0].orders} deals in the active filter window.`,
    });
  }

  return {
    engine: "node-fallback",
    insights,
    abcProducts,
    recommendations: [
      "Start the Flask AI microservice (port 5001) to enable Ridge seasonal forecasting and Isolation Forest anomaly detection.",
      cats[0] ? `Prioritize cross-selling high-margin add-ons alongside ${cats[0].key}.` : "Focus on top-margin product bundles.",
      regions.length > 1 ? `Test targeted expansion campaigns in ${regions[regions.length - 1].key}.` : "Expand regional acquisition channels.",
    ],
  };
}

export function fallbackAsk(question, records) {
  const totalRev = records.reduce((a, r) => a + r.revenue, 0);
  const totalProfit = records.reduce((a, r) => a + r.profit, 0);
  const margin = totalRev > 0 ? (totalProfit / totalRev) * 100 : 0;
  const aov = records.length > 0 ? totalRev / records.length : 0;

  return {
    engine: "node-fallback",
    question,
    answer: `Showing quick statistical summary (Flask ML service offline): Across **${records.length} orders**, total revenue is **$${totalRev.toLocaleString("en-US", { maximumFractionDigits: 0 })}** with **$${totalProfit.toLocaleString("en-US", { maximumFractionDigits: 0 })}** gross profit (**${margin.toFixed(1)}%** margin) and **$${aov.toLocaleString("en-US", { maximumFractionDigits: 0 })}** AOV. Run the Flask service for full ML-backed Q&A.`,
    highlights: [
      { label: "Revenue", value: `$${totalRev.toLocaleString("en-US", { maximumFractionDigits: 0 })}` },
      { label: "Margin", value: `${margin.toFixed(1)}%` },
      { label: "Orders", value: String(records.length) },
    ],
    suggestedFollowUps: ["What is the 6-month revenue forecast?", "Compare profit margins by category"],
  };
}
