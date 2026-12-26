import { AppError } from '../utils/AppError.js';
import {
  getTodayIsoDate,
  getLocalDayStartUtcIso,
  getLocalDayEndUtcIso,
  roundQty,
} from '../utils/date.js';
import { findProductById } from '../repositories/productRepository.js';
import { fetchStoreIntelligenceFacts } from '../repositories/intelligenceQueryRepository.js';
import { computeStoreIntelligence } from './intelligenceService.js';
import {
  fetchStoreCategories,
  fetchSalesHeadersInRange,
  fetchSaleLinesInRange,
  fetchInventoryValuationSummary,
  fetchStockMovementsInRange,
  fetchPurchaseHeadersInRange,
  fetchPurchaseItemsInRange,
  fetchStockoutEventsInRange,
  fetchProductBatchesForDrilldown,
} from '../repositories/analyticsRepository.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function diffDays(fromIsoDate, toIsoDate) {
  const from = Date.parse(`${fromIsoDate}T00:00:00.000Z`);
  const to = Date.parse(`${toIsoDate}T00:00:00.000Z`);
  return Math.round((to - from) / MS_PER_DAY);
}

function subtractDaysIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function roundPct(numerator, denominator) {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function computeDeltaPct(current, previous) {
  if (previous === null || previous === undefined || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/**
 * Converts a UTC ISO timestamp to YYYY-MM-DD in the store's IANA timezone.
 */
export function toStoreLocalDate(utcIso, timeZone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(utcIso));
  } catch {
    return String(utcIso).slice(0, 10);
  }
}

/**
 * Returns the Monday YYYY-MM-DD week start for an ISO date string.
 */
function getWeekStartIso(isoDate) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? 6 : day - 1;
  d.setUTCDate(d.getUTCDate() - offsetToMonday);
  return d.toISOString().slice(0, 10);
}

function getBucketKey(localIsoDate, granularity) {
  if (granularity === 'monthly') return localIsoDate.slice(0, 7);
  if (granularity === 'weekly') return getWeekStartIso(localIsoDate);
  return localIsoDate;
}

export function resolveAnalyticsDateRanges(query, timeZone) {
  const todayIso = getTodayIsoDate(timeZone);
  let dateFrom;
  let dateTo;

  if (query.range === 'custom') {
    dateFrom = query.dateFrom;
    dateTo = query.dateTo;
  } else if (query.range === '7d') {
    dateTo = todayIso;
    dateFrom = subtractDaysIso(todayIso, 6);
  } else if (query.range === '90d') {
    dateTo = todayIso;
    dateFrom = subtractDaysIso(todayIso, 89);
  } else {
    dateTo = todayIso;
    dateFrom = subtractDaysIso(todayIso, 29);
  }

  const periodDays = diffDays(dateFrom, dateTo) + 1;
  const prevDateTo = subtractDaysIso(dateFrom, 1);
  const prevDateFrom = subtractDaysIso(prevDateTo, periodDays - 1);

  let effectiveGranularity = query.granularity;
  if (effectiveGranularity === 'auto') {
    effectiveGranularity = periodDays <= 31 ? 'daily' : periodDays <= 120 ? 'weekly' : 'monthly';
  }

  return {
    timeZone,
    todayIso,
    dateFrom,
    dateTo,
    periodDays,
    prevDateFrom,
    prevDateTo,
    effectiveGranularity,
    startUtcIso: getLocalDayStartUtcIso(dateFrom, timeZone),
    endUtcIso: getLocalDayEndUtcIso(dateTo, timeZone),
    prevStartUtcIso: getLocalDayStartUtcIso(prevDateFrom, timeZone),
    prevEndUtcIso: getLocalDayEndUtcIso(prevDateTo, timeZone),
  };
}

/**
 * Allocates a bill-level discount across line items proportionally using the
 * Largest Remainder Method (Hamilton apportionment) in integer paise.
 *
 * Guarantee: SUM(allocatedDiscountPaise) === billExtraDiscountPaise (zero rounding drift).
 */
