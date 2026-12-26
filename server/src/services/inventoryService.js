import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { getTodayIsoDate, roundQty } from '../utils/date.js';
import { findProductById } from '../repositories/productRepository.js';
import { findSupplierById } from '../repositories/supplierRepository.js';
import {
  listInventorySummary,
  listBatchesByProduct,
  findBatchById,
  insertBatch,
  updateBatchRemainingQtyIfUnchanged,
} from '../repositories/batchRepository.js';
import {
  insertStockMovement,
  listStockMovements,
} from '../repositories/stockMovementRepository.js';

export async function getInventorySummary(db, auth, query) {
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  return listInventorySummary(db, auth.storeId, todayIso, query);
}

export async function getProductBatches(db, auth, productId, { status = 'all' } = {}) {
  const product = await findProductById(db, auth.storeId, productId);
  if (!product) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
  }
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const batches = await listBatchesByProduct(db, auth.storeId, productId, todayIso, { status });
  return { product, asOfDate: todayIso, batches };
}

export async function getStockMovements(db, storeId, query) {
  return listStockMovements(db, storeId, query);
}

/**
 * Creates a standalone opening stock batch and matching `opening_stock` movement atomically.
 * Archived products cannot receive opening stock.
 */
export async function recordOpeningStock(db, auth, input) {
  const storeId = auth.storeId;
  const userId = auth.userId;
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const nowIso = new Date().toISOString();

  const tx = await db.transaction('write');

  try {
    const product = await findProductById(tx, storeId, input.productId);
    if (!product || !product.isActive) {
      throw new AppError(
        400,
        'INVALID_PRODUCT',
        'Selected product does not exist or is archived in your store.',
        { productId: 'Select an active product from your store.' }
      );
    }

    if (product.isPerishable && !input.expiryDate) {
      throw new AppError(
        400,
        'EXPIRY_DATE_REQUIRED',
        `Expiry date is required for perishable product "${product.name}".`,
        { expiryDate: 'Expiry date is required for perishable products.' }
      );
    }

    if (input.supplierId) {
      const supplier = await findSupplierById(tx, storeId, input.supplierId);
      if (!supplier || !supplier.isActive) {
        throw new AppError(
          400,
          'INVALID_SUPPLIER',
          'Selected supplier does not exist or is archived in your store.',
          { supplierId: 'Select an active supplier from your store.' }
        );
      }
    }

    const quantity = roundQty(input.quantity);
    const batchId = crypto.randomUUID();
    const isExpiredOnEntry = Boolean(input.expiryDate && input.expiryDate < todayIso);
    const status = isExpiredOnEntry ? 'expired' : 'active';

    await insertBatch(tx, storeId, {
      id: batchId,
      productId: product.id,
      supplierId: input.supplierId,
      purchaseItemId: null,
      batchCode: input.batchCode,
      receivedDate: input.receivedDate,
      expiryDate: input.expiryDate,
      unitCostPaise: input.unitCostPaise,
      initialQty: quantity,
      remainingQty: quantity,
      status,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const movement = {
      id: crypto.randomUUID(),
      productId: product.id,
      batchId,
      movementType: 'opening_stock',
      quantityDelta: quantity,
      balanceAfter: quantity,
      referenceType: 'opening_stock',
      referenceId: batchId,
      reason: input.reason,
      performedBy: userId,
      createdAt: nowIso,
    };
    await insertStockMovement(tx, storeId, movement);

    await tx.commit();
    const batch = await findBatchById(db, storeId, batchId, todayIso);
    return { batch, movement };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

/**
 * Adjusts or writes off an existing batch atomically with optimistic concurrency control.
 * Existing batches remain adjustable even if the parent product was archived.
 */
export async function adjustBatchStock(db, auth, batchId, input) {
  const storeId = auth.storeId;
  const userId = auth.userId;
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const nowIso = new Date().toISOString();

  const tx = await db.transaction('write');

  try {
    const batch = await findBatchById(tx, storeId, batchId, todayIso);
    if (!batch) {
      throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found.');
    }

    const delta = roundQty(input.quantityDelta);
    const nextRemaining = roundQty(batch.remainingQty + delta);

    if (nextRemaining < 0) {
      throw new AppError(
        400,
        'INSUFFICIENT_BATCH_STOCK',
        `Adjustment would make batch stock negative (current remaining: ${batch.remainingQty}).`,
        { quantityDelta: `Cannot deduct more than ${batch.remainingQty}.` }
      );
    }

    if (nextRemaining > batch.initialQty) {
      throw new AppError(
        400,
        'EXCEEDS_INITIAL_QTY',
        `Remaining quantity (${nextRemaining}) cannot exceed batch initial quantity (${batch.initialQty}). Record new stock via Purchase or Opening Stock.`,
        { quantityDelta: `Maximum allowed balance for this batch is ${batch.initialQty}.` }
      );
    }

    const isExpiredByDate = Boolean(batch.expiryDate && batch.expiryDate < todayIso);
    let nextStatus = batch.status;
    if (nextRemaining === 0) {
      nextStatus = input.movementType === 'expiry_writeoff' ? 'expired' : 'depleted';
    } else if (batch.status === 'depleted') {
      nextStatus = isExpiredByDate ? 'expired' : 'active';
    }

    const updated = await updateBatchRemainingQtyIfUnchanged(
      tx,
      storeId,
      batch.id,
      batch.remainingQty,
      nextRemaining,
      nextStatus,
      nowIso
    );

    if (!updated) {
      throw new AppError(
        409,
        'STOCK_MODIFIED_CONCURRENTLY',
        'This batch was modified by another request. Please refresh and try again.'
      );
    }

    const movement = {
      id: crypto.randomUUID(),
      productId: batch.productId,
      batchId: batch.id,
      movementType: input.movementType,
      quantityDelta: delta,
      balanceAfter: nextRemaining,
      referenceType: 'adjustment',
      referenceId: batch.id,
      reason: input.reason,
      performedBy: userId,
      createdAt: nowIso,
    };
    await insertStockMovement(tx, storeId, movement);

    await tx.commit();
    const refreshedBatch = await findBatchById(db, storeId, batch.id, todayIso);
    return { batch: refreshedBatch, movement };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
