import { AppError } from '../utils/AppError.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORBIDDEN_REGISTER_FIELDS = ['role', 'storeId', 'store_id', 'isDemo', 'is_demo', 'isActive', 'is_active'];

export function normalizeEmail(rawEmail) {
  return typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
}

export function validateRegisterInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid registration payload');
  }

  const details = {};

  for (const field of FORBIDDEN_REGISTER_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      details[field] = 'This field cannot be supplied during public registration.';
    }
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const storeName = typeof body.storeName === 'string' ? body.storeName.trim() : '';
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  const city = typeof body.city === 'string' && body.city.trim() ? body.city.trim() : null;
  const state = typeof body.state === 'string' && body.state.trim() ? body.state.trim() : null;

  if (name.length < 2 || name.length > 100) {
    details.name = 'Full name must be between 2 and 100 characters.';
  }
  if (storeName.length < 2 || storeName.length > 120) {
    details.storeName = 'Store name must be between 2 and 120 characters.';
  }
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    details.email = 'Enter a valid email address.';
  }
  if (password.length < 8 || password.length > 128) {
    details.password = 'Password must be between 8 and 128 characters.';
  }
  if (city && city.length > 80) {
    details.city = 'City must be 80 characters or fewer.';
  }
  if (state && state.length > 80) {
    details.state = 'State must be 80 characters or fewer.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return { name, storeName, email, password, city, state };
}

export function validateLoginInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid login payload');
  }

  const details = {};
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  const remember = body.remember === true;

  if (!email || !EMAIL_PATTERN.test(email)) {
    details.email = 'Enter a valid email address.';
  }
  if (!password || password.length > 128) {
    details.password = 'Password is required.';
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details);
  }

  return { email, password, remember };
}
