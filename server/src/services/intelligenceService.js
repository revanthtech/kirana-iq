import crypto from 'node:crypto';
import { getTodayIsoDate, roundQty } from '../utils/date.js';
import { fetchStoreIntelligenceFacts } from '../repositories/intelligenceQueryRepository.js';
import {
  findOpenAlertByKey,
  insertAlert,
  updateAlertDetails,
} from '../repositories/alertRepository.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function formatPaiseShort(paise) {
  return `₹${(Number(paise || 0) / 100).toFixed(2)}`;
}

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

/**
 * Pure deterministic calculation of store intelligence, alerts, and Capital-at-Risk metrics.
 * Never mutates the database and never fabricates data.
 */
export function computeStoreIntelligence(
  facts,
  { todayIso, lookbackDays = 30, expiryHorizonDays = 14 }
) {
  const batchesByProduct = new Map();
  for (const batch of facts.batches) {
    if (!batchesByProduct.has(batch.productId)) batchesByProduct.set(batch.productId, []);
    batchesByProduct.get(batch.productId).push(batch);
  }

  const expiryItems = [];
  const reorderSuggestions = [];
  const overstockItems = [];
  const generatedAlerts = [];

  let totalCapitalAtRiskPaise = 0;
  let totalExpiredValuePaise = 0;
  let totalOverstockValuePaise = 0;
  let totalMissedDemandQty = 0;
  let totalMissedDemandEvents = 0;

  for (const product of facts.products) {
    const productBatches = batchesByProduct.get(product.id) || [];
    const soldQty = facts.salesByProduct.get(product.id) || 0;
    const dailyVelocity = roundQty(soldQty / lookbackDays);
    const stockoutInfo = facts.stockoutsByProduct.get(product.id) || {
      eventCount: 0,
      missedQty: 0,
    };

    totalMissedDemandEvents += stockoutInfo.eventCount;
    totalMissedDemandQty = roundQty(totalMissedDemandQty + stockoutInfo.missedQty);

    let sellableQty = 0;
    let sellableCostValuePaise = 0;

    for (const batch of productBatches) {
      const daysUntilExpiry = batch.expiryDate ? diffDays(todayIso, batch.expiryDate) : null;
      const isExpired =
        batch.status === 'expired' || (daysUntilExpiry !== null && daysUntilExpiry < 0);

      // Cost-floor discount guidance: max % discount without selling below batch purchase cost
      const maxDiscountPctWithoutLoss =
        product.sellingPricePaise > batch.unitCostPaise && product.sellingPricePaise > 0
          ? Math.floor(
              ((product.sellingPricePaise - batch.unitCostPaise) / product.sellingPricePaise) * 100
            )
          : 0;

      if (isExpired && batch.remainingQty > 0) {
        const capitalAtRiskPaise = Math.round(batch.remainingQty * batch.unitCostPaise);
        totalExpiredValuePaise += capitalAtRiskPaise;

        expiryItems.push({
          batchId: batch.id,
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          productUnit: product.unit,
          category: product.category,
          batchCode: batch.batchCode,
          expiryDate: batch.expiryDate,
          daysUntilExpiry,
          remainingQty: batch.remainingQty,
          dailyVelocity,
          projectedUnsoldQty: batch.remainingQty,
          unitCostPaise: batch.unitCostPaise,
          sellingPricePaise: product.sellingPricePaise,
          capitalAtRiskPaise,
          maxDiscountPctWithoutLoss: 0,
          riskCategory: 'expired',
        });

        generatedAlerts.push({
          productId: product.id,
          batchId: batch.id,
          alertType: 'expired_stock',
          severity: 'critical',
          title: `Expired batch: ${product.name} (${batch.batchCode})`,
          recommendedAction: `Write off ${batch.remainingQty} ${product.unit} via Inventory → Adjust.`,
          explanation: `Batch ${batch.batchCode} expired on ${batch.expiryDate || 'past date'} with ${batch.remainingQty} ${product.unit} remaining (${formatPaiseShort(capitalAtRiskPaise)} at purchase cost). Excluded from sellable POS stock.`,
          metricsSnapshot: {
            riskCategory: 'expired',
            batchCode: batch.batchCode,
            expiryDate: batch.expiryDate,
            daysUntilExpiry,
            remainingQty: batch.remainingQty,
            unitCostPaise: batch.unitCostPaise,
            capitalAtRiskPaise,
            lookbackDays,
          },
        });
        continue;
      }

      if (batch.status === 'active' && batch.remainingQty > 0) {
        sellableQty = roundQty(sellableQty + batch.remainingQty);
        sellableCostValuePaise += Math.round(batch.remainingQty * batch.unitCostPaise);

        if (daysUntilExpiry !== null && daysUntilExpiry <= expiryHorizonDays) {
          const expectedSalesBeforeExpiry = roundQty(dailyVelocity * Math.max(0, daysUntilExpiry));
          const projectedUnsoldQty = roundQty(
            Math.max(0, batch.remainingQty - expectedSalesBeforeExpiry)
          );

          if (projectedUnsoldQty > 0) {
            const capitalAtRiskPaise = Math.round(projectedUnsoldQty * batch.unitCostPaise);
            totalCapitalAtRiskPaise += capitalAtRiskPaise;

            const severity =
              daysUntilExpiry <= 3 || capitalAtRiskPaise >= 150000
                ? 'critical'
                : daysUntilExpiry <= 7 || capitalAtRiskPaise >= 50000
                ? 'high'
                : 'medium';

            const discountHint =
              maxDiscountPctWithoutLoss > 0
                ? `You can discount up to ${maxDiscountPctWithoutLoss}% (cost floor ${formatPaiseShort(batch.unitCostPaise)}) without selling below purchase cost.`
                : `Unit cost (${formatPaiseShort(batch.unitCostPaise)}) is near or above selling price (${formatPaiseShort(product.sellingPricePaise)}); prioritize rapid clearance.`;

            expiryItems.push({
              batchId: batch.id,
              productId: product.id,
              productName: product.name,
              productSku: product.sku,
              productUnit: product.unit,
              category: product.category,
              batchCode: batch.batchCode,
              expiryDate: batch.expiryDate,
              daysUntilExpiry,
              remainingQty: batch.remainingQty,
              dailyVelocity,
              projectedUnsoldQty,
              unitCostPaise: batch.unitCostPaise,
              sellingPricePaise: product.sellingPricePaise,
              capitalAtRiskPaise,
              maxDiscountPctWithoutLoss,
              riskCategory: 'expiry_risk',
            });

            generatedAlerts.push({
              productId: product.id,
              batchId: batch.id,
              alertType: 'expiry_risk',
              severity,
              title: `Expiry risk: ${product.name} (${formatPaiseShort(capitalAtRiskPaise)} at risk)`,
              recommendedAction:
                maxDiscountPctWithoutLoss > 0
                  ? `Run up to ${maxDiscountPctWithoutLoss}% clearance discount and pause reorders for this SKU.`
                  : `Move batch ${batch.batchCode} to front shelf for clearance and pause reorders.`,
              explanation: `At ${dailyVelocity} ${product.unit}/day (${lookbackDays}d velocity), ~${projectedUnsoldQty} of ${batch.remainingQty} ${product.unit} may remain unsold when batch ${batch.batchCode} expires on ${batch.expiryDate} (${daysUntilExpiry}d left). ${discountHint}`,
              metricsSnapshot: {
                riskCategory: 'expiry_risk',
                batchCode: batch.batchCode,
                expiryDate: batch.expiryDate,
                daysUntilExpiry,
                remainingQty: batch.remainingQty,
                dailyVelocity,
                projectedUnsoldQty,
                unitCostPaise: batch.unitCostPaise,
                sellingPricePaise: product.sellingPricePaise,
                capitalAtRiskPaise,
                maxDiscountPctWithoutLoss,
                lookbackDays,
              },
            });
          }
        }
      }
    }

    // Coverage, Reorder Recommendation, & Missed Demand integration
    const daysOfStock = dailyVelocity > 0 ? roundQty(sellableQty / dailyVelocity) : null;
    const coverTargetDays = Math.max(product.leadTimeDays + 7, 14);
    const hasLowStock = sellableQty <= product.reorderLevel;
    const hasStockoutRisk =
      dailyVelocity > 0 && daysOfStock !== null && daysOfStock <= product.leadTimeDays + 3;
    const hasMissedDemandPressure = stockoutInfo.missedQty > 0 && sellableQty <= product.reorderLevel * 1.5;

    if (hasLowStock || hasStockoutRisk || hasMissedDemandPressure) {
      const demandTarget =
        Math.max(product.reorderLevel * 2, dailyVelocity * coverTargetDays) + stockoutInfo.missedQty;
      const recommendedOrderQty = Math.max(1, Math.ceil(demandTarget - sellableQty));
      const estimatedOrderCostHint =
        productBatches.length > 0
          ? Math.round(recommendedOrderQty * productBatches[0].unitCostPaise)
          : Math.round(recommendedOrderQty * product.sellingPricePaise * 0.8);

      const alertType =
        sellableQty <= 0 || stockoutInfo.missedQty > 0
          ? 'stockout_risk'
          : hasLowStock
          ? 'low_stock'
          : 'reorder_recommendation';

      const severity =
        sellableQty <= 0
          ? 'critical'
          : hasStockoutRisk || stockoutInfo.missedQty > 0
          ? 'high'
          : 'medium';

      reorderSuggestions.push({
        productId: product.id,
        productName: product.name,
        productSku: product.sku,
        productUnit: product.unit,
        supplierId: product.supplierId,
        supplierName: product.supplierName,
        leadTimeDays: product.leadTimeDays,
        sellableQty,
        reorderLevel: product.reorderLevel,
        dailyVelocity,
        daysOfStock,
        missedDemandQty: stockoutInfo.missedQty,
        recommendedOrderQty,
        estimatedOrderCostPaise: estimatedOrderCostHint,
        severity,
      });

      const missedNote =
        stockoutInfo.missedQty > 0
          ? ` Includes ${stockoutInfo.missedQty} ${product.unit} logged as missed demand (${stockoutInfo.eventCount} events, separate from sales).`
          : '';

      generatedAlerts.push({
        productId: product.id,
        batchId: null,
        alertType,
        severity,
        title: `${sellableQty <= 0 ? 'Out of stock' : 'Reorder needed'}: ${product.name}`,
        recommendedAction: `Order ${recommendedOrderQty} ${product.unit}${product.supplierName ? ` from ${product.supplierName} (${product.leadTimeDays}d lead time)` : ''}.`,
        explanation: `Sellable stock is ${sellableQty} ${product.unit} (reorder level: ${product.reorderLevel}, velocity: ${dailyVelocity}/day${daysOfStock !== null ? `, ~${daysOfStock}d cover` : ''}).${missedNote}`,
        metricsSnapshot: {
          sellableQty,
          reorderLevel: product.reorderLevel,
          dailyVelocity,
          daysOfStock,
          leadTimeDays: product.leadTimeDays,
          missedDemandQty: stockoutInfo.missedQty,
          missedDemandEvents: stockoutInfo.eventCount,
          recommendedOrderQty,
          estimatedOrderCostPaise: estimatedOrderCostHint,
          lookbackDays,
        },
      });
    } else if (
      sellableQty >= 10 &&
      sellableCostValuePaise >= 50000 &&
      (dailyVelocity === 0 || (daysOfStock !== null && daysOfStock > 90))
    ) {
      // Cash trapped in slow-moving / zero-sales stock
      totalOverstockValuePaise += sellableCostValuePaise;
      overstockItems.push({
        productId: product.id,
        productName: product.name,
        productSku: product.sku,
        productUnit: product.unit,
        sellableQty,
        dailyVelocity,
        daysOfStock,
        capitalTiedUpPaise: sellableCostValuePaise,
      });

      generatedAlerts.push({
        productId: product.id,
        batchId: null,
        alertType: 'overstock',
        severity: daysOfStock === null || daysOfStock > 150 ? 'medium' : 'low',
        title: `Slow-moving stock: ${product.name} (${formatPaiseShort(sellableCostValuePaise)} tied up)`,
        recommendedAction: 'Pause reorders and review shelf placement or bundle offers.',
        explanation: `${sellableQty} ${product.unit} (${formatPaiseShort(sellableCostValuePaise)} at purchase cost) is sitting in active stock with ${dailyVelocity === 0 ? `no sales in the last ${lookbackDays} days` : `${dailyVelocity}/day velocity (~${daysOfStock} days of stock)`}.`,
        metricsSnapshot: {
          sellableQty,
          dailyVelocity,
          daysOfStock,
          capitalAtRiskPaise: sellableCostValuePaise,
          lookbackDays,
        },
      });
    }
  }

  // Rank expiry items strictly by rupee capital at risk (descending)
  expiryItems.sort((a, b) => b.capitalAtRiskPaise - a.capitalAtRiskPaise);
  reorderSuggestions.sort((a, b) => {
    const rank = { critical: 0, high: 1, medium: 2, low: 3 };
    return (rank[a.severity] - rank[b.severity]) || (b.missedDemandQty - a.missedDemandQty);
  });
  overstockItems.sort((a, b) => b.capitalTiedUpPaise - a.capitalTiedUpPaise);

  return {
    asOfDate: todayIso,
    lookbackDays,
    expiryHorizonDays,
    summary: {
      totalCapitalAtRiskPaise,
      totalExpiredValuePaise,
      totalOverstockValuePaise,
      expiryRiskBatchCount: expiryItems.filter((i) => i.riskCategory === 'expiry_risk').length,
      expiredBatchCount: expiryItems.filter((i) => i.riskCategory === 'expired').length,
      reorderSuggestionCount: reorderSuggestions.length,
      overstockProductCount: overstockItems.length,
      missedDemandEventsCount: totalMissedDemandEvents,
      missedDemandQty: totalMissedDemandQty,
    },
    expiryItems,
    reorderSuggestions,
    overstockItems,
    generatedAlerts,
  };
}

