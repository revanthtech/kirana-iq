import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { getTodayIsoDate, roundQty } from '../utils/date.js';
import { findProductById } from '../repositories/productRepository.js';
import { updateBatchRemainingQtyIfUnchanged } from '../repositories/batchRepository.js';
import { insertStockMovement } from '../repositories/stockMovementRepository.js';
import {
  findEligibleFefoBatches,
  listPosCatalog,
  insertSale,
  insertSaleItem,
  listSales,
  findSaleById,
  findSaleItemsBySaleId,
} from '../repositories/saleRepository.js';

function generateBillNumber(todayIso) {
  const datePart = todayIso.replaceAll('-', '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BILL-${datePart}-${randomPart}`;
}

export async function getPosCatalog(db, auth, query) {
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const items = await listPosCatalog(db, auth.storeId, todayIso, query);
  return { items, asOfDate: todayIso };
}

export async function getSales(db, storeId, query) {
  return listSales(db, storeId, query);
}

export async function getSaleDetailOrThrow(db, storeId, saleId) {
  const sale = await findSaleById(db, storeId, saleId);
  if (!sale) {
    throw new AppError(404, 'SALE_NOT_FOUND', 'Sale not found.');
  }
  const items = await findSaleItemsBySaleId(db, storeId, saleId);
  return { sale, items };
}

/**
 * Completes a POS checkout atomically using strict FEFO (First Expiry, First Out)
 * batch deduction:
 * - Reads product status & authoritative selling price from DB (never trusts client prices/totals).
 * - Allocates across active, non-expired batches in ascending expiry order.
 * - Uses optimistic compare-and-swap updates to prevent concurrent overselling.
 * - Inserts `sales`, `sale_items` (exact batch_id), and `stock_movements` (`sale_deduction`)
 *   inside one write transaction; rolls back completely if any line fails.
 */
export async function completePosSale(db, auth, input) {
  const storeId = auth.storeId;
  const cashierId = auth.userId;
  const todayIso = getTodayIsoDate(auth.store?.timezone || 'Asia/Kolkata');
  const nowIso = new Date().toISOString();

  const tx = await db.transaction('write');

  try {
    const saleId = crypto.randomUUID();
    const billNumber = generateBillNumber(todayIso);
    let subtotalPaise = 0;
    const allocatedLines = [];

    for (const reqItem of input.items) {
      const product = await findProductById(tx, storeId, reqItem.productId);
      if (!product || !product.isActive) {
        throw new AppError(
          400,
          'INVALID_PRODUCT',
          'One or more products are unavailable or archived in your store.',
          { productId: reqItem.productId }
        );
      }

      const eligibleBatches = await findEligibleFefoBatches(tx, storeId, product.id, todayIso);
      const totalAvailable = roundQty(
        eligibleBatches.reduce((sum, b) => sum + b.remainingQty, 0)
      );

      if (totalAvailable < reqItem.quantity) {
        throw new AppError(
          400,
          'INSUFFICIENT_STOCK',
          `Insufficient sellable stock for "${product.name}". Requested: ${reqItem.quantity} ${product.unit}, available: ${totalAvailable} ${product.unit}.`,
          {
            productId: product.id,
            productName: product.name,
            requestedQty: reqItem.quantity,
            availableQty: totalAvailable,
          }
        );
      }

      let remainingToAllocate = roundQty(reqItem.quantity);
      for (const batch of eligibleBatches) {
        if (remainingToAllocate <= 0) break;

        const deductQty = roundQty(Math.min(remainingToAllocate, batch.remainingQty));
        const nextRemaining = roundQty(batch.remainingQty - deductQty);
        const nextStatus = nextRemaining === 0 ? 'depleted' : 'active';
        const lineTotalPaise = Math.round(deductQty * product.sellingPricePaise);

        allocatedLines.push({
          saleItemId: crypto.randomUUID(),
          movementId: crypto.randomUUID(),
          product,
          batch,
          deductQty,
          nextRemaining,
          nextStatus,
          unitPricePaise: product.sellingPricePaise,
          lineTotalPaise,
        });

        subtotalPaise += lineTotalPaise;
        remainingToAllocate = roundQty(remainingToAllocate - deductQty);
      }
    }

    if (input.discountPaise > subtotalPaise) {
      throw new AppError(
        400,
        'INVALID_DISCOUNT',
        'Discount cannot exceed the bill subtotal.',
        { discountPaise: 'Discount cannot exceed the subtotal.' }
      );
    }

    const totalPaise = subtotalPaise - input.discountPaise;

    await insertSale(tx, storeId, {
      id: saleId,
      cashierId,
      billNumber,
      soldAt: nowIso,
      paymentMethod: input.paymentMethod,
      subtotalPaise,
      discountPaise: input.discountPaise,
      totalPaise,
      status: 'completed',
      createdAt: nowIso,
    });

    for (const line of allocatedLines) {
      const updated = await updateBatchRemainingQtyIfUnchanged(
        tx,
        storeId,
        line.batch.id,
        line.batch.remainingQty,
        line.nextRemaining,
        line.nextStatus,
        nowIso
      );

      if (!updated) {
        throw new AppError(
          409,
          'STOCK_MODIFIED_CONCURRENTLY',
          `Stock for "${line.product.name}" changed during checkout. Please review cart and retry.`
        );
      }

      await insertSaleItem(tx, {
        id: line.saleItemId,
        saleId,
        productId: line.product.id,
        batchId: line.batch.id,
        quantity: line.deductQty,
        unitPricePaise: line.unitPricePaise,
        discountPaise: 0,
        lineTotalPaise: line.lineTotalPaise,
      });

      await insertStockMovement(tx, storeId, {
        id: line.movementId,
        productId: line.product.id,
        batchId: line.batch.id,
        movementType: 'sale_deduction',
        quantityDelta: -line.deductQty,
        balanceAfter: line.nextRemaining,
        referenceType: 'sale',
        referenceId: saleId,
        reason: `POS sale (${billNumber})`,
        performedBy: cashierId,
        createdAt: nowIso,
      });
    }

    await tx.commit();
    return getSaleDetailOrThrow(db, storeId, saleId);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
