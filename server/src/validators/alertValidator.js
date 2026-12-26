import { AppError } from '../utils/AppError.js';

const ALLOWED_STATUSES = new Set(['open_and_ack', 'open', 'acknowledged', 'resolved', 'dismissed', 'all']);
const ALLOWED_SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);
const ALLOWED_ALERT_TYPES = new Set([
  'expiry_risk',
  'expired_stock',
  'low_stock',
  'stockout_risk',
  'reorder_recommendation',
  'overstock',
]);
const ALLOWED_ACTION_TYPES = new Set([
  'acknowledged',
  'marked_discount',
  'created_purchase_order',
  'wrote_off_expired',
  'dismissed',
  'snoozed',
  'note_added',
]);

function parsePositiveInt(raw, fallback, { min = 1, max = 100 } = {}) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num < min) return fallback;
  return Math.min(num, max);
}

export function validateAlertListQuery(query = {}) {
  const rawStatus = typeof query.status === 'string' ? query.status.trim() : 'open_and_ack';
  const status = ALLOWED_STATUSES.has(rawStatus) ? rawStatus : 'open_and_ack';
  const rawSeverity = typeof query.severity === 'string' ? query.severity.trim() : '';
  const severity = ALLOWED_SEVERITIES.has(rawSeverity) ? rawSeverity : '';
  const rawType = typeof query.alertType === 'string' ? query.alertType.trim() : '';
  const alertType = ALLOWED_ALERT_TYPES.has(rawType) ? rawType : '';
  const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 20, { min: 1, max: 100 });
  return { status, severity, alertType, productId, page, limit };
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

  const details = {};
  if (!ALLOWED_ACTION_TYPES.has(actionType)) {
    details.actionType = 'Invalid alert action type.';
  }
  if (notes && notes.length > 500) {
    details.notes = 'Notes must be 500 characters or fewer.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return { actionType, notes };
}

export function validateIntelligenceParams(query = {}) {
  const lookbackDays = parsePositiveInt(query.lookbackDays, 30, { min: 7, max: 90 });
  const expiryHorizonDays = parsePositiveInt(query.expiryHorizonDays, 14, { min: 1, max: 60 });
  return { lookbackDays, expiryHorizonDays };
}
