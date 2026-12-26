import crypto from 'node:crypto';
import {
  getTodayIsoDate,
  getLocalDayStartUtcIso,
  getLocalDayEndUtcIso,
  roundQty,
} from '../utils/date.js';
import { fetchStoreIntelligenceFacts } from '../repositories/intelligenceQueryRepository.js';
import {
  findLatestAlertByKey,
  listActiveAlertsForRefresh,
  insertAlert,
  updateAlertDetails,
  updateAlertStatusAndSnapshot,
  insertAlertAction,
} from '../repositories/alertRepository.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MIN_HISTORY_DAYS_FOR_CONFIDENT_FORECAST = 7;
export const PRODUCT_ALERT_SUPPRESSION_DAYS = 7;

const SEVERITY_RANK = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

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

function makeAlertKey(productId, batchId, alertType) {
  return `${productId}::${batchId || ''}::${alertType}`;
}

function compareBatchesFefo(a, b) {
  const aHasExp = Boolean(a.expiryDate);
  const bHasExp = Boolean(b.expiryDate);
  if (aHasExp !== bHasExp) return aHasExp ? -1 : 1;
  if (aHasExp && bHasExp && a.expiryDate !== b.expiryDate) {
    return a.expiryDate < b.expiryDate ? -1 : 1;
  }
  if (a.receivedDate !== b.receivedDate) {
    return a.receivedDate < b.receivedDate ? -1 : 1;
  }
  const aCreated = a.createdAt || '';
  const bCreated = b.createdAt || '';
  if (aCreated !== bCreated) return aCreated < bCreated ? -1 : 1;
  return String(a.id) < String(b.id) ? -1 : 1;
}

function pickLatestBatchCost(product, productBatches, latestBatchCostByProduct) {
  const fromRepo = latestBatchCostByProduct?.get(product.id);
  if (fromRepo && Number.isFinite(fromRepo.unitCostPaise) && fromRepo.unitCostPaise >= 0) {
    return {
      unitCostPaise: fromRepo.unitCostPaise,
      source: 'latest_batch_cost',
      referenceBatchCode: fromRepo.batchCode,
      referenceReceivedDate: fromRepo.receivedDate,
    };
  }

  if (productBatches.length > 0) {
    const sortedLatest = [...productBatches].sort((a, b) => {
      if (a.receivedDate !== b.receivedDate) return b.receivedDate.localeCompare(a.receivedDate);
      const aCreated = a.createdAt || '';
      const bCreated = b.createdAt || '';
      if (aCreated !== bCreated) return bCreated.localeCompare(aCreated);
      return String(b.id).localeCompare(String(a.id));
    });
    return {
      unitCostPaise: sortedLatest[0].unitCostPaise,
      source: 'latest_batch_cost',
      referenceBatchCode: sortedLatest[0].batchCode,
      referenceReceivedDate: sortedLatest[0].receivedDate,
    };
  }

  return {
    unitCostPaise: Math.round(product.sellingPricePaise * 0.8),
    source: 'estimated_80pct_selling_price',
    referenceBatchCode: null,
    referenceReceivedDate: null,
  };
}

function computeCostFloorGuidance(product, unitCostPaise) {
  const mrpPaise = Number(product.mrpPaise || 0);
  const sellingPricePaise = Number(product.sellingPricePaise || 0);
  const sellingPriceExceedsMrp = mrpPaise > 0 && sellingPricePaise > mrpPaise;
  const effectivePricePaise = sellingPriceExceedsMrp ? mrpPaise : sellingPricePaise;

  const maxDiscountPctWithoutLoss =
    effectivePricePaise > unitCostPaise && effectivePricePaise > 0
      ? Math.floor(((effectivePricePaise - unitCostPaise) / effectivePricePaise) * 100)
      : 0;

  const maxDiscountFromMrpPct =
    mrpPaise > unitCostPaise && mrpPaise > 0
      ? Math.floor(((mrpPaise - unitCostPaise) / mrpPaise) * 100)
      : 0;

  return {
    effectivePricePaise,
    sellingPriceExceedsMrp,
    costFloorPricePaise: unitCostPaise,
    costFloorBasis: 'purchase_cost_only',
    maxDiscountPctWithoutLoss,
    maxDiscountFromMrpPct,
  };
}

