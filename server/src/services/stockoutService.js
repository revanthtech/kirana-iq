import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { findProductById } from '../repositories/productRepository.js';
import {
  insertStockoutEvent,
  findStockoutEventById,
  listStockoutEvents,
} from '../repositories/stockoutRepository.js';

export async function getStockoutEvents(db, storeId, query) {
  return listStockoutEvents(db, storeId, query);
}

/**
 * Logs a missed-demand observation strictly separate from `sales` and `sale_items`.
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
