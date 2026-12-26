import { AppError } from '../utils/AppError.js';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_ADJUSTMENT_TYPES = new Set([
  'expiry_writeoff',
  'damage_writeoff',
  'manual_adjustment',
]);
const ALLOWED_MOVEMENT_TYPES = new Set([
  'opening_stock',
  'purchase_receipt',
  'sale_deduction',
  'customer_return',
  'expiry_writeoff',
  'damage_writeoff',
  'manual_adjustment',
]);

function roundQty(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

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

export function validateInventoryListQuery(query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const category = typeof query.category === 'string' ? query.category.trim().slice(0, 60) : '';
  const rawStockStatus =
    typeof query.stockStatus === 'string' ? query.stockStatus.trim().toLowerCase() : 'all';
  const stockStatus = ['all', 'in_stock', 'low_stock', 'out_of_stock', 'has_expired'].includes(
    rawStockStatus
  )
    ? rawStockStatus
    : 'all';
  const includeArchived = query.includeArchived === 'true';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 15, { min: 1, max: 100 });
  return { search, category, stockStatus, includeArchived, page, limit };
}

export function validateMovementListQuery(query = {}) {
  const productId = typeof query.productId === 'string' ? query.productId.trim() : '';
  const batchId = typeof query.batchId === 'string' ? query.batchId.trim() : '';
  const rawType = typeof query.movementType === 'string' ? query.movementType.trim() : '';
  const movementType = ALLOWED_MOVEMENT_TYPES.has(rawType) ? rawType : '';
  const dateFrom = isValidIsoDate(query.dateFrom) ? query.dateFrom : '';
  const dateTo = isValidIsoDate(query.dateTo) ? query.dateTo : '';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 20, { min: 1, max: 100 });
  return { productId, batchId, movementType, dateFrom, dateTo, page, limit };
}

export function validateOpeningStockInput(body, defaultDateIso) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid opening stock payload');
  }

  const details = {};
  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const supplierId =
    body.supplierId === undefined || body.supplierId === null || String(body.supplierId).trim() === ''
      ? null
      : String(body.supplierId).trim();
  const batchCode = typeof body.batchCode === 'string' ? body.batchCode.trim() : '';
  const receivedDate =
    body.receivedDate === undefined || body.receivedDate === null || String(body.receivedDate).trim() === ''
      ? defaultDateIso
      : String(body.receivedDate).trim();
  const expiryDate =
    body.expiryDate === undefined || body.expiryDate === null || String(body.expiryDate).trim() === ''
      ? null
      : String(body.expiryDate).trim();
  const rawQty = Number(body.quantity);
  const quantity = Number.isFinite(rawQty) ? roundQty(rawQty) : NaN;
  const unitCostPaise = Number(body.unitCostPaise);
  const reason =
    body.reason === undefined || body.reason === null || String(body.reason).trim() === ''
      ? 'Opening stock entry'
      : String(body.reason).trim();

  if (!productId) details.productId = 'Select an active product.';
  if (batchCode.length < 2 || batchCode.length > 64) {
    details.batchCode = 'Batch code must be between 2 and 64 characters.';
  }
  if (!isValidIsoDate(receivedDate)) {
    details.receivedDate = 'Received date must be a valid YYYY-MM-DD date.';
  }
  if (expiryDate && !isValidIsoDate(expiryDate)) {
    details.expiryDate = 'Expiry date must be a valid YYYY-MM-DD date.';
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    details.quantity = 'Quantity must be greater than 0.';
  }
  if (!Number.isInteger(unitCostPaise) || unitCostPaise < 0) {
    details.unitCostPaise = 'Unit cost must be a non-negative integer in paise.';
  }
  if (reason.length > 300) {
    details.reason = 'Reason must be 300 characters or fewer.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    productId,
    supplierId,
    batchCode,
    receivedDate,
    expiryDate,
    quantity,
    unitCostPaise,
    reason,
  };
}

export function validateBatchAdjustmentInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid batch adjustment payload');
  }

  const details = {};
  const movementType = typeof body.movementType === 'string' ? body.movementType.trim() : '';
  const rawDelta = Number(body.quantityDelta);
  const quantityDelta = Number.isFinite(rawDelta) ? roundQty(rawDelta) : NaN;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

  if (!ALLOWED_ADJUSTMENT_TYPES.has(movementType)) {
    details.movementType =
      'Movement type must be one of: expiry_writeoff, damage_writeoff, manual_adjustment.';
  }

  if (!Number.isFinite(quantityDelta) || quantityDelta === 0) {
    details.quantityDelta = 'Quantity change must be a non-zero number.';
  } else if (
    (movementType === 'expiry_writeoff' || movementType === 'damage_writeoff') &&
    quantityDelta > 0
  ) {
    details.quantityDelta = 'Write-offs must use a negative quantity change.';
  }

  if (reason.length < 3 || reason.length > 300) {
    details.reason = 'Provide a clear reason (3–300 characters).';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    movementType,
    quantityDelta,
    reason,
  };
}
