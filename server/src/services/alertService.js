import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import {
  CASHIER_ALLOWED_ACTION_TYPES,
  TERMINAL_STATUS_CHANGING_ACTIONS,
} from '../validators/alertValidator.js';
import {
  listAlerts,
  findAlertById,
  findAlertActionsByAlertId,
  updateAlertStatus,
  updateAlertStatusAndSnapshot,
  insertAlertAction,
} from '../repositories/alertRepository.js';
import { findProductById, updateProduct } from '../repositories/productRepository.js';

function formatPaiseShort(paise) {
  return `₹${(Number(paise || 0) / 100).toFixed(2)}`;
}

async function getBatchCostFloorPaise(db, storeId, batchId) {
  if (!batchId) return null;
  const res = await db.execute({
    sql: 'SELECT unit_cost_paise FROM batches WHERE store_id = ? AND id = ? LIMIT 1;',
    args: [storeId, batchId],
  });
  return res.rows[0] ? Number(res.rows[0].unit_cost_paise) : null;
}

export async function getAlerts(db, storeId, query) {
  return listAlerts(db, storeId, query);
}

export async function getAlertDetailOrThrow(db, storeId, alertId) {
  const alert = await findAlertById(db, storeId, alertId);
  if (!alert) {
    throw new AppError(404, 'ALERT_NOT_FOUND', 'Alert not found.');
  }
  const actions = await findAlertActionsByAlertId(db, storeId, alertId);
  return { alert, actions };
}

/**
 * Records a shopkeeper action against an alert inside a write transaction,
 * enforcing role permissions and valid state transitions.
 *
 * Discount semantics (marked_discount):
 * - applyDiscount: true -> atomically updates products.selling_price_paise so Products,
 *   POS, Expiry Intelligence, and future Sales Analytics reflect the exact clearance price.
 *   Enforces MRP ceiling, strict price reduction, and batch cost-floor guard unless allowBelowCost=true.
 *   Honors resolveAlert (true -> 'resolved', false -> 'acknowledged').
 * - applyDiscount: false -> record-only audit note (does NOT alter catalog price).
 */
