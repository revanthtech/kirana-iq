import { AppError } from '../utils/AppError.js';

const ALLOWED_STATUSES = new Set([
  'open_and_ack',
  'open',
  'acknowledged',
  'resolved',
  'dismissed',
  'all',
]);
const ALLOWED_SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);
const ALLOWED_ALERT_TYPES = new Set([
  'expiry_risk',
  'expired_stock',
  'low_stock',
  'stockout_risk',
  'reorder_recommendation',
  'overstock',
]);

export const ALL_ALERT_ACTION_TYPES = new Set([
  'acknowledged',
  'marked_discount',
  'created_purchase_order',
  'wrote_off_expired',
  'dismissed',
  'snoozed',
  'note_added',
]);

export const CASHIER_ALLOWED_ACTION_TYPES = new Set(['acknowledged', 'note_added']);

export const TERMINAL_STATUS_CHANGING_ACTIONS = new Set([
  'acknowledged',
  'snoozed',
  'marked_discount',
  'created_purchase_order',
  'wrote_off_expired',
  'dismissed',
]);

function parseStrictInt(raw, fieldName, fallback, { min = 1, max = 100 }, details) {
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

export function validateAlertListQuery(query = {}) {
  const details = {};

  const rawStatus =
    query.status === undefined || query.status === null || String(query.status).trim() === ''
      ? 'open_and_ack'
      : String(query.status).trim();
  if (!ALLOWED_STATUSES.has(rawStatus)) {
    details.status = 'Invalid status filter.';
  }

  const rawSeverity =
    query.severity === undefined || query.severity === null ? '' : String(query.severity).trim();
  if (rawSeverity && !ALLOWED_SEVERITIES.has(rawSeverity)) {
    details.severity = 'Invalid severity filter.';
  }

  const rawType =
    query.alertType === undefined || query.alertType === null ? '' : String(query.alertType).trim();
  if (rawType && !ALLOWED_ALERT_TYPES.has(rawType)) {
    details.alertType = 'Invalid alertType filter.';
  }

  const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
  const page = parseStrictInt(query.page, 'page', 1, { min: 1, max: 10000 }, details);
  const limit = parseStrictInt(query.limit, 'limit', 20, { min: 1, max: 100 }, details);

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid alert query parameters.', details);
  }

  return {
    status: rawStatus,
    severity: rawSeverity,
    alertType: rawType,
    productId,
    page,
    limit,
  };
}

export function validateAlertActionInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid alert action payload.');
  }

  const actionType = typeof body.actionType === 'string' ? body.actionType.trim() : '';
  const notes =
    body.notes === undefined || body.notes === null || String(body.notes).trim() === ''
      ? null
      : String(body.notes).trim();

  const applyDiscount = body.applyDiscount === true;
  const allowBelowCost = body.allowBelowCost === true;
  const resolveAlert = body.resolveAlert === undefined ? true : Boolean(body.resolveAlert);

  let discountPercent = null;
  let discountedPricePaise = null;

  const details = {};
  if (!ALL_ALERT_ACTION_TYPES.has(actionType)) {
    details.actionType = 'Invalid alert action type.';
  }
  if (actionType === 'note_added' && !notes) {
    details.notes = 'Note text is required when adding a note.';
  }
  if (notes && notes.length > 500) {
    details.notes = 'Notes must be 500 characters or fewer.';
  }

  if (applyDiscount) {
    if (actionType !== 'marked_discount') {
      details.applyDiscount = 'applyDiscount is only valid with actionType marked_discount.';
    }

    const hasPct =
      body.discountPercent !== undefined &&
      body.discountPercent !== null &&
      body.discountPercent !== '';
    const hasPrice =
      body.discountedPricePaise !== undefined &&
      body.discountedPricePaise !== null &&
      body.discountedPricePaise !== '';

    if (hasPct && hasPrice) {
      details.discountPercent = 'Provide either discountPercent or discountedPricePaise, not both.';
    } else if (!hasPct && !hasPrice) {
      details.discountPercent = 'Provide either a discount percentage or a new selling price.';
    } else if (hasPct) {
      const parsedPct = Number(body.discountPercent);
      if (!Number.isFinite(parsedPct) || parsedPct <= 0 || parsedPct > 90) {
        details.discountPercent = 'Discount percentage must be greater than 0 and at most 90.';
      } else {
        discountPercent = Math.round(parsedPct * 100) / 100;
      }
    } else if (hasPrice) {
      const parsedPrice = Number(body.discountedPricePaise);
      if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
        details.discountedPricePaise = 'Discounted price must be a non-negative integer in paise.';
      } else {
        discountedPricePaise = parsedPrice;
      }
    }
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    actionType,
    notes,
    applyDiscount,
    discountPercent,
    discountedPricePaise,
    allowBelowCost,
    resolveAlert,
  };
}

export function validateIntelligenceParams(query = {}) {
  const details = {};
  const lookbackDays = parseStrictInt(
    query.lookbackDays,
    'lookbackDays',
    30,
    { min: 7, max: 90 },
    details
  );
  const expiryHorizonDays = parseStrictInt(
    query.expiryHorizonDays,
    'expiryHorizonDays',
    14,
    { min: 1, max: 60 },
    details
  );

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid intelligence parameters.', details);
  }

  return { lookbackDays, expiryHorizonDays };
}