export async function getIntelligenceOverview(db, auth, params) {
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const windowStartIso = `${subtractDaysIso(todayIso, params.lookbackDays - 1)}T00:00:00.000Z`;
  const facts = await fetchStoreIntelligenceFacts(db, auth.storeId, windowStartIso);
  const result = computeStoreIntelligence(facts, { todayIso, ...params });
  return {
    asOfDate: result.asOfDate,
    lookbackDays: result.lookbackDays,
    expiryHorizonDays: result.expiryHorizonDays,
    summary: result.summary,
    topExpiryRisks: result.expiryItems.slice(0, 10),
    topReorderSuggestions: result.reorderSuggestions.slice(0, 10),
    topOverstockItems: result.overstockItems.slice(0, 10),
  };
}

export async function getExpiryIntelligence(db, auth, params) {
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const windowStartIso = `${subtractDaysIso(todayIso, params.lookbackDays - 1)}T00:00:00.000Z`;
  const facts = await fetchStoreIntelligenceFacts(db, auth.storeId, windowStartIso);
  const result = computeStoreIntelligence(facts, { todayIso, ...params });
  return {
    asOfDate: result.asOfDate,
    lookbackDays: result.lookbackDays,
    expiryHorizonDays: result.expiryHorizonDays,
    summary: {
      totalCapitalAtRiskPaise: result.summary.totalCapitalAtRiskPaise,
      totalExpiredValuePaise: result.summary.totalExpiredValuePaise,
      expiryRiskBatchCount: result.summary.expiryRiskBatchCount,
      expiredBatchCount: result.summary.expiredBatchCount,
    },
    items: result.expiryItems,
  };
}