export async function recordAlertAction(db, auth, alertId, input) {
  const isManagerialRole = auth.role === 'owner' || auth.role === 'manager';
  if (!isManagerialRole && !CASHIER_ALLOWED_ACTION_TYPES.has(input.actionType)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Cashier role is not permitted to perform '${input.actionType}'. Only owners or managers can resolve, snooze, or dismiss alerts.`
    );
  }

  const nowIso = new Date().toISOString();
  const tx = await db.transaction('write');

  try {
    const existing = await findAlertById(tx, auth.storeId, alertId);
    if (!existing) {
      throw new AppError(404, 'ALERT_NOT_FOUND', 'Alert not found.');
    }

    const isTerminal = existing.status === 'resolved' || existing.status === 'dismissed';
    if (isTerminal && TERMINAL_STATUS_CHANGING_ACTIONS.has(input.actionType)) {
      throw new AppError(
        409,
        'INVALID_ALERT_TRANSITION',
        `Cannot perform '${input.actionType}' on an alert that is already ${existing.status}.`
      );
    }

    if (existing.status === 'acknowledged' && input.actionType === 'acknowledged') {
      throw new AppError(
        409,
        'INVALID_ALERT_TRANSITION',
        'This alert is already acknowledged.'
      );
    }

    let actionNotes = input.notes;
    let discountMeta = null;
    let updatedProduct = null;

    if (input.actionType === 'marked_discount' && input.applyDiscount) {
      if (existing.alertType !== 'expiry_risk') {
        throw new AppError(
          400,
          'INVALID_DISCOUNT_TARGET',
          'Clearance price discounts can only be applied directly from expiry-risk alerts.'
        );
      }

      const product = await findProductById(tx, auth.storeId, existing.productId);
      if (!product) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Linked product not found.');
      }
      if (!product.isActive) {
        throw new AppError(
          400,
          'ARCHIVED_PRODUCT',
          'Restore this archived product before applying a live clearance price discount.'
        );
      }

      const prevPricePaise = product.sellingPricePaise;
      const newPricePaise =
        input.discountedPricePaise !== null
          ? input.discountedPricePaise
          : Math.round((prevPricePaise * (100 - input.discountPercent)) / 100);

      if (newPricePaise >= prevPricePaise) {
        throw new AppError(
          400,
          'INVALID_DISCOUNT_PRICE',
          `New selling price (${formatPaiseShort(newPricePaise)}) must be lower than current selling price (${formatPaiseShort(prevPricePaise)}).`,
          { discountedPricePaise: 'Must be lower than the current selling price.' }
        );
      }

      if (product.mrpPaise > 0 && newPricePaise > product.mrpPaise) {
        throw new AppError(
          400,
          'INVALID_DISCOUNT_PRICE',
          `New selling price (${formatPaiseShort(newPricePaise)}) cannot exceed MRP (${formatPaiseShort(product.mrpPaise)}).`,
          { discountedPricePaise: 'Cannot exceed MRP.' }
        );
      }

      const costFloorPaise =
        (await getBatchCostFloorPaise(tx, auth.storeId, existing.batchId)) ??
        (typeof existing.metricsSnapshot?.unitCostPaise === 'number'
          ? existing.metricsSnapshot.unitCostPaise
          : null);

      const belowCostFloor =
        costFloorPaise !== null && Number.isFinite(costFloorPaise) && newPricePaise < costFloorPaise;

      if (belowCostFloor && !input.allowBelowCost) {
        throw new AppError(
          400,
          'BELOW_COST_FLOOR',
          `Discounted price (${formatPaiseShort(newPricePaise)}) is below batch purchase cost floor (${formatPaiseShort(costFloorPaise)}). Confirm below-cost clearance to proceed.`,
          { allowBelowCost: 'Confirm below-cost clearance to sell below purchase cost.' }
        );
      }

      const effectivePct =
        prevPricePaise > 0
          ? Math.round(((prevPricePaise - newPricePaise) / prevPricePaise) * 1000) / 10
          : 0;

      updatedProduct = await updateProduct(
        tx,
        auth.storeId,
        product.id,
        { sellingPricePaise: newPricePaise },
        nowIso
      );

      discountMeta = {
        applied: true,
        mode: 'catalog_price_update',
        previousPricePaise: prevPricePaise,
        newPricePaise,
        discountPercent: effectivePct,
        batchCostFloorPaise: costFloorPaise,
        belowCostFloor,
        appliedAt: nowIso,
        appliedBy: auth.userId,
      };

      const prefix = `Applied live price discount: ${formatPaiseShort(prevPricePaise)} → ${formatPaiseShort(newPricePaise)} (${effectivePct}% off${belowCostFloor ? ', BELOW cost floor' : costFloorPaise !== null ? `, cost floor ${formatPaiseShort(costFloorPaise)}` : ''}). Status: ${input.resolveAlert ? 'resolved' : 'kept acknowledged'}.`;
      actionNotes = input.notes ? `${prefix} Note: ${input.notes}` : prefix;
    } else if (input.actionType === 'marked_discount') {
      discountMeta = {
        applied: false,
        mode: 'record_only',
        recordedAt: nowIso,
        recordedBy: auth.userId,
      };
      const prefix = '[Recorded offline — catalog selling price unchanged]';
      actionNotes = input.notes ? `${prefix} ${input.notes}` : prefix;
    }

    await insertAlertAction(tx, {
      id: crypto.randomUUID(),
      alertId: existing.id,
      actedBy: auth.userId,
      actionType: input.actionType,
      notes: actionNotes ? actionNotes.slice(0, 500) : null,
      createdAt: nowIso,
    });

    if (input.actionType === 'acknowledged' || input.actionType === 'snoozed') {
      await updateAlertStatus(tx, auth.storeId, existing.id, 'acknowledged', null);
    } else if (input.actionType === 'marked_discount') {
      const nextStatus = input.applyDiscount && !input.resolveAlert ? 'acknowledged' : 'resolved';
      const nextResolvedAt = nextStatus === 'resolved' ? nowIso : null;
      const nextSnapshot = {
        ...(existing.metricsSnapshot || {}),
        sellingPricePaise: updatedProduct
          ? updatedProduct.sellingPricePaise
          : existing.metricsSnapshot?.sellingPricePaise,
        discountApplied: discountMeta,
        autoResolved: false,
        resolvedReason: nextStatus === 'resolved' ? 'manual_action' : null,
        resolvedByAction: nextStatus === 'resolved' ? 'marked_discount' : null,
      };
      await updateAlertStatusAndSnapshot(
        tx,
        auth.storeId,
        existing.id,
        nextStatus,
        nextResolvedAt,
        nextSnapshot
      );
    } else if (
      input.actionType === 'created_purchase_order' ||
      input.actionType === 'wrote_off_expired'
    ) {
      const nextSnapshot = {
        ...(existing.metricsSnapshot || {}),
        autoResolved: false,
        resolvedReason: 'manual_action',
        resolvedByAction: input.actionType,
      };
      await updateAlertStatusAndSnapshot(
        tx,
        auth.storeId,
        existing.id,
        'resolved',
        nowIso,
        nextSnapshot
      );
    } else if (input.actionType === 'dismissed') {
      const nextSnapshot = {
        ...(existing.metricsSnapshot || {}),
        autoResolved: false,
        resolvedReason: 'dismissed',
        resolvedByAction: 'dismissed',
      };
      await updateAlertStatusAndSnapshot(
        tx,
        auth.storeId,
        existing.id,
        'dismissed',
        nowIso,
        nextSnapshot
      );
    }

    await tx.commit();
    const detail = await getAlertDetailOrThrow(db, auth.storeId, existing.id);
    return {
      ...detail,
      ...(updatedProduct ? { product: updatedProduct } : {}),
    };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
