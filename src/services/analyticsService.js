const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthKey(dateStr) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

function groupSum(sales, keyFn) {
  const map = new Map();
  for (const s of sales) {
    const k = keyFn(s);
    const curr = map.get(k) || { key: k, revenue: 0, profit: 0, cost: 0, orders: 0, units: 0 };
    curr.revenue += s.revenue;
    curr.profit += s.profit;
    curr.cost += s.cost;
    curr.orders += 1;
    curr.units += s.quantity;
    map.set(k, curr);
  }
  return Array.from(map.values()).map((item) => ({
    ...item,
    revenue: Number(item.revenue.toFixed(2)),
    profit: Number(item.profit.toFixed(2)),
    cost: Number(item.cost.toFixed(2)),
    marginPct: item.revenue > 0 ? Number(((item.profit / item.revenue) * 100).toFixed(1)) : 0,
    aov: item.orders > 0 ? Number((item.revenue / item.orders).toFixed(2)) : 0,
  }));
}

export function buildDashboardSummary(sales, allSalesForMeta = null) {
  const metaSource = allSalesForMeta || sales;
  const totalRevenue = sales.reduce((acc, s) => acc + s.revenue, 0);
  const totalProfit = sales.reduce((acc, s) => acc + s.profit, 0);
  const totalOrders = sales.length;
  const totalUnits = sales.reduce((acc, s) => acc + s.quantity, 0);
  const aov = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const marginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
  const customers = new Set(sales.map((s) => s.customer)).size;
  const refunds = sales.filter((s) => s.status === "Refunded").length;

  // Monthly time series
  const monthlyRaw = groupSum(sales, (s) => monthKey(s.date)).sort((a, b) => a.key.localeCompare(b.key));
  const monthly = monthlyRaw.map((m) => ({
    period: m.key,
    label: monthLabel(m.key),
    revenue: m.revenue,
    profit: m.profit,
    orders: m.orders,
    units: m.units,
    marginPct: m.marginPct,
  }));

  // Period-over-period delta (compare last half of months vs first half or last vs prev month)
  let revenueDelta = 0;
  let profitDelta = 0;
  let ordersDelta = 0;
  let aovDelta = 0;

  if (monthly.length >= 2) {
    const mid = Math.floor(monthly.length / 2);
    const prevSlice = monthly.slice(0, mid);
    const currSlice = monthly.slice(mid);
    const sum = (arr, field) => arr.reduce((a, b) => a + b[field], 0);
    const pRev = sum(prevSlice, "revenue") || 1;
    const cRev = sum(currSlice, "revenue");
    const pProf = sum(prevSlice, "profit") || 1;
    const cProf = sum(currSlice, "profit");
    const pOrd = sum(prevSlice, "orders") || 1;
    const cOrd = sum(currSlice, "orders");
    const pAov = pRev / pOrd;
    const cAov = cRev / (cOrd || 1);

    revenueDelta = Number((((cRev - pRev) / pRev) * 100).toFixed(1));
    profitDelta = Number((((cProf - pProf) / pProf) * 100).toFixed(1));
    ordersDelta = Number((((cOrd - pOrd) / pOrd) * 100).toFixed(1));
    aovDelta = Number((((cAov - pAov) / pAov) * 100).toFixed(1));
  }

  const byCategory = groupSum(sales, (s) => s.category)
    .map((c) => ({ ...c, name: c.key, sharePct: totalRevenue > 0 ? Number(((c.revenue / totalRevenue) * 100).toFixed(1)) : 0 }))
    .sort((a, b) => b.revenue - a.revenue);

  const byRegion = groupSum(sales, (s) => s.region)
    .map((r) => ({ ...r, name: r.key, sharePct: totalRevenue > 0 ? Number(((r.revenue / totalRevenue) * 100).toFixed(1)) : 0 }))
    .sort((a, b) => b.revenue - a.revenue);

  const byChannel = groupSum(sales, (s) => s.channel)
    .map((c) => ({ ...c, name: c.key, sharePct: totalRevenue > 0 ? Number(((c.revenue / totalRevenue) * 100).toFixed(1)) : 0 }))
    .sort((a, b) => b.revenue - a.revenue);

  const byRep = groupSum(sales, (s) => s.salesRep)
    .map((r) => ({ ...r, name: r.key }))
    .sort((a, b) => b.revenue - a.revenue);

  const topProducts = groupSum(sales, (s) => s.product)
    .map((p) => ({ ...p, name: p.key, sharePct: totalRevenue > 0 ? Number(((p.revenue / totalRevenue) * 100).toFixed(1)) : 0 }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  const regions = ["All", ...Array.from(new Set(metaSource.map((s) => s.region))).sort()];
  const categories = ["All", ...Array.from(new Set(metaSource.map((s) => s.category))).sort()];
  const channels = ["All", ...Array.from(new Set(metaSource.map((s) => s.channel))).sort()];

  return {
    kpis: {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalProfit: Number(totalProfit.toFixed(2)),
      totalOrders,
      totalUnits,
      aov: Number(aov.toFixed(2)),
      marginPct: Number(marginPct.toFixed(1)),
      activeCustomers: customers,
      refundRatePct: totalOrders > 0 ? Number(((refunds / totalOrders) * 100).toFixed(1)) : 0,
      deltas: {
        revenue: revenueDelta,
        profit: profitDelta,
        orders: ordersDelta,
        aov: aovDelta,
      },
    },
    monthly,
    byCategory,
    byRegion,
    byChannel,
    byRep,
    topProducts,
    filters: { regions, categories, channels },
  };
}