function computeObservationDays(product, todayIso, lookbackDays, observationStartByProduct) {
  const rawFirstDate =
    product.firstObservedDate ||
    (observationStartByProduct ? observationStartByProduct.get(product.id) : null);

  if (!rawFirstDate) {
    return {
      observedDays: lookbackDays,
      firstObservedDate: null,
      hasInsufficientHistory: false,
      historyStatus: 'sufficient',
    };
  }

  const normalizedDate = String(rawFirstDate).slice(0, 10);
  const elapsedDays = diffDays(normalizedDate, todayIso) + 1;
  const observedDays = Math.min(lookbackDays, Math.max(1, elapsedDays));
  const hasInsufficientHistory = observedDays < MIN_HISTORY_DAYS_FOR_CONFIDENT_FORECAST;

  return {
    observedDays,
    firstObservedDate: normalizedDate,
    hasInsufficientHistory,
    historyStatus: hasInsufficientHistory ? 'insufficient_history' : 'sufficient',
  };
}

/**
 * Determines whether a previously dismissed or manually resolved alert
 * should stay suppressed on refresh or re-open due to a genuine recurrence/escalation.
 */
function shouldRecreateClosedAlert(latest, nextAlert, nowMs) {
  const prevSnap = latest.metricsSnapshot || {};

  // Auto-resolved alerts mean the underlying condition cleared previously -> recreate on recurrence.
  if (latest.status === 'resolved' && prevSnap.autoResolved === true) {
    return true;
  }

  // Severity escalation always warrants surfacing a new alert.
  const prevRank = SEVERITY_RANK[latest.severity] ?? 0;
  const nextRank = SEVERITY_RANK[nextAlert.severity] ?? 0;
  if (nextRank > prevRank) {
    return true;
  }

  // Batch-scoped alerts: suppress while same batch has <= remainingQty (unless escalated above).
  if (nextAlert.batchId) {
    const prevRemaining = Number(prevSnap.remainingQty);
    const nextRemaining = Number(nextAlert.metricsSnapshot?.remainingQty);
    if (
      Number.isFinite(prevRemaining) &&
      Number.isFinite(nextRemaining) &&
      nextRemaining > prevRemaining
    ) {
      return true;
    }
    return false;
  }

  // Product-scoped alerts: suppress for PRODUCT_ALERT_SUPPRESSION_DAYS after manual dismiss/resolve.
  if (latest.resolvedAt) {
    const resolvedMs = Date.parse(latest.resolvedAt);
    if (Number.isFinite(resolvedMs)) {
      const elapsedDays = (nowMs - resolvedMs) / MS_PER_DAY;
      if (elapsedDays >= PRODUCT_ALERT_SUPPRESSION_DAYS) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Pure deterministic calculation of store intelligence, alerts, and Capital-at-Risk metrics.
 * Never mutates the database and never fabricates missing demand data.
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
  const skippedReorderReviews = [];
  const overstockItems = [];
  const generatedAlerts = [];

  let totalCapitalAtRiskPaise = 0;
  let totalExpiredValuePaise = 0;
  let totalOverstockValuePaise = 0;
  let totalConfirmedMissedDemandQty = 0;
  let totalMissedDemandEvents = 0;
  let totalShelfEmptyObservationCount = 0;
  let totalQuantifiedRequestCount = 0;
  let totalUnquantifiedEventCount = 0;

  for (const product of facts.products) {
    const isActiveProduct = product.isActive !== false;
    const productBatches = [...(batchesByProduct.get(product.id) || [])].sort(compareBatchesFefo);
    const soldQty = facts.salesByProduct.get(product.id) || 0;

    const history = computeObservationDays(
      product,
      todayIso,
      lookbackDays,
      facts.observationStartByProduct
    );
    const dailyVelocity = roundQty(soldQty / history.observedDays);

    const rawStockout = facts.stockoutsByProduct.get(product.id) || {};
    const eventCount = Number(rawStockout.eventCount || 0);
    const shelfEmptyObservationCount = Number(rawStockout.shelfEmptyObservationCount || 0);
    const unquantifiedEventCount = Number(rawStockout.unquantifiedEventCount || 0);
    const quantifiedRequestCount = Number(rawStockout.quantifiedRequestCount || 0);
    const confirmedMissedQty = roundQty(
      rawStockout.confirmedMissedQty !== undefined
        ? rawStockout.confirmedMissedQty
        : rawStockout.missedQty || 0
    );

    totalMissedDemandEvents += eventCount;
    totalShelfEmptyObservationCount += shelfEmptyObservationCount;
    totalUnquantifiedEventCount += unquantifiedEventCount;
    totalQuantifiedRequestCount += quantifiedRequestCount;
    totalConfirmedMissedDemandQty = roundQty(totalConfirmedMissedDemandQty + confirmedMissedQty);

    let sellableQty = 0;
    let sellableCostValuePaise = 0;
    let expiringSoonUnsoldQty = 0;
    let expiringBeforeLeadTimeQty = 0;
    let cumulativeForecastDemandUsed = 0;
    let hasActiveExpiryRisk = false;

    const coverTargetDays = Math.max(product.leadTimeDays + 7, 14);
    const historyNote = history.hasInsufficientHistory
      ? ` Note: based on only ${history.observedDays}d of observed history (insufficient for high-confidence forecast).`
      : '';

    for (const batch of productBatches) {
      const daysUntilExpiry = batch.expiryDate ? diffDays(todayIso, batch.expiryDate) : null;
      const isExpired =
        batch.status === 'expired' || (daysUntilExpiry !== null && daysUntilExpiry < 0);

      const costFloor = computeCostFloorGuidance(product, batch.unitCostPaise);

      if (isExpired && batch.remainingQty > 0) {
        const capitalAtRiskPaise = Math.round(batch.remainingQty * batch.unitCostPaise);
        totalExpiredValuePaise += capitalAtRiskPaise;

        expiryItems.push({
          batchId: batch.id,
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          productUnit: product.unit,
          productIsActive: isActiveProduct,
          category: product.category,
          batchCode: batch.batchCode,
          expiryDate: batch.expiryDate,
          daysUntilExpiry,
          remainingQty: batch.remainingQty,
          dailyVelocity,
          observedDays: history.observedDays,
          hasInsufficientHistory: history.hasInsufficientHistory,
          projectedUnsoldQty: batch.remainingQty,
          unitCostPaise: batch.unitCostPaise,
          sellingPricePaise: product.sellingPricePaise,
          mrpPaise: product.mrpPaise,
          capitalAtRiskPaise,
          costFloorPricePaise: costFloor.costFloorPricePaise,
          costFloorBasis: costFloor.costFloorBasis,
          sellingPriceExceedsMrp: costFloor.sellingPriceExceedsMrp,
          maxDiscountPctWithoutLoss: 0,
          maxDiscountFromMrpPct: 0,
          riskCategory: 'expired',
        });

        const archivedNote = !isActiveProduct
          ? ' Product is archived — adjust/write off remaining stock in Inventory.'
          : '';

        generatedAlerts.push({
          productId: product.id,
          batchId: batch.id,
          alertType: 'expired_stock',
          severity: 'critical',
          title: `Expired batch: ${product.name} (${batch.batchCode})${!isActiveProduct ? ' [Archived]' : ''}`,
          recommendedAction: `Write off ${batch.remainingQty} ${product.unit} via Inventory → Adjust.`,
          explanation: `Batch ${batch.batchCode} expired on ${batch.expiryDate || 'past date'} with ${batch.remainingQty} ${product.unit} remaining (${formatPaiseShort(capitalAtRiskPaise)} at purchase cost). Excluded from sellable POS stock.${archivedNote}`,
          metricsSnapshot: {
            riskCategory: 'expired',
            productIsActive: isActiveProduct,
            batchCode: batch.batchCode,
            expiryDate: batch.expiryDate,
            daysUntilExpiry,
            remainingQty: batch.remainingQty,
            unitCostPaise: batch.unitCostPaise,
            capitalAtRiskPaise,
            lookbackDays,
            observedDays: history.observedDays,
            hasInsufficientHistory: history.hasInsufficientHistory,
          },
        });
        continue;
      }

      if (batch.status === 'active' && batch.remainingQty > 0) {
        sellableQty = roundQty(sellableQty + batch.remainingQty);
        sellableCostValuePaise += Math.round(batch.remainingQty * batch.unitCostPaise);

        // Cumulative FEFO consumption across dated active batches
        if (daysUntilExpiry !== null) {
          const totalDemandThroughExpiry = roundQty(
            dailyVelocity * Math.max(0, daysUntilExpiry)
          );
          const availableDemandForBatch = roundQty(
            Math.max(0, totalDemandThroughExpiry - cumulativeForecastDemandUsed)
          );
          const consumedByBatch = roundQty(
            Math.min(batch.remainingQty, availableDemandForBatch)
          );
          const projectedUnsoldQty = roundQty(
            Math.max(0, batch.remainingQty - consumedByBatch)
          );
          cumulativeForecastDemandUsed = roundQty(
            cumulativeForecastDemandUsed + consumedByBatch
          );

          // Track stock projected to expire within the replenishment cover window
          if (daysUntilExpiry <= coverTargetDays && projectedUnsoldQty > 0) {
            expiringSoonUnsoldQty = roundQty(expiringSoonUnsoldQty + projectedUnsoldQty);
          }
          if (daysUntilExpiry < product.leadTimeDays && projectedUnsoldQty > 0) {
            expiringBeforeLeadTimeQty = roundQty(
              expiringBeforeLeadTimeQty + projectedUnsoldQty
            );
          }

          if (daysUntilExpiry <= expiryHorizonDays && projectedUnsoldQty > 0) {
            hasActiveExpiryRisk = true;
            const capitalAtRiskPaise = Math.round(projectedUnsoldQty * batch.unitCostPaise);
            totalCapitalAtRiskPaise += capitalAtRiskPaise;

            const severity =
              daysUntilExpiry <= 3 || capitalAtRiskPaise >= 150000
                ? 'critical'
                : daysUntilExpiry <= 7 || capitalAtRiskPaise >= 50000
                ? 'high'
                : 'medium';

            const mrpWarning = costFloor.sellingPriceExceedsMrp
              ? ` Warning: selling price (${formatPaiseShort(product.sellingPricePaise)}) exceeds MRP (${formatPaiseShort(product.mrpPaise)}); discount guidance is capped at MRP.`
              : '';

            const discountHint =
              costFloor.maxDiscountPctWithoutLoss > 0
                ? `Up to ${costFloor.maxDiscountPctWithoutLoss}% discount preserves purchase cost floor ${formatPaiseShort(batch.unitCostPaise)} (purchase cost only; excludes overhead/handling).`
                : `Unit purchase cost (${formatPaiseShort(batch.unitCostPaise)}) is near or above effective price (${formatPaiseShort(costFloor.effectivePricePaise)}); prioritize rapid clearance.`;

            const archivedNote = !isActiveProduct
              ? ' Product is archived — restore to clear or write off in Inventory.'
              : '';

            expiryItems.push({
              batchId: batch.id,
              productId: product.id,
              productName: product.name,
              productSku: product.sku,
              productUnit: product.unit,
              productIsActive: isActiveProduct,
              category: product.category,
              batchCode: batch.batchCode,
              expiryDate: batch.expiryDate,
              daysUntilExpiry,
              remainingQty: batch.remainingQty,
              dailyVelocity,
              observedDays: history.observedDays,
              hasInsufficientHistory: history.hasInsufficientHistory,
              projectedUnsoldQty,
              unitCostPaise: batch.unitCostPaise,
              sellingPricePaise: product.sellingPricePaise,
              mrpPaise: product.mrpPaise,
              capitalAtRiskPaise,
              costFloorPricePaise: costFloor.costFloorPricePaise,
              costFloorBasis: costFloor.costFloorBasis,
              sellingPriceExceedsMrp: costFloor.sellingPriceExceedsMrp,
              maxDiscountPctWithoutLoss: costFloor.maxDiscountPctWithoutLoss,
              maxDiscountFromMrpPct: costFloor.maxDiscountFromMrpPct,
              riskCategory: 'expiry_risk',
            });

            generatedAlerts.push({
              productId: product.id,
              batchId: batch.id,
              alertType: 'expiry_risk',
              severity,
              title: `Expiry risk: ${product.name} (${formatPaiseShort(capitalAtRiskPaise)} at risk)${!isActiveProduct ? ' [Archived]' : ''}`,
              recommendedAction: !isActiveProduct
                ? `Review archived batch ${batch.batchCode} for write-off in Inventory.`
                : costFloor.maxDiscountPctWithoutLoss > 0
                ? `Run up to ${costFloor.maxDiscountPctWithoutLoss}% clearance discount and pause reorders for this SKU.`
                : `Move batch ${batch.batchCode} to front shelf for clearance and pause reorders.`,
              explanation: `In FEFO order at ${dailyVelocity} ${product.unit}/day (${history.observedDays}d history), ~${projectedUnsoldQty} of ${batch.remainingQty} ${product.unit} may remain unsold when batch ${batch.batchCode} expires on ${batch.expiryDate} (${daysUntilExpiry}d left). ${discountHint}${mrpWarning}${historyNote}${archivedNote}`,
              metricsSnapshot: {
                riskCategory: 'expiry_risk',
                productIsActive: isActiveProduct,
                batchCode: batch.batchCode,
                expiryDate: batch.expiryDate,
                daysUntilExpiry,
                remainingQty: batch.remainingQty,
                dailyVelocity,
                observedDays: history.observedDays,
                hasInsufficientHistory: history.hasInsufficientHistory,
                projectedUnsoldQty,
                unitCostPaise: batch.unitCostPaise,
                sellingPricePaise: product.sellingPricePaise,
                mrpPaise: product.mrpPaise,
                costFloorPricePaise: costFloor.costFloorPricePaise,
                costFloorBasis: costFloor.costFloorBasis,
                capitalAtRiskPaise,
                maxDiscountPctWithoutLoss: costFloor.maxDiscountPctWithoutLoss,
                lookbackDays,
              },
            });
          }
        }
      }
    }

    // Archived products are included for expiry visibility/write-off only — never reorder/overstock.
    if (!isActiveProduct) continue;

    // Usable stock excludes projected unsold units expiring within the replenishment cover window
    const usableSellableQty = roundQty(Math.max(0, sellableQty - expiringSoonUnsoldQty));
    const daysOfStock =
      dailyVelocity > 0 ? roundQty(usableSellableQty / dailyVelocity) : null;
    const hasLowStock = usableSellableQty <= product.reorderLevel;
    const hasStockoutRisk =
      dailyVelocity > 0 && daysOfStock !== null && daysOfStock <= product.leadTimeDays + 3;
    const hasConfirmedMissedDemandPressure =
      confirmedMissedQty > 0 &&
      (product.reorderLevel === 0 ? usableSellableQty <= 0 : usableSellableQty <= product.reorderLevel * 1.5);

    const needsReorderEvaluation =
      hasLowStock || hasStockoutRisk || hasConfirmedMissedDemandPressure;

    if (needsReorderEvaluation) {
      // Do NOT auto-recommend purchasing zero-velocity items unless backed by confirmed customer requests.
      if (dailyVelocity === 0 && confirmedMissedQty === 0) {
        skippedReorderReviews.push({
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          sellableQty,
          usableSellableQty,
          reorderLevel: product.reorderLevel,
          observedDays: history.observedDays,
          hasInsufficientHistory: history.hasInsufficientHistory,
          reason: history.hasInsufficientHistory
            ? `Insufficient sales history (${history.observedDays}d observed) and zero sales so far — manual review recommended before ordering.`
            : `Zero sales over the last ${history.observedDays}d — automatic purchase not recommended.`,
        });
        continue;
      }

      // If an active expiry-risk batch exists and usable stock still covers supplier lead time,
      // hold/pause reorder recommendation so expiry and reorder advice never contradict each other.
      const leadTimeDemand = roundQty(dailyVelocity * product.leadTimeDays);
      if (hasActiveExpiryRisk && usableSellableQty >= leadTimeDemand && confirmedMissedQty === 0) {
        skippedReorderReviews.push({
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          sellableQty,
          usableSellableQty,
          reorderLevel: product.reorderLevel,
          observedDays: history.observedDays,
          hasInsufficientHistory: history.hasInsufficientHistory,
          reason:
            'Paused: active batch is at expiry risk and remaining usable stock covers lead time. Clear expiring stock before reordering.',
        });
        continue;
      }

      const demandTarget =
        Math.max(product.reorderLevel * 2, dailyVelocity * coverTargetDays) + confirmedMissedQty;
      const recommendedOrderQty = Math.max(1, Math.ceil(demandTarget - usableSellableQty));
      const costPick = pickLatestBatchCost(product, productBatches, facts.latestBatchCostByProduct);
      const estimatedOrderCostHint = Math.round(recommendedOrderQty * costPick.unitCostPaise);

      const alertType =
        usableSellableQty <= 0 || confirmedMissedQty > 0
          ? 'stockout_risk'
          : hasLowStock
          ? 'low_stock'
          : 'reorder_recommendation';

      const severity =
        usableSellableQty <= 0
          ? 'critical'
          : hasStockoutRisk || confirmedMissedQty > 0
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
        usableSellableQty,
        expiringSoonUnsoldQty,
        expiringBeforeLeadTimeQty,
        reorderLevel: product.reorderLevel,
        dailyVelocity,
        observedDays: history.observedDays,
        hasInsufficientHistory: history.hasInsufficientHistory,
        hasActiveExpiryRisk,
        daysOfStock,
        missedDemandQty: confirmedMissedQty,
        confirmedMissedDemandQty: confirmedMissedQty,
        shelfEmptyObservationCount,
        recommendedOrderQty,
        estimatedOrderCostPaise: estimatedOrderCostHint,
        costEstimateSource: costPick.source,
        costReferenceBatchCode: costPick.referenceBatchCode,
        severity,
      });

      const expiryCoverNote =
        expiringSoonUnsoldQty > 0
          ? ` Excludes ${expiringSoonUnsoldQty} ${product.unit} projected to expire within ${coverTargetDays}d.`
          : '';
      const activeExpiryNote = hasActiveExpiryRisk
        ? ' Caution: another batch is currently at expiry risk, so review order size carefully.'
        : '';
      const missedNote =
        confirmedMissedQty > 0
          ? ` Includes ${confirmedMissedQty} ${product.unit} confirmed missed demand (${quantifiedRequestCount} quantified request(s), separate from sales).`
          : '';
      const shelfObsNote =
        shelfEmptyObservationCount > 0
          ? ` ${shelfEmptyObservationCount} unquantified shelf-empty observation(s) logged (not added to order qty).`
          : '';

      generatedAlerts.push({
        productId: product.id,
        batchId: null,
        alertType,
        severity,
        title: `${usableSellableQty <= 0 ? 'Out of usable stock' : 'Reorder needed'}: ${product.name}`,
        recommendedAction: `Order ${recommendedOrderQty} ${product.unit}${product.supplierName ? ` from ${product.supplierName} (${product.leadTimeDays}d lead time)` : ''}.`,
        explanation: `Usable stock is ${usableSellableQty} ${product.unit} (total sellable: ${sellableQty}, reorder level: ${product.reorderLevel}, velocity: ${dailyVelocity}/day over ${history.observedDays}d${daysOfStock !== null ? `, ~${daysOfStock}d cover` : ''}).${expiryCoverNote}${activeExpiryNote}${missedNote}${shelfObsNote}${historyNote}`,
        metricsSnapshot: {
          sellableQty,
          usableSellableQty,
          expiringSoonUnsoldQty,
          expiringBeforeLeadTimeQty,
          reorderLevel: product.reorderLevel,
          dailyVelocity,
          observedDays: history.observedDays,
          hasInsufficientHistory: history.hasInsufficientHistory,
          hasActiveExpiryRisk,
          daysOfStock,
          leadTimeDays: product.leadTimeDays,
          missedDemandQty: confirmedMissedQty,
          confirmedMissedDemandQty: confirmedMissedQty,
          missedDemandEvents: eventCount,
          shelfEmptyObservationCount,
          quantifiedRequestCount,
          recommendedOrderQty,
          estimatedOrderCostPaise: estimatedOrderCostHint,
          costEstimateSource: costPick.source,
          costReferenceBatchCode: costPick.referenceBatchCode,
          lookbackDays,
        },
      });
    } else if (
      !history.hasInsufficientHistory &&
      sellableQty >= 10 &&
      sellableCostValuePaise >= 50000 &&
      (dailyVelocity === 0 || (daysOfStock !== null && daysOfStock > 90))
    ) {
      // Cash trapped in slow-moving / zero-sales stock (only when history is sufficient)
      totalOverstockValuePaise += sellableCostValuePaise;
      overstockItems.push({
        productId: product.id,
        productName: product.name,
        productSku: product.sku,
        productUnit: product.unit,
        sellableQty,
        dailyVelocity,
        observedDays: history.observedDays,
        hasInsufficientHistory: false,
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
        explanation: `${sellableQty} ${product.unit} (${formatPaiseShort(sellableCostValuePaise)} at purchase cost) is sitting in active stock with ${dailyVelocity === 0 ? `no sales in the last ${history.observedDays} days` : `${dailyVelocity}/day velocity (~${daysOfStock} days of stock)`}.`,
        metricsSnapshot: {
          sellableQty,
          dailyVelocity,
          observedDays: history.observedDays,
          hasInsufficientHistory: false,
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
    return (
      rank[a.severity] - rank[b.severity] ||
      b.confirmedMissedDemandQty - a.confirmedMissedDemandQty
    );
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
      skippedReorderReviewCount: skippedReorderReviews.length,
      overstockProductCount: overstockItems.length,
      missedDemandEventsCount: totalMissedDemandEvents,
      shelfEmptyObservationCount: totalShelfEmptyObservationCount,
      quantifiedRequestCount: totalQuantifiedRequestCount,
      unquantifiedEventCount: totalUnquantifiedEventCount,
      confirmedMissedDemandQty: totalConfirmedMissedDemandQty,
      missedDemandQty: totalConfirmedMissedDemandQty,
    },
    expiryItems,
    reorderSuggestions,
    skippedReorderReviews,
    overstockItems,
    generatedAlerts,
  };
}

function resolveWindowBounds(auth, lookbackDays) {
  const timeZone = auth.store?.timezone || 'Asia/Kolkata';
  const todayIso = getTodayIsoDate(timeZone);
  const startDateIso = subtractDaysIso(todayIso, lookbackDays - 1);
  return {
    timeZone,
    todayIso,
    windowStartIso: getLocalDayStartUtcIso(startDateIso, timeZone),
    windowEndIso: getLocalDayEndUtcIso(todayIso, timeZone),
  };
}

export async function getIntelligenceOverview(db, auth, params, preloaded = {}) {
  const { todayIso, windowStartIso, windowEndIso } = resolveWindowBounds(auth, params.lookbackDays);
  const facts =
    preloaded.facts ??
    (await fetchStoreIntelligenceFacts(db, auth.storeId, windowStartIso, windowEndIso));
  const result = preloaded.computed ?? computeStoreIntelligence(facts, { todayIso, ...params });
  return {
    asOfDate: result.asOfDate,
    lookbackDays: result.lookbackDays,
    expiryHorizonDays: result.expiryHorizonDays,
    summary: result.summary,
    topExpiryRisks: result.expiryItems.slice(0, 10),
    topReorderSuggestions: result.reorderSuggestions.slice(0, 10),
    skippedReorderReviews: result.skippedReorderReviews.slice(0, 10),
    topOverstockItems: result.overstockItems.slice(0, 10),
  };
}

export async function getExpiryIntelligence(db, auth, params) {
  const { todayIso, windowStartIso, windowEndIso } = resolveWindowBounds(auth, params.lookbackDays);
  const facts = await fetchStoreIntelligenceFacts(db, auth.storeId, windowStartIso, windowEndIso);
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
 * - Auto-resolves active (open/acknowledged) alerts whose underlying condition cleared.
 * - Updates existing open alerts with refreshed snapshots (never deleting action history).
 * - Skips acknowledged alerts and suppresses immediate recreation of manually dismissed/resolved alerts.
 * - Recreates alerts immediately when a previously auto-resolved condition genuinely recurs,
 *   or when severity escalates.
 */
export async function refreshStoreAlerts(db, auth, params) {
  const { todayIso, windowStartIso, windowEndIso } = resolveWindowBounds(auth, params.lookbackDays);
  const facts = await fetchStoreIntelligenceFacts(db, auth.storeId, windowStartIso, windowEndIso);
  const result = computeStoreIntelligence(facts, { todayIso, ...params });

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const generatedKeys = new Set(
    result.generatedAlerts.map((a) => makeAlertKey(a.productId, a.batchId, a.alertType))
  );

  let createdCount = 0;
  let updatedCount = 0;
  let skippedAcknowledgedCount = 0;
  let autoResolvedCount = 0;
  let suppressedCount = 0;

  const tx = await db.transaction('write');
  try {
    // 1. Auto-resolve stale open/acknowledged alerts whose condition cleared
    const activeAlerts = await listActiveAlertsForRefresh(tx, auth.storeId);
    for (const active of activeAlerts) {
      const key = makeAlertKey(active.productId, active.batchId, active.alertType);
      if (!generatedKeys.has(key)) {
        const nextSnapshot = {
          ...(active.metricsSnapshot || {}),
          autoResolved: true,
          resolvedReason: 'auto_cleared',
        };
        await updateAlertStatusAndSnapshot(
          tx,
          auth.storeId,
          active.id,
          'resolved',
          nowIso,
          nextSnapshot
        );
        await insertAlertAction(tx, {
          id: crypto.randomUUID(),
          alertId: active.id,
          actedBy: null,
          actionType: 'note_added',
          notes: 'Auto-resolved: underlying condition cleared during intelligence refresh.',
          createdAt: nowIso,
        });
        autoResolvedCount += 1;
      }
    }

    // 2. Insert, update, skip acknowledged, or suppress closed alerts
    for (const alert of result.generatedAlerts) {
      const latest = await findLatestAlertByKey(
        tx,
        auth.storeId,
        alert.productId,
        alert.batchId,
        alert.alertType
      );

      if (!latest) {
        await insertAlert(tx, auth.storeId, {
          id: crypto.randomUUID(),
          ...alert,
          createdAt: nowIso,
        });
        createdCount += 1;
      } else if (latest.status === 'open') {
        await updateAlertDetails(tx, auth.storeId, latest.id, alert);
        updatedCount += 1;
      } else if (latest.status === 'acknowledged') {
        skippedAcknowledgedCount += 1;
      } else if (shouldRecreateClosedAlert(latest, alert, nowMs)) {
        await insertAlert(tx, auth.storeId, {
          id: crypto.randomUUID(),
          ...alert,
          createdAt: nowIso,
        });
        createdCount += 1;
      } else {
        suppressedCount += 1;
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
    autoResolvedCount,
    suppressedCount,
    summary: result.summary,
  };
}
