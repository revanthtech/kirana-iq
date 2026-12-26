import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { getLocalDayStartUtcIso, getLocalDayEndUtcIso } from '../utils/date.js';
import { findProductById } from '../repositories/productRepository.js';
import {
  insertStockoutEvent,
  findStockoutEventById,
  listStockoutEvents,
} from '../repositories/stockoutRepository.js';

export async function getStockoutEvents(db, storeId, query, timeZone = 'Asia/Kolkata') {
  const mappedQuery = {
    ...query,
    observedAtFrom: query.dateFrom ? getLocalDayStartUtcIso(query.dateFrom, timeZone) : '',
    observedAtTo: query.dateTo ? getLocalDayEndUtcIso(query.dateTo, timeZone) : '',
  };
  return listStockoutEvents(db, storeId, mappedQuery);
}

/**
 * Logs a missed-demand observation strictly separate from `sales` and `sale_items`.
 * Rejects archived products so inactive catalog items cannot accumulate fake missed demand.
 */
export async function logStockoutEvent(db, auth, input) {
  const product = await findProductById(db, auth.storeId, input.productId);
  if (!product) {
    throw new AppError(
      400,
      'INVALID_PRODUCT',
      'Selected product does not exist in your store.',
      { productId: 'Select a valid product from your store.' }
    );
  }

  if (!product.isActive) {
    throw new AppError(
      400,
      'ARCHIVED_PRODUCT',
      'Cannot log new stockout observations for an archived product.',
      { productId: 'Restore this product before logging missed demand.' }
    );
  }

  const id = crypto.randomUUID();
  const observedAt = new Date().toISOString();

  await insertStockoutEvent(db, auth.storeId, {
    id,
    productId: product.id,
    loggedBy: auth.userId,
    eventType: input.eventType,
    requestedQty: input.requestedQty,
    fulfilledQty: input.fulfilledQty,
    observedAt,
    notes: input.notes,
  });

  const event = await findStockoutEventById(db, auth.storeId, id);
  return { event };
}
