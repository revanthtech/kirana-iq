import { AppError } from '../utils/AppError.js';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

export function validatePurchaseListQuery(query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const supplierId = typeof query.supplierId === 'string' ? query.supplierId.trim() : '';
  const rawStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'all';
  const status = ['all', 'draft', 'received', 'cancelled'].includes(rawStatus) ? rawStatus : 'all';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 15, { min: 1, max: 100 });
  return { search, supplierId, status, page, limit };
}

export function validateCreatePurchaseInput(body, defaultDateIso) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid purchase payload');
  }

  const details = {};
  const supplierId = typeof body.supplierId === 'string' ? body.supplierId.trim() : '';
  const invoiceNumber =
    body.invoiceNumber === undefined || body.invoiceNumber === null || String(body.invoiceNumber).trim() === ''
      ? null
      : String(body.invoiceNumber).trim();
  const notes =
    body.notes === undefined || body.notes === null || String(body.notes).trim() === ''
      ? null
      : String(body.notes).trim();

  const rawDate =
    body.purchaseDate === undefined || body.purchaseDate === null || String(body.purchaseDate).trim() === ''
      ? defaultDateIso
      : String(body.purchaseDate).trim();

  if (!supplierId) {
    details.supplierId = 'Select an active supplier.';
  }
  if (!isValidIsoDate(rawDate)) {
    details.purchaseDate = 'Purchase date must be a valid YYYY-MM-DD date.';
  }
  if (invoiceNumber && invoiceNumber.length > 80) {
    details.invoiceNumber = 'Invoice number must be 80 characters or fewer.';
  }
  if (notes && notes.length > 500) {
    details.notes = 'Notes must be 500 characters or fewer.';
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    details.items = 'Add at least one line item to record a purchase.';
  } else if (rawItems.length > 100) {
    details.items = 'A single purchase cannot contain more than 100 line items.';
  }

  const items = [];
  rawItems.forEach((raw, idx) => {
    const prefix = `items.${idx}`;
    const productId = typeof raw?.productId === 'string' ? raw.productId.trim() : '';
    const batchCode = typeof raw?.batchCode === 'string' ? raw.batchCode.trim() : '';
    const expiryDate =
      raw?.expiryDate === undefined || raw?.expiryDate === null || String(raw.expiryDate).trim() === ''
        ? null
        : String(raw.expiryDate).trim();
    const rawQty = Number(raw?.quantity);
    const quantity = Number.isFinite(rawQty) ? roundQty(rawQty) : NaN;
    const unitCostPaise = Number(raw?.unitCostPaise);

    if (!productId) {
      details[`${prefix}.productId`] = 'Product is required.';
    }
    if (batchCode.length < 2 || batchCode.length > 64) {
      details[`${prefix}.batchCode`] = 'Batch code must be between 2 and 64 characters.';
    }
    if (expiryDate && !isValidIsoDate(expiryDate)) {
      details[`${prefix}.expiryDate`] = 'Expiry date must be a valid YYYY-MM-DD date.';
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      details[`${prefix}.quantity`] = 'Quantity must be greater than 0.';
    }
    if (!Number.isInteger(unitCostPaise) || unitCostPaise < 0) {
      details[`${prefix}.unitCostPaise`] = 'Unit cost must be a non-negative integer in paise.';
    }

    items.push({
      productId,
      batchCode,
      expiryDate,
      quantity,
      unitCostPaise,
    });
  });

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    supplierId,
    invoiceNumber,
    purchaseDate: rawDate,
    notes,
    items,
  };
}