/**
 * Persists computed alerts idempotently inside a write transaction:
 * - Inserts new alerts only when no matching open/acknowledged alert exists.
 * - Updates existing open alerts with refreshed metrics snapshots.
 */
export async function refreshStoreAlerts(db, auth, params) {
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const windowStartIso = `${subtractDaysIso(todayIso, params.lookbackDays - 1)}T00:00:00.000Z`;
  const facts = await fetchStoreIntelligenceFacts(db, auth.storeId, windowStartIso);
  const result = computeStoreIntelligence(facts, { todayIso, ...params });

  const nowIso = new Date().toISOString();
  let createdCount = 0;
  let updatedCount = 0;
  let skippedAcknowledgedCount = 0;

  const tx = await db.transaction('write');
  try {
    for (const alert of result.generatedAlerts) {
      const existing = await findOpenAlertByKey(
        tx,
        auth.storeId,
        alert.productId,
        alert.batchId,
        alert.alertType
      );

      if (!existing) {
        await insertAlert(tx, auth.storeId, {
          id: crypto.randomUUID(),
          ...alert,
          createdAt: nowIso,
        });
        createdCount += 1;
      } else if (existing.status === 'open') {
        await updateAlertDetails(tx, auth.storeId, existing.id, alert);
        updatedCount += 1;
      } else {
        skippedAcknowledgedCount += 1;
      }
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }

  return {
    asOfDate: result.asOfDate,
    lookbackDays: result.lookbackDays,
    expiryHorizonDays: result.expiryHorizonDays,
    createdCount,
    updatedCount,
    skippedAcknowledgedCount,
    summary: result.summary,
  };
}
