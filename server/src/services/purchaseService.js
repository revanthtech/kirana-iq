import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { getTodayIsoDate, roundQty } from '../utils/date.js';
import { findSupplierById } from '../repositories/supplierRepository.js';
import { findProductById } from '../repositories/productRepository.js';
import {
  listPurchases,
  findPurchaseById,
  findPurchaseItemsByPurchaseId,
  insertPurchase,
  insertPurchaseItem,
} from '../repositories/purchaseRepository.js';
import { insertBatch } from '../repositories/batchRepository.js';
import { insertStockMovement } from '../repositories/stockMovementRepository.js';

export async function getPurchases(db, storeId, query) {
  return listPurchases(db, storeId, query);
}

export async function getPurchaseDetailOrThrow(db, storeId, purchaseId) {
  const purchase = await findPurchaseById(db, storeId, purchaseId);
  if (!purchase) {
    throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Purchase not found.');
  }
  const items = await findPurchaseItemsByPurchaseId(db, storeId, purchaseId);
  return { purchase, items };
}

/**
 * Atomically receives a multi-product purchase:
 * inserts `purchases`, `purchase_items`, `batches`, and matching `purchase_receipt`
 * rows in `stock_movements` inside a single write transaction.
 * Totals are always calculated server-side in integer paise.
 */
export async function receivePurchase(db, auth, input) {
  const storeId = auth.storeId;
  const userId = auth.userId;
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const nowIso = new Date().toISOString();
  const purchasedAtIso = `${input.purchaseDate}T10:00:00.000Z`;

  const tx = await db.transaction('write');

  try {
    const supplier = await findSupplierById(tx, storeId, input.supplierId);
    if (!supplier || !supplier.isActive) {
      throw new AppError(
        400,
        'INVALID_SUPPLIER',
        'Selected supplier does not exist or is archived in your store.',
        { supplierId: 'Select an active supplier from your store.' }
      );
    }

    const preparedLines = [];
    let totalCostPaise = 0;

    for (let i = 0; i < input.items.length; i += 1) {
      const line = input.items[i];
      const product = await findProductById(tx, storeId, line.productId);
      if (!product || !product.isActive) {
        throw new AppError(
          400,
          'INVALID_PRODUCT',
          `Line ${i + 1}: Selected product does not exist or is archived in your store.`,
          { [`items.${i}.productId`]: 'Select an active product from your store.' }
        );
      }

      if (product.isPerishable && !line.expiryDate) {
        throw new AppError(
          400,
          'EXPIRY_DATE_REQUIRED',
          `Line ${i + 1}: Expiry date is required for perishable product "${product.name}".`,
          { [`items.${i}.expiryDate`]: 'Expiry date is required for perishable products.' }
        );
      }

      const quantity = roundQty(line.quantity);
      const lineTotalPaise = Math.round(quantity * line.unitCostPaise);
      totalCostPaise += lineTotalPaise;

      const isExpiredOnReceipt = Boolean(line.expiryDate && line.expiryDate < todayIso);

      preparedLines.push({
        purchaseItemId: crypto.randomUUID(),
        batchId: crypto.randomUUID(),
        movementId: crypto.randomUUID(),
        product,
        batchCode: line.batchCode,
        expiryDate: line.expiryDate,
        quantity,
        unitCostPaise: line.unitCostPaise,
        lineTotalPaise,
        batchStatus: isExpiredOnReceipt ? 'expired' : 'active',
      });
    }

    const purchaseId = crypto.randomUUID();
    await insertPurchase(tx, storeId, {
      id: purchaseId,
      supplierId: supplier.id,
      createdBy: userId,
      invoiceNumber: input.invoiceNumber,
      purchasedAt: purchasedAtIso,
      totalCostPaise,
      status: 'received',
      notes: input.notes,
      createdAt: nowIso,
    });

    for (const line of preparedLines) {
      await insertPurchaseItem(tx, {
        id: line.purchaseItemId,
        purchaseId,
        productId: line.product.id,
        batchCode: line.batchCode,
        expiryDate: line.expiryDate,
        quantity: line.quantity,
        unitCostPaise: line.unitCostPaise,
        lineTotalPaise: line.lineTotalPaise,
      });

      await insertBatch(tx, storeId, {
        id: line.batchId,
        productId: line.product.id,
        supplierId: supplier.id,
        purchaseItemId: line.purchaseItemId,
        batchCode: line.batchCode,
        receivedDate: input.purchaseDate,
        expiryDate: line.expiryDate,
        unitCostPaise: line.unitCostPaise,
        initialQty: line.quantity,
        remainingQty: line.quantity,
        status: line.batchStatus,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      await insertStockMovement(tx, storeId, {
        id: line.movementId,
        productId: line.product.id,
        batchId: line.batchId,
        movementType: 'purchase_receipt',
        quantityDelta: line.quantity,
        balanceAfter: line.quantity,
        referenceType: 'purchase',
        referenceId: purchaseId,
        reason: input.invoiceNumber
          ? `Purchase receipt (${input.invoiceNumber})`
          : 'Purchase receipt',
        performedBy: userId,
        createdAt: nowIso,
      });
    }

    await tx.commit();
    return getPurchaseDetailOrThrow(db, storeId, purchaseId);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
