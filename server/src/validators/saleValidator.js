import { AppError } from '../utils/AppError.js';
import { roundQty } from '../utils/date.js';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_PAYMENT_METHODS = new Set(['cash', 'upi', 'card']);

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parsePositiveInt(raw, fallback, { min = 1, max = 100 } = {}) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num < min) return fallback;
  return Math.min(num, max);
}

export function validatePosCatalogQuery(query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const limit = parsePositiveInt(query.limit, 24, { min: 1, max: 100 });
  return { search, limit };
}

export function validateSaleListQuery(query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 80) : '';
  const rawPayment = typeof query.paymentMethod === 'string' ? query.paymentMethod.trim().toLowerCase() : '';
  const paymentMethod = ['cash', 'upi', 'card', 'credit'].includes(rawPayment) ? rawPayment : '';
  const dateFrom = isValidIsoDate(query.dateFrom) ? query.dateFrom : '';
  const dateTo = isValidIsoDate(query.dateTo) ? query.dateTo : '';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 15, { min: 1, max: 100 });
  return { search, paymentMethod, dateFrom, dateTo, page, limit };
}

export function validateCheckoutInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid checkout payload.');
  }

  const details = {};
  const paymentMethod =
    typeof body.paymentMethod === 'string' ? body.paymentMethod.trim().toLowerCase() : '';

  if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) {
    details.paymentMethod = 'Payment method must be cash, upi, or card.';
  }

  let discountPaise = 0;
  if (body.discountPaise !== undefined && body.discountPaise !== null && body.discountPaise !== '') {
    const parsedDiscount = Number(body.discountPaise);
    if (!Number.isInteger(parsedDiscount) || parsedDiscount < 0) {
      details.discountPaise = 'Discount must be a non-negative integer in paise.';
    } else {
      discountPaise = parsedDiscount;
    }
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    details.items = 'Add at least one item to complete checkout.';
  } else if (rawItems.length > 200) {
    details.items = 'A single bill cannot exceed 200 items.';
  }

  // Merge duplicate productIds cleanly so allocation handles combined quantity atomically.
  const merged = new Map();
  rawItems.forEach((raw, idx) => {
    const productId = typeof raw?.productId === 'string' ? raw.productId.trim() : '';
    const rawQty = Number(raw?.quantity);
    const quantity = Number.isFinite(rawQty) ? roundQty(rawQty) : NaN;

    if (!productId) {
      details[`items.${idx}.productId`] = 'Product ID is required.';
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      details[`items.${idx}.quantity`] = 'Quantity must be greater than 0.';
      return;
    }

    const prev = merged.get(productId) || 0;
    merged.set(productId, roundQty(prev + quantity));
  });

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    paymentMethod,
    discountPaise,
    items: Array.from(merged.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    })),
  };
}
