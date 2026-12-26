import { AppError } from '../utils/AppError.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+\-\s()]{7,20}$/;
const ALLOWED_SORT_BY = new Set(['name', 'leadTimeDays', 'createdAt', 'updatedAt']);

function parsePositiveInt(raw, fallback, { min = 1, max = 100 } = {}) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num < min) return fallback;
  return Math.min(num, max);
}

export function validateSupplierListQuery(query = {}) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const rawStatus = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'active';
  const status = ['active', 'archived', 'all'].includes(rawStatus) ? rawStatus : 'active';
  const page = parsePositiveInt(query.page, 1, { min: 1, max: 10000 });
  const limit = parsePositiveInt(query.limit, 20, { min: 1, max: 100 });
  const sortBy = ALLOWED_SORT_BY.has(query.sortBy) ? query.sortBy : 'name';
  const sortOrder = String(query.sortOrder || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';

  return { search, status, page, limit, sortBy, sortOrder };
}

export function validateSupplierCreateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid supplier payload');
  }

  const details = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const phone =
    body.phone === undefined || body.phone === null || String(body.phone).trim() === ''
      ? null
      : String(body.phone).trim();
  const email =
    body.email === undefined || body.email === null || String(body.email).trim() === ''
      ? null
      : String(body.email).trim().toLowerCase();
  const notes =
    body.notes === undefined || body.notes === null || String(body.notes).trim() === ''
      ? null
      : String(body.notes).trim();

  let leadTimeDays = 2;
  if (body.leadTimeDays !== undefined && body.leadTimeDays !== null && body.leadTimeDays !== '') {
    const parsed = Number(body.leadTimeDays);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 365) {
      details.leadTimeDays = 'Lead time must be a whole number between 0 and 365 days.';
    } else {
      leadTimeDays = parsed;
    }
  }

  if (name.length < 2 || name.length > 150) {
    details.name = 'Supplier name must be between 2 and 150 characters.';
  }
  if (phone && !PHONE_PATTERN.test(phone)) {
    details.phone = 'Enter a valid phone number (7–20 digits/symbols).';
  }
  if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) {
    details.email = 'Enter a valid email address.';
  }
  if (notes && notes.length > 500) {
    details.notes = 'Notes must be 500 characters or fewer.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return { name, phone, email, leadTimeDays, notes };
}

export function validateSupplierUpdateInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid supplier update payload');
  }

  const updates = {};
  const details = {};

  if (Object.prototype.hasOwnProperty.call(body, 'name')) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 150) {
      details.name = 'Supplier name must be between 2 and 150 characters.';
    } else {
      updates.name = name;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'phone')) {
    const phone =
      body.phone === null || String(body.phone).trim() === '' ? null : String(body.phone).trim();
    if (phone && !PHONE_PATTERN.test(phone)) {
      details.phone = 'Enter a valid phone number (7–20 digits/symbols).';
    } else {
      updates.phone = phone;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'email')) {
    const email =
      body.email === null || String(body.email).trim() === ''
        ? null
        : String(body.email).trim().toLowerCase();
    if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) {
      details.email = 'Enter a valid email address.';
    } else {
      updates.email = email;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'leadTimeDays')) {
    const parsed = Number(body.leadTimeDays);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 365) {
      details.leadTimeDays = 'Lead time must be a whole number between 0 and 365 days.';
    } else {
      updates.leadTimeDays = parsed;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'notes')) {
    const notes =
      body.notes === null || String(body.notes).trim() === '' ? null : String(body.notes).trim();
    if (notes && notes.length > 500) {
      details.notes = 'Notes must be 500 characters or fewer.';
    } else {
      updates.notes = notes;
    }
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }
  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Provide at least one field to update.');
  }

  return updates;
}
