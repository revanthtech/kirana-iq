import { AppError } from '../utils/AppError.js';
import { roundQty } from '../utils/date.js';

const ALLOWED_EVENT_TYPES = new Set(['customer_request', 'shelf_empty', 'partial_fulfillment']);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

export function validateStockoutListQuery(query = {}) {
  const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
  const rawType = typeof query.eventType === 'string' ? query.eventType.trim() : '';
  const eventType = ALLOWED_EVENT_TYPES.has(rawType) ? rawType : '';
  const dateFrom = isValidIsoDate(query.dateFrom) ? query.dateFrom : '';
  const dateTo = isValidIsoDate(query.dateTo) ? query.dateTo : '';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 15, { min: 1, max: 100 });
  return { productId, eventType, dateFrom, dateTo, page, limit };
}

export function validateCreateStockoutInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid stockout event payload.');
  }

  const details = {};
  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
  const notes =
    body.notes === undefined || body.notes === null || String(body.notes).trim() === ''
      ? null
      : String(body.notes).trim();

  let requestedQty = null;
  if (body.requestedQty !== undefined && body.requestedQty !== null && body.requestedQty !== '') {
    const parsed = Number(body.requestedQty);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      details.requestedQty = 'Requested quantity must be greater than 0.';
    } else {
      requestedQty = roundQty(parsed);
    }
  }

  let fulfilledQty = 0;
  if (body.fulfilledQty !== undefined && body.fulfilledQty !== null && body.fulfilledQty !== '') {
    const parsed = Number(body.fulfilledQty);
    if (!Number.isFinite(parsed) || parsed < 0) {
      details.fulfilledQty = 'Fulfilled quantity cannot be negative.';
    } else {
      fulfilledQty = roundQty(parsed);
    }
  }

  if (!productId) details.productId = 'Select a product.';
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    details.eventType =
      'Event type must be customer_request, shelf_empty, or partial_fulfillment.';
  }
  if (eventType === 'partial_fulfillment' && fulfilledQty <= 0) {
    details.fulfilledQty = 'Partial fulfillment must have fulfilled quantity > 0.';
  }
  if (requestedQty !== null && fulfilledQty > requestedQty) {
    details.fulfilledQty = 'Fulfilled quantity cannot exceed requested quantity.';
  }
  if (notes && notes.length > 500) {
    details.notes = 'Notes must be 500 characters or fewer.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    productId,
    eventType,
    requestedQty,
    fulfilledQty,
    notes,
  };
}
