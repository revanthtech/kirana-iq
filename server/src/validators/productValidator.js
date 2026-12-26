import { AppError } from '../utils/AppError.js';

export const ALLOWED_UNITS = new Set(['pcs', 'kg', 'g', 'L', 'ml', 'pack']);
const ALLOWED_SORT_BY = new Set([
  'name',
  'sku',
  'category',
  'sellingPricePaise',
  'mrpPaise',
  'createdAt',
  'updatedAt',
]);
const SKU_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,49}$/;
const BARCODE_PATTERN = /^\S{4,64}$/;

function parsePositiveInt(raw, fallback, { min = 1, max = 100 } = {}) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num < min) return fallback;
  return Math.min(num, max);
}

function normalizeOptionalString(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
}

export function validateProductListQuery(query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const category = typeof query.category === 'string' ? query.category.trim().slice(0, 60) : '';
  const rawStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'active';
  const status = ['active', 'archived', 'all'].includes(rawStatus) ? rawStatus : 'active';
  const supplierId = typeof query.supplierId === 'string' ? query.supplierId.trim() : '';

  let perishable = null;
  if (query.perishable === 'true') perishable = true;
  if (query.perishable === 'false') perishable = false;

  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 20, { min: 1, max: 100 });
  const sortBy = ALLOWED_SORT_BY.has(query.sortBy) ? query.sortBy : 'name';
  const sortOrder = String(query.sortOrder || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';

  return { search, category, status, perishable, supplierId, page, limit, sortBy, sortOrder };
}

export function validateProductCreateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product payload');
  }

  const details = {};
  const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : '';
  const barcode = normalizeOptionalString(body.barcode);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const brand = normalizeOptionalString(body.brand);
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const unit = typeof body.unit === 'string' ? body.unit.trim() : 'pcs';
  const defaultSupplierId = normalizeOptionalString(body.defaultSupplierId);

  const mrpPaise = Number(body.mrpPaise);
  const sellingPricePaise = Number(body.sellingPricePaise);
  const reorderLevel =
    body.reorderLevel === undefined || body.reorderLevel === null || body.reorderLevel === ''
      ? 0
      : Number(body.reorderLevel);
  const isPerishable = body.isPerishable === true;

  if (!SKU_PATTERN.test(sku)) {
    details.sku = 'SKU must be 2–50 characters using letters, numbers, hyphens, or underscores.';
  }
  if (barcode && !BARCODE_PATTERN.test(barcode)) {
    details.barcode = 'Barcode must be 4–64 characters with no spaces.';
  }
  if (name.length < 2 || name.length > 150) {
    details.name = 'Product name must be between 2 and 150 characters.';
  }
  if (brand && brand.length > 100) {
    details.brand = 'Brand must be 100 characters or fewer.';
  }
  if (category.length < 2 || category.length > 60) {
    details.category = 'Category must be between 2 and 60 characters.';
  }
  if (!ALLOWED_UNITS.has(unit)) {
    details.unit = 'Unit must be one of: pcs, kg, g, L, ml, pack.';
  }
  if (!Number.isInteger(mrpPaise) || mrpPaise < 0) {
    details.mrpPaise = 'MRP must be a non-negative integer value in paise.';
  }
  if (!Number.isInteger(sellingPricePaise) || sellingPricePaise < 0) {
    details.sellingPricePaise = 'Selling price must be a non-negative integer value in paise.';
  }
  if (
    Number.isInteger(mrpPaise) &&
    Number.isInteger(sellingPricePaise) &&
    mrpPaise >= 0 &&
    sellingPricePaise > mrpPaise
  ) {
    details.sellingPricePaise = 'Selling price cannot exceed MRP.';
  }
  if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
    details.reorderLevel = 'Reorder level must be a non-negative number.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return {
    sku,
    barcode,
    name,
    brand,
    category,
    unit,
    mrpPaise,
    sellingPricePaise,
    reorderLevel,
    isPerishable,
    defaultSupplierId,
  };
}

export function validateProductUpdateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product update payload');
  }

  const updates = {};
  const details = {};

  if (Object.prototype.hasOwnProperty.call(body, 'sku')) {
    const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : '';
    if (!SKU_PATTERN.test(sku)) {
      details.sku = 'SKU must be 2–50 characters using letters, numbers, hyphens, or underscores.';
    } else {
      updates.sku = sku;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'barcode')) {
    const barcode = normalizeOptionalString(body.barcode);
    if (barcode && !BARCODE_PATTERN.test(barcode)) {
      details.barcode = 'Barcode must be 4–64 characters with no spaces.';
    } else {
      updates.barcode = barcode;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'name')) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 150) {
      details.name = 'Product name must be between 2 and 150 characters.';
    } else {
      updates.name = name;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'brand')) {
    const brand = normalizeOptionalString(body.brand);
    if (brand && brand.length > 100) {
      details.brand = 'Brand must be 100 characters or fewer.';
    } else {
      updates.brand = brand;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'category')) {
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    if (category.length < 2 || category.length > 60) {
      details.category = 'Category must be between 2 and 60 characters.';
    } else {
      updates.category = category;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'unit')) {
    const unit = typeof body.unit === 'string' ? body.unit.trim() : '';
    if (!ALLOWED_UNITS.has(unit)) {
      details.unit = 'Unit must be one of: pcs, kg, g, L, ml, pack.';
    } else {
      updates.unit = unit;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'mrpPaise')) {
    const mrpPaise = Number(body.mrpPaise);
    if (!Number.isInteger(mrpPaise) || mrpPaise < 0) {
      details.mrpPaise = 'MRP must be a non-negative integer value in paise.';
    } else {
      updates.mrpPaise = mrpPaise;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'sellingPricePaise')) {
    const sellingPricePaise = Number(body.sellingPricePaise);
    if (!Number.isInteger(sellingPricePaise) || sellingPricePaise < 0) {
      details.sellingPricePaise = 'Selling price must be a non-negative integer value in paise.';
    } else {
      updates.sellingPricePaise = sellingPricePaise;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'reorderLevel')) {
    const reorderLevel = Number(body.reorderLevel);
    if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
      details.reorderLevel = 'Reorder level must be a non-negative number.';
    } else {
      updates.reorderLevel = reorderLevel;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'isPerishable')) {
    if (typeof body.isPerishable !== 'boolean') {
      details.isPerishable = 'isPerishable must be a boolean.';
    } else {
      updates.isPerishable = body.isPerishable;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'defaultSupplierId')) {
    updates.defaultSupplierId = normalizeOptionalString(body.defaultSupplierId);
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }
  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Provide at least one field to update.');
  }

  return updates;
}