export function allocateBillDiscountsHamilton(lines) {
  if (!lines || lines.length === 0) return [];

  const billSubtotal = Number(lines[0].billSubtotalPaise || 0);
  const billDiscount = Number(lines[0].billDiscountPaise || 0);
  const sumLineDiscounts = lines.reduce((s, l) => s + Number(l.lineDiscountPaise || 0), 0);
  const sumLineTotals = lines.reduce((s, l) => s + Number(l.lineTotalPaise || 0), 0);

  // Determine gross line value before bill-level discount consistently:
  // If line_total_paise already excludes line_discount_paise (sum == subtotal - lineDiscounts),
  // grossLine = line_total_paise + line_discount_paise. Otherwise (POS standard), grossLine = line_total_paise.
  const lineTotalsAlreadyNetOfLineDisc =
    sumLineDiscounts > 0 && Math.abs(sumLineTotals + sumLineDiscounts - billSubtotal) <= 1;

  const prepared = lines.map((line) => {
    const lineDisc = Number(line.lineDiscountPaise || 0);
    const grossPaise = lineTotalsAlreadyNetOfLineDisc
      ? Number(line.lineTotalPaise) + lineDisc
      : Number(line.lineTotalPaise);
    const baseAfterLineDisc = Math.max(0, grossPaise - lineDisc);
    return { line, grossPaise, lineDisc, baseAfterLineDisc };
  });

  const extraBillDiscount = Math.max(0, billDiscount - sumLineDiscounts);
  const totalBase = prepared.reduce((s, p) => s + p.baseAfterLineDisc, 0);

  const alloc = prepared.map((p) => {
    if (extraBillDiscount <= 0 || totalBase <= 0) {
      return { ...p, billDiscShare: 0, remainder: 0 };
    }
    const exact = (extraBillDiscount * p.baseAfterLineDisc) / totalBase;
    const floorShare = Math.floor(exact);
    return { ...p, billDiscShare: floorShare, remainder: exact - floorShare };
  });

  if (extraBillDiscount > 0 && totalBase > 0) {
    let remainingPaise =
      extraBillDiscount - alloc.reduce((s, a) => s + a.billDiscShare, 0);
    const order = [...alloc].sort(
      (a, b) => b.remainder - a.remainder || String(a.line.id).localeCompare(String(b.line.id))
    );
    let idx = 0;
    while (remainingPaise > 0 && order.length > 0) {
      order[idx % order.length].billDiscShare += 1;
      remainingPaise -= 1;
      idx += 1;
    }
  }

  return alloc.map((a) => {
    const allocatedDiscountPaise = a.lineDisc + a.billDiscShare;
    const netSalesPaise = a.grossPaise - allocatedDiscountPaise;
    const hasCost = a.line.unitCostPaise !== null && Number.isFinite(a.line.unitCostPaise);
    const cogsPaise = hasCost ? Math.round(a.line.quantity * a.line.unitCostPaise) : 0;
    const grossProfitPaise = netSalesPaise - cogsPaise;

    return {
      ...a.line,
      grossSalesPaise: a.grossPaise,
      allocatedDiscountPaise,
      netSalesPaise,
      hasCost,
      isZeroCost: hasCost && a.line.unitCostPaise === 0,
      cogsPaise,
      grossProfitPaise,
    };
  });
}

function enrichSaleLinesWithProfit(rawLines) {
  const bySale = new Map();
  for (const line of rawLines) {
    if (!bySale.has(line.saleId)) bySale.set(line.saleId, []);
    bySale.get(line.saleId).push(line);
  }
  const enriched = [];
  for (const saleLines of bySale.values()) {
    enriched.push(...allocateBillDiscountsHamilton(saleLines));
  }
  return enriched;
}

function filterLinesByCategory(lines, category) {
  if (!category) return lines;
  const target = category.toLowerCase();
  return lines.filter((l) => l.category.toLowerCase() === target);
}

/**
 * Pure aggregation of KPIs and trend buckets for a period.
 * Uses sale headers for bill counts/totals when unfiltered to guarantee zero join multiplication,
 * and Hamilton-allocated line items for category-filtered totals & exact batch-level COGS.
 */
