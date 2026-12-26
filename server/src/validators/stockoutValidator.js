import { AppError } from '../utils/AppError.js';
import { roundQty } from '../utils/date.js';

const ALLOWED_EVENT_TYPES = new Set(['customer_request', 'shelf_empty', 'partial_fulfillment']);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parseStrictInt(raw, fieldName, fallback, { min = 1, max = 100 } = {}, details) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const str = String(raw).trim();
  if (!/^-?\d+$/.test(str)) {
    details[fieldName] = `${fieldName} must be an integer between ${min} and ${max}.`;
    return fallback;
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num) || num < min || num > max) {
    details[fieldName] = `${fieldName} must be between ${min} and ${max}.`;
    return fallback;
  }
  return num;
}

export function validateStockoutListQuery(query = {}) {
  const details = {};
  const productId = typeof query.productId === 'string' ? query.productId.trim() : '';

  const rawType =
    query.eventType === undefined || query.eventType === null ? '' : String(query.eventType).trim();
  if (rawType && !ALLOWED_EVENT_TYPES.has(rawType)) {
    details.eventType = 'Invalid eventType filter.';
  }

  const rawFrom =
    query.dateFrom === undefined || query.dateFrom === null ? '' : String(query.dateFrom).trim();
  if (rawFrom && !isValidIsoDate(rawFrom)) {
    details.dateFrom = 'dateFrom must be a valid YYYY-MM-DD date.';
  }

  const rawTo =
    query.dateTo === undefined || query.dateTo === null ? '' : String(query.dateTo).trim();
  if (rawTo && !isValidIsoDate(rawTo)) {
    details.dateTo = 'dateTo must be a valid YYYY-MM-DD date.';
  }

  if (rawFrom && rawTo && !details.dateFrom && !details.dateTo && rawFrom > rawTo) {
    details.dateRange = 'dateFrom cannot be after dateTo.';
  }

  const page = parseStrictInt(query.page, 'page', 1, { min: 1, max: 10000 }, details);
  const limit = parseStrictInt(query.limit, 'limit', 15, { min: 1, max: 100 }, details);

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid stockout query parameters.', details);
  }

  return {
    productId,
    eventType: rawType,
    dateFrom: rawFrom,
    dateTo: rawTo,
    page,
    limit,
  };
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

  if (eventType === 'shelf_empty') {
    if (fulfilledQty > 0) {
      details.fulfilledQty = 'Shelf-empty observations cannot have fulfilled quantity > 0.';
    }
    if (requestedQty !== null) {
      details.requestedQty =
        'Use customer_request or partial_fulfillment when a customer requested a specific quantity.';
    }
  }

  if (eventType === 'customer_request' && fulfilledQty > 0) {
    details.fulfilledQty = 'Use partial_fulfillment when part of a customer request was fulfilled.';
  }

  if (eventType === 'partial_fulfillment') {
    if (fulfilledQty <= 0) {
      details.fulfilledQty = 'Partial fulfillment must have fulfilled quantity > 0.';
    }
    if (requestedQty !== null && fulfilledQty >= requestedQty) {
      details.fulfilledQty = 'Fulfilled quantity must be less than requested quantity for partial fulfillment.';
    }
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