export function aggregatePeriodAnalytics(headers, rawLines, { timeZone, category = '' } = {}) {
  const allEnriched = enrichSaleLinesWithProfit(rawLines);
  const filteredLines = filterLinesByCategory(allEnriched, category);

  const billIdsSet = new Set();
  let grossSalesPaise = 0;
  let discountsPaise = 0;
  let netSalesPaise = 0;
  let unitsSold = 0;
  let cogsPaise = 0;
  let missingCostLineCount = 0;
  let zeroCostLineCount = 0;

  for (const line of filteredLines) {
    billIdsSet.add(line.saleId);
    unitsSold = roundQty(unitsSold + line.quantity);
    cogsPaise += line.cogsPaise;
    if (!line.hasCost) missingCostLineCount += 1;
    if (line.isZeroCost) zeroCostLineCount += 1;
  }

  let billCount = 0;
  if (!category) {
    for (const h of headers) {
      grossSalesPaise += h.subtotalPaise;
      discountsPaise += h.discountPaise;
      netSalesPaise += h.totalPaise;
      billCount += 1;
    }
  } else {
    for (const line of filteredLines) {
      grossSalesPaise += line.grossSalesPaise;
      discountsPaise += line.allocatedDiscountPaise;
      netSalesPaise += line.netSalesPaise;
    }
    billCount = billIdsSet.size;
  }

  const grossProfitPaise = netSalesPaise - cogsPaise;
  const grossMarginPct = roundPct(grossProfitPaise, netSalesPaise);
  const avgBillValuePaise = billCount > 0 ? Math.round(netSalesPaise / billCount) : 0;

  // Build daily, weekly, and monthly trend maps
  const buildBuckets = (granularity) => {
    const map = new Map();
    const ensure = (key) => {
      if (!map.has(key)) {
        map.set(key, {
          period: key,
          grossSalesPaise: 0,
          discountsPaise: 0,
          netSalesPaise: 0,
          unitsSold: 0,
          cogsPaise: 0,
          grossProfitPaise: 0,
          billIds: new Set(),
        });
      }
      return map.get(key);
    };

    if (!category) {
      for (const h of headers) {
        const key = getBucketKey(toStoreLocalDate(h.soldAt, timeZone), granularity);
        const b = ensure(key);
        b.grossSalesPaise += h.subtotalPaise;
        b.discountsPaise += h.discountPaise;
        b.netSalesPaise += h.totalPaise;
        b.billIds.add(h.id);
      }
      for (const l of filteredLines) {
        const key = getBucketKey(toStoreLocalDate(l.soldAt, timeZone), granularity);
        const b = ensure(key);
        b.unitsSold = roundQty(b.unitsSold + l.quantity);
        b.cogsPaise += l.cogsPaise;
        b.grossProfitPaise += l.grossProfitPaise;
      }
    } else {
      for (const l of filteredLines) {
        const key = getBucketKey(toStoreLocalDate(l.soldAt, timeZone), granularity);
        const b = ensure(key);
        b.grossSalesPaise += l.grossSalesPaise;
        b.discountsPaise += l.allocatedDiscountPaise;
        b.netSalesPaise += l.netSalesPaise;
        b.unitsSold = roundQty(b.unitsSold + l.quantity);
        b.cogsPaise += l.cogsPaise;
        b.grossProfitPaise += l.grossProfitPaise;
        b.billIds.add(l.saleId);
      }
    }

    return [...map.values()]
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((b) => ({
        period: b.period,
        grossSalesPaise: b.grossSalesPaise,
        discountsPaise: b.discountsPaise,
        netSalesPaise: b.netSalesPaise,
        revenuePaise: b.netSalesPaise,
        unitsSold: b.unitsSold,
        billCount: b.billIds.size,
        avgBillValuePaise: b.billIds.size > 0 ? Math.round(b.netSalesPaise / b.billIds.size) : 0,
        cogsPaise: b.cogsPaise,
        grossProfitPaise: b.grossProfitPaise,
        grossMarginPct: roundPct(b.grossProfitPaise, b.netSalesPaise),
      }));
  };

  return {
    kpis: {
      grossSalesPaise,
      discountsPaise,
      netSalesPaise,
      billCount,
      avgBillValuePaise,
      unitsSold,
      cogsPaise,
      grossProfitPaise,
      grossMarginPct,
      costDataComplete: missingCostLineCount === 0,
      missingCostLineCount,
      zeroCostLineCount,
      profitBasis: 'gross_profit_before_tax_and_opex',
    },
    trends: {
      daily: buildBuckets('daily'),
      weekly: buildBuckets('weekly'),
      monthly: buildBuckets('monthly'),
    },
    filteredLines,
  };
}

function buildComparison(current, previous) {
  return {
    grossSalesDeltaPct: computeDeltaPct(current.grossSalesPaise, previous.grossSalesPaise),
    discountsDeltaPct: computeDeltaPct(current.discountsPaise, previous.discountsPaise),
    netSalesDeltaPct: computeDeltaPct(current.netSalesPaise, previous.netSalesPaise),
    billCountDeltaPct: computeDeltaPct(current.billCount, previous.billCount),
    avgBillValueDeltaPct: computeDeltaPct(current.avgBillValuePaise, previous.avgBillValuePaise),
    unitsSoldDeltaPct: computeDeltaPct(current.unitsSold, previous.unitsSold),
    grossProfitDeltaPct: computeDeltaPct(current.grossProfitPaise, previous.grossProfitPaise),
    grossMarginDeltaPts:
      current.grossMarginPct !== null && previous.grossMarginPct !== null
        ? Math.round((current.grossMarginPct - previous.grossMarginPct) * 10) / 10
        : null,
  };
}

export async function getAnalyticsOverview(db, auth, query, preloaded = {}) {
  const ranges =
    preloaded.ranges ?? resolveAnalyticsDateRanges(query, auth.store?.timezone || 'Asia/Kolkata');
  const [
    categories,
    currHeaders,
    currLines,
    prevHeaders,
    prevLines,
    stockoutRows,
  ] = await Promise.all([
    preloaded.categories ?? fetchStoreCategories(db, auth.storeId),
    preloaded.currHeaders ??
      fetchSalesHeadersInRange(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
    preloaded.currLines ??
      fetchSaleLinesInRange(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
    preloaded.prevHeaders ??
      fetchSalesHeadersInRange(db, auth.storeId, ranges.prevStartUtcIso, ranges.prevEndUtcIso),
    preloaded.prevLines ??
      fetchSaleLinesInRange(db, auth.storeId, ranges.prevStartUtcIso, ranges.prevEndUtcIso),
    preloaded.stockoutRows ??
      fetchStockoutEventsInRange(
        db,
        auth.storeId,
        ranges.startUtcIso,
        ranges.endUtcIso,
        query.category
      ),
  ]);

  const current = aggregatePeriodAnalytics(currHeaders, currLines, {
    timeZone: ranges.timeZone,
    category: query.category,
  });
  const previous = aggregatePeriodAnalytics(prevHeaders, prevLines, {
    timeZone: ranges.timeZone,
    category: query.category,
  });

  // Payment breakdown (when unfiltered; otherwise proportional note in UI)
  const paymentMap = new Map();
  if (!query.category) {
    for (const h of currHeaders) {
      const entry = paymentMap.get(h.paymentMethod) || {
        paymentMethod: h.paymentMethod,
        billCount: 0,
        netSalesPaise: 0,
      };
      entry.billCount += 1;
      entry.netSalesPaise += h.totalPaise;
      paymentMap.set(h.paymentMethod, entry);
    }
  }

  let confirmedMissedQty = 0;
  let shelfEmptyObservationCount = 0;
  let quantifiedRequestCount = 0;
  for (const ev of stockoutRows) {
    if (ev.requestedQty !== null) {
      quantifiedRequestCount += 1;
      confirmedMissedQty = roundQty(
        confirmedMissedQty + Math.max(0, ev.requestedQty - ev.fulfilledQty)
      );
    } else if (ev.eventType === 'shelf_empty') {
      shelfEmptyObservationCount += 1;
    }
  }

  return {
    meta: {
      range: query.range,
      dateFrom: ranges.dateFrom,
      dateTo: ranges.dateTo,
      periodDays: ranges.periodDays,
      prevDateFrom: ranges.prevDateFrom,
      prevDateTo: ranges.prevDateTo,
      timeZone: ranges.timeZone,
      category: query.category || null,
      effectiveGranularity: ranges.effectiveGranularity,
      categories,
    },
    kpis: current.kpis,
    previousKpis: previous.kpis,
    comparison: buildComparison(current.kpis, previous.kpis),
    trends: current.trends,
    paymentBreakdown: [...paymentMap.values()].sort((a, b) => b.netSalesPaise - a.netSalesPaise),
    stockoutSummary: {
      totalEvents: stockoutRows.length,
      quantifiedRequestCount,
      confirmedMissedQty,
      shelfEmptyObservationCount,
    },
  };
}

export async function getProductAndCategoryAnalytics(db, auth, query, preloaded = {}) {
  const ranges =
    preloaded.ranges ?? resolveAnalyticsDateRanges(query, auth.store?.timezone || 'Asia/Kolkata');
  const [currLines, prevLines, intelFacts] = await Promise.all([
    preloaded.currLines ??
      fetchSaleLinesInRange(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
    preloaded.prevLines ??
      fetchSaleLinesInRange(db, auth.storeId, ranges.prevStartUtcIso, ranges.prevEndUtcIso),
    preloaded.intelFacts ??
      fetchStoreIntelligenceFacts(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
  ]);

  const currAgg = aggregatePeriodAnalytics([], currLines, {
    timeZone: ranges.timeZone,
    category: query.category,
  });
  const prevAgg = aggregatePeriodAnalytics([], prevLines, {
    timeZone: ranges.timeZone,
    category: query.category,
  });

  // Aggregate current & previous by product
  const prodMap = new Map();
  for (const line of currAgg.filteredLines) {
    if (!prodMap.has(line.productId)) {
      prodMap.set(line.productId, {
        productId: line.productId,
        name: line.productName,
        sku: line.productSku,
        category: line.category,
        unit: line.productUnit,
        isActive: line.productIsActive,
        netSalesPaise: 0,
        grossSalesPaise: 0,
        discountsPaise: 0,
        unitsSold: 0,
        cogsPaise: 0,
        grossProfitPaise: 0,
        missingCostLines: 0,
        prevNetSalesPaise: 0,
        prevUnitsSold: 0,
      });
    }
    const p = prodMap.get(line.productId);
    p.netSalesPaise += line.netSalesPaise;
    p.grossSalesPaise += line.grossSalesPaise;
    p.discountsPaise += line.allocatedDiscountPaise;
    p.unitsSold = roundQty(p.unitsSold + line.quantity);
    p.cogsPaise += line.cogsPaise;
    p.grossProfitPaise += line.grossProfitPaise;
    if (!line.hasCost) p.missingCostLines += 1;
  }

  for (const line of prevAgg.filteredLines) {
    if (!prodMap.has(line.productId)) {
      prodMap.set(line.productId, {
        productId: line.productId,
        name: line.productName,
        sku: line.productSku,
        category: line.category,
        unit: line.productUnit,
        isActive: line.productIsActive,
        netSalesPaise: 0,
        grossSalesPaise: 0,
        discountsPaise: 0,
        unitsSold: 0,
        cogsPaise: 0,
        grossProfitPaise: 0,
        missingCostLines: 0,
        prevNetSalesPaise: 0,
        prevUnitsSold: 0,
      });
    }
    const p = prodMap.get(line.productId);
    p.prevNetSalesPaise += line.netSalesPaise;
    p.prevUnitsSold = roundQty(p.prevUnitsSold + line.quantity);
  }

  const productsList = [...prodMap.values()].map((p) => ({
    ...p,
    grossMarginPct: roundPct(p.grossProfitPaise, p.netSalesPaise),
    costDataComplete: p.missingCostLines === 0,
    deltaRevenuePaise: p.netSalesPaise - p.prevNetSalesPaise,
    deltaUnits: roundQty(p.unitsSold - p.prevUnitsSold),
    deltaRevenuePct: computeDeltaPct(p.netSalesPaise, p.prevNetSalesPaise),
  }));

  const activeWithSales = productsList.filter((p) => p.netSalesPaise > 0 || p.unitsSold > 0);
  const topByRevenue = [...activeWithSales]
    .sort((a, b) => b.netSalesPaise - a.netSalesPaise)
    .slice(0, 10);
  const topByQuantity = [...activeWithSales]
    .sort((a, b) => b.unitsSold - a.unitsSold)
    .slice(0, 10);
  const topByProfit = [...activeWithSales]
    .sort((a, b) => b.grossProfitPaise - a.grossProfitPaise)
    .slice(0, 10);

  const trendingUp = productsList
    .filter((p) => p.deltaRevenuePaise > 0)
    .sort((a, b) => b.deltaRevenuePaise - a.deltaRevenuePaise)
    .slice(0, 10);
  const trendingDown = productsList
    .filter((p) => p.deltaRevenuePaise < 0)
    .sort((a, b) => a.deltaRevenuePaise - b.deltaRevenuePaise)
    .slice(0, 10);

  // Slow-moving products from Phase 6.1 intelligence (respects observed history & excludes expired/quarantined)
  const intel =
    preloaded.intelComputed ??
    computeStoreIntelligence(intelFacts, {
      todayIso: ranges.todayIso,
      lookbackDays: Math.max(7, Math.min(90, ranges.periodDays)),
      expiryHorizonDays: 14,
    });
  const slowMoving = intel.overstockItems
    .filter((o) => {
      if (!query.category) return true;
      const matched = intelFacts.products.find((p) => p.id === o.productId);
      return matched && matched.category.toLowerCase() === query.category.toLowerCase();
    })
    .slice(0, 15);

  // Category Analytics
  const catMap = new Map();
  let totalCatNetSales = 0;
  for (const line of currAgg.filteredLines) {
    if (!catMap.has(line.category)) {
      catMap.set(line.category, {
        category: line.category,
        grossSalesPaise: 0,
        discountsPaise: 0,
        netSalesPaise: 0,
        unitsSold: 0,
        cogsPaise: 0,
        grossProfitPaise: 0,
      });
    }
    const c = catMap.get(line.category);
    c.grossSalesPaise += line.grossSalesPaise;
    c.discountsPaise += line.allocatedDiscountPaise;
    c.netSalesPaise += line.netSalesPaise;
    c.unitsSold = roundQty(c.unitsSold + line.quantity);
    c.cogsPaise += line.cogsPaise;
    c.grossProfitPaise += line.grossProfitPaise;
    totalCatNetSales += line.netSalesPaise;
  }

  const categories = [...catMap.values()]
    .map((c) => ({
      ...c,
      grossMarginPct: roundPct(c.grossProfitPaise, c.netSalesPaise),
      revenueSharePct: roundPct(c.netSalesPaise, totalCatNetSales) ?? 0,
    }))
    .sort((a, b) => b.netSalesPaise - a.netSalesPaise);

  return {
    meta: {
      dateFrom: ranges.dateFrom,
      dateTo: ranges.dateTo,
      prevDateFrom: ranges.prevDateFrom,
      prevDateTo: ranges.prevDateTo,
      category: query.category || null,
      profitBasis: 'gross_profit_before_tax_and_opex',
    },
    topByRevenue,
    topByQuantity,
    topByProfit,
    trendingUp,
    trendingDown,
    slowMoving,
    categories,
  };
}

export async function getProductDrilldown(db, auth, productId, query) {
  const product = await findProductById(db, auth.storeId, productId);
  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
  }

  const ranges = resolveAnalyticsDateRanges(query, auth.store?.timezone || 'Asia/Kolkata');
  const [currLines, prevLines, batches, stockouts] = await Promise.all([
    fetchSaleLinesInRange(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
    fetchSaleLinesInRange(db, auth.storeId, ranges.prevStartUtcIso, ranges.prevEndUtcIso),
    fetchProductBatchesForDrilldown(db, auth.storeId, productId),
    fetchStockoutEventsInRange(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
  ]);

  const currProdLines = enrichSaleLinesWithProfit(currLines).filter(
    (l) => l.productId === productId
  );
  const prevProdLines = enrichSaleLinesWithProfit(prevLines).filter(
    (l) => l.productId === productId
  );
  const prodStockouts = stockouts.filter((s) => s.productId === productId);

  const summarize = (lines) => {
    const bills = new Set();
    let grossSalesPaise = 0;
    let discountsPaise = 0;
    let netSalesPaise = 0;
    let unitsSold = 0;
    let cogsPaise = 0;
    let missingCostLineCount = 0;
    for (const l of lines) {
      bills.add(l.saleId);
      grossSalesPaise += l.grossSalesPaise;
      discountsPaise += l.allocatedDiscountPaise;
      netSalesPaise += l.netSalesPaise;
      unitsSold = roundQty(unitsSold + l.quantity);
      cogsPaise += l.cogsPaise;
      if (!l.hasCost) missingCostLineCount += 1;
    }
    const grossProfitPaise = netSalesPaise - cogsPaise;
    return {
      grossSalesPaise,
      discountsPaise,
      netSalesPaise,
      unitsSold,
      billCount: bills.size,
      cogsPaise,
      grossProfitPaise,
      grossMarginPct: roundPct(grossProfitPaise, netSalesPaise),
      costDataComplete: missingCostLineCount === 0,
    };
  };

  const dailyMap = new Map();
  for (const l of currProdLines) {
    const day = toStoreLocalDate(l.soldAt, ranges.timeZone);
    if (!dailyMap.has(day)) {
      dailyMap.set(day, { period: day, netSalesPaise: 0, unitsSold: 0, grossProfitPaise: 0 });
    }
    const d = dailyMap.get(day);
    d.netSalesPaise += l.netSalesPaise;
    d.unitsSold = roundQty(d.unitsSold + l.quantity);
    d.grossProfitPaise += l.grossProfitPaise;
  }

  let confirmedMissedQty = 0;
  let shelfEmptyObservationCount = 0;
  for (const s of prodStockouts) {
    if (s.requestedQty !== null) {
      confirmedMissedQty = roundQty(
        confirmedMissedQty + Math.max(0, s.requestedQty - s.fulfilledQty)
      );
    } else if (s.eventType === 'shelf_empty') {
      shelfEmptyObservationCount += 1;
    }
  }

  const currentSummary = summarize(currProdLines);
  const previousSummary = summarize(prevProdLines);

  return {
    meta: { dateFrom: ranges.dateFrom, dateTo: ranges.dateTo, timeZone: ranges.timeZone },
    product,
    summary: currentSummary,
    previousSummary,
    comparison: buildComparison(
      { ...currentSummary, avgBillValuePaise: 0 },
      { ...previousSummary, avgBillValuePaise: 0 }
    ),
    dailyTrend: [...dailyMap.values()].sort((a, b) => a.period.localeCompare(b.period)),
    batches: batches.map((b) => ({
      ...b,
      isExpired:
        b.status === 'expired' || (b.expiryDate !== null && b.expiryDate < ranges.todayIso),
    })),
    stockoutSummary: {
      totalEvents: prodStockouts.length,
      confirmedMissedQty,
      shelfEmptyObservationCount,
    },
  };
}

export async function getOperationsAnalytics(db, auth, query, preloaded = {}) {
  const ranges =
    preloaded.ranges ?? resolveAnalyticsDateRanges(query, auth.store?.timezone || 'Asia/Kolkata');
  const [
    inventoryVal,
    movements,
    purchaseHeaders,
    purchaseItems,
    stockoutEvents,
    intelFacts,
  ] = await Promise.all([
    preloaded.inventoryVal ??
      fetchInventoryValuationSummary(db, auth.storeId, ranges.todayIso, query.category),
    preloaded.movements ??
      fetchStockMovementsInRange(
        db,
        auth.storeId,
        ranges.startUtcIso,
        ranges.endUtcIso,
        query.category
      ),
    preloaded.purchaseHeaders ??
      fetchPurchaseHeadersInRange(db, auth.storeId, ranges.dateFrom, ranges.dateTo),
    preloaded.purchaseItems ??
      fetchPurchaseItemsInRange(
        db,
        auth.storeId,
        ranges.dateFrom,
        ranges.dateTo,
        query.category
      ),
    preloaded.stockoutEvents ??
      fetchStockoutEventsInRange(
        db,
        auth.storeId,
        ranges.startUtcIso,
        ranges.endUtcIso,
        query.category
      ),
    preloaded.intelFacts ??
      fetchStoreIntelligenceFacts(db, auth.storeId, ranges.startUtcIso, ranges.endUtcIso),
  ]);

  // Reuse Phase 6.1 deterministic intelligence engine for Capital-at-Risk & Reorder counts
  const lookbackForIntel = Math.max(7, Math.min(90, ranges.periodDays));
  const intel =
    preloaded.intelComputed ??
    computeStoreIntelligence(intelFacts, {
      todayIso: ranges.todayIso,
      lookbackDays: lookbackForIntel,
      expiryHorizonDays: 14,
    });

  // Daily stock movement trends & expiry write-off totals
  const movementMap = new Map();
  let expiryWriteOffQty = 0;
  let expiryWriteOffValuePaise = 0;

  for (const m of movements) {
    const day = toStoreLocalDate(m.createdAt, ranges.timeZone);
    if (!movementMap.has(day)) {
      movementMap.set(day, {
        period: day,
        inflowQty: 0,
        saleOutflowQty: 0,
        writeOffQty: 0,
        adjustmentNetQty: 0,
      });
    }
    const bucket = movementMap.get(day);
    if (m.movementType === 'purchase_receipt' || m.movementType === 'opening_stock' || m.movementType === 'customer_return') {
      bucket.inflowQty = roundQty(bucket.inflowQty + Math.max(0, m.quantityDelta));
    } else if (m.movementType === 'sale_deduction') {
      bucket.saleOutflowQty = roundQty(bucket.saleOutflowQty + Math.abs(m.quantityDelta));
    } else if (m.movementType === 'expiry_writeoff' || m.movementType === 'damage_writeoff') {
      const absQty = Math.abs(m.quantityDelta);
      bucket.writeOffQty = roundQty(bucket.writeOffQty + absQty);
      if (m.movementType === 'expiry_writeoff') {
        expiryWriteOffQty = roundQty(expiryWriteOffQty + absQty);
        if (m.unitCostPaise !== null) {
          expiryWriteOffValuePaise += Math.round(absQty * m.unitCostPaise);
        }
      }
    } else {
      bucket.adjustmentNetQty = roundQty(bucket.adjustmentNetQty + m.quantityDelta);
    }
  }

  // Purchasing analytics (zero join multiplication!)
  const purchaseTrendMap = new Map();
  const supplierMap = new Map();
  let totalPurchaseSpendPaise = 0;
  let totalPurchaseQty = 0;

  if (!query.category) {
    for (const po of purchaseHeaders) {
      totalPurchaseSpendPaise += po.totalCostPaise;
      const t = purchaseTrendMap.get(po.purchasedAt) || {
        period: po.purchasedAt,
        spendPaise: 0,
        quantityReceived: 0,
        purchaseCount: 0,
      };
      t.spendPaise += po.totalCostPaise;
      t.purchaseCount += 1;
      purchaseTrendMap.set(po.purchasedAt, t);

      const s = supplierMap.get(po.supplierId) || {
        supplierId: po.supplierId,
        supplierName: po.supplierName,
        leadTimeDays: po.leadTimeDays,
        purchaseCount: 0,
        totalSpendPaise: 0,
        totalQtyReceived: 0,
      };
      s.purchaseCount += 1;
      s.totalSpendPaise += po.totalCostPaise;
      supplierMap.set(po.supplierId, s);
    }
    for (const pi of purchaseItems) {
      totalPurchaseQty = roundQty(totalPurchaseQty + pi.quantity);
      const t = purchaseTrendMap.get(pi.purchasedDate) || {
        period: pi.purchasedDate,
        spendPaise: 0,
        quantityReceived: 0,
        purchaseCount: 0,
      };
      t.quantityReceived = roundQty(t.quantityReceived + pi.quantity);
      purchaseTrendMap.set(pi.purchasedDate, t);

      if (supplierMap.has(pi.supplierId)) {
        const s = supplierMap.get(pi.supplierId);
        s.totalQtyReceived = roundQty(s.totalQtyReceived + pi.quantity);
      }
    }
  } else {
    const poIdsSeen = new Set();
    for (const pi of purchaseItems) {
      totalPurchaseSpendPaise += pi.lineTotalPaise;
      totalPurchaseQty = roundQty(totalPurchaseQty + pi.quantity);
      const t = purchaseTrendMap.get(pi.purchasedDate) || {
        period: pi.purchasedDate,
        spendPaise: 0,
        quantityReceived: 0,
        purchaseCount: 0,
      };
      t.spendPaise += pi.lineTotalPaise;
      t.quantityReceived = roundQty(t.quantityReceived + pi.quantity);
      purchaseTrendMap.set(pi.purchasedDate, t);

      const s = supplierMap.get(pi.supplierId) || {
        supplierId: pi.supplierId,
        supplierName: pi.supplierName,
        leadTimeDays: pi.leadTimeDays,
        purchaseCount: 0,
        totalSpendPaise: 0,
        totalQtyReceived: 0,
        _poIds: new Set(),
      };
      s.totalSpendPaise += pi.lineTotalPaise;
      s.totalQtyReceived = roundQty(s.totalQtyReceived + pi.quantity);
      if (!poIdsSeen.has(pi.purchaseId)) {
        poIdsSeen.add(pi.purchaseId);
        t.purchaseCount += 1;
      }
      if (s._poIds && !s._poIds.has(pi.purchaseId)) {
        s._poIds.add(pi.purchaseId);
        s.purchaseCount += 1;
      }
      supplierMap.set(pi.supplierId, s);
    }
  }

  const prodPurchaseMap = new Map();
  for (const pi of purchaseItems) {
    const entry = prodPurchaseMap.get(pi.productId) || {
      productId: pi.productId,
      productName: pi.productName,
      productSku: pi.productSku,
      productUnit: pi.productUnit,
      purchaseCount: 0,
      totalQty: 0,
      totalSpendPaise: 0,
      _poIds: new Set(),
    };
    entry.totalQty = roundQty(entry.totalQty + pi.quantity);
    entry.totalSpendPaise += pi.lineTotalPaise;
    entry._poIds.add(pi.purchaseId);
    entry.purchaseCount = entry._poIds.size;
    prodPurchaseMap.set(pi.productId, entry);
  }

  // Stockout analytics (strictly separating confirmed vs observations vs low-confidence estimate)
  const stockoutProdMap = new Map();
  let totalEvents = 0;
  let quantifiedRequestCount = 0;
  let confirmedMissedQty = 0;
  let shelfEmptyObservationCount = 0;
  let unquantifiedEventCount = 0;
  let estimatedMissedDemandQty = 0;

  for (const ev of stockoutEvents) {
    totalEvents += 1;
    const entry = stockoutProdMap.get(ev.productId) || {
      productId: ev.productId,
      productName: ev.productName,
      productSku: ev.productSku,
      productUnit: ev.productUnit,
      eventCount: 0,
      quantifiedRequestCount: 0,
      confirmedMissedQty: 0,
      shelfEmptyObservationCount: 0,
      unquantifiedEventCount: 0,
    };
    entry.eventCount += 1;

    if (ev.requestedQty !== null) {
      const missed = roundQty(Math.max(0, ev.requestedQty - ev.fulfilledQty));
      quantifiedRequestCount += 1;
      confirmedMissedQty = roundQty(confirmedMissedQty + missed);
      entry.quantifiedRequestCount += 1;
      entry.confirmedMissedQty = roundQty(entry.confirmedMissedQty + missed);
    } else {
      unquantifiedEventCount += 1;
      entry.unquantifiedEventCount += 1;
      if (ev.eventType === 'shelf_empty') {
        shelfEmptyObservationCount += 1;
        entry.shelfEmptyObservationCount += 1;
      }
    }
    stockoutProdMap.set(ev.productId, entry);
  }

  const topUnavailableProducts = [...stockoutProdMap.values()]
    .map((p) => {
      const soldInWindow = intelFacts.salesByProduct.get(p.productId) || 0;
      const dailyVel = roundQty(soldInWindow / lookbackForIntel);
      // Low-confidence estimate ONLY for unquantified shelf-empty sightings with observed demand
      const estMissed =
        p.shelfEmptyObservationCount > 0 && dailyVel > 0
          ? roundQty(p.shelfEmptyObservationCount * dailyVel)
          : 0;
      estimatedMissedDemandQty = roundQty(estimatedMissedDemandQty + estMissed);
      return {
        ...p,
        observedDailyVelocity: dailyVel,
        estimatedMissedDemandQty: estMissed,
        estimateConfidence: estMissed > 0 ? 'low' : 'none',
      };
    })
    .sort((a, b) => b.eventCount - a.eventCount || b.confirmedMissedQty - a.confirmedMissedQty)
    .slice(0, 10);

  return {
    meta: {
      dateFrom: ranges.dateFrom,
      dateTo: ranges.dateTo,
      periodDays: ranges.periodDays,
      timeZone: ranges.timeZone,
      category: query.category || null,
    },
    inventory: {
      ...inventoryVal,
      capitalAtRiskPaise: intel.summary.totalCapitalAtRiskPaise,
      overstockValuePaise: intel.summary.totalOverstockValuePaise,
      reorderRecommendationCount: intel.summary.reorderSuggestionCount,
      expiryWriteOffQty,
      expiryWriteOffValuePaise,
      stockMovementTrends: [...movementMap.values()].sort((a, b) =>
        a.period.localeCompare(b.period)
      ),
    },
    purchasing: {
      totalSpendPaise: totalPurchaseSpendPaise,
      totalQtyReceived: totalPurchaseQty,
      purchaseCount: query.category
        ? new Set(purchaseItems.map((i) => i.purchaseId)).size
        : purchaseHeaders.length,
      purchaseTrends: [...purchaseTrendMap.values()].sort((a, b) =>
        a.period.localeCompare(b.period)
      ),
      bySupplier: [...supplierMap.values()]
        .map(({ _poIds, ...s }) => ({
          ...s,
          spendSharePct: roundPct(s.totalSpendPaise, totalPurchaseSpendPaise) ?? 0,
        }))
        .sort((a, b) => b.totalSpendPaise - a.totalSpendPaise),
      topPurchasedProducts: [...prodPurchaseMap.values()]
        .map(({ _poIds, ...p }) => p)
        .sort((a, b) => b.totalSpendPaise - a.totalSpendPaise)
        .slice(0, 10),
    },
    stockouts: {
      summary: {
        totalEvents,
        quantifiedRequestCount,
        confirmedMissedQty,
        shelfEmptyObservationCount,
        unquantifiedEventCount,
        estimatedMissedDemandQty,
        estimateConfidence: estimatedMissedDemandQty > 0 ? 'low' : 'none',
        estimateBasis: 'unquantified_shelf_empty_count × avg_daily_velocity (never added to sales or reorder targets)',
      },
      topUnavailableProducts,
    },
  };
}
