import { AppError } from '../utils/AppError.js';

const ALLOWED_RANGES = new Set(['7d', '30d', '90d', 'custom']);
const ALLOWED_GRANULARITIES = new Set(['auto', 'daily', 'weekly', 'monthly']);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateAnalyticsQuery(query = {}) {
  const details = {};

  const rawRange =
    query.range === undefined || query.range === null || String(query.range).trim() === ''
      ? '30d'
      : String(query.range).trim();
  if (!ALLOWED_RANGES.has(rawRange)) {
    details.range = 'Range must be one of 7d, 30d, 90d, or custom.';
  }

  const rawGranularity =
    query.granularity === undefined ||
    query.granularity === null ||
    String(query.granularity).trim() === ''
      ? 'auto'
      : String(query.granularity).trim();
  if (!ALLOWED_GRANULARITIES.has(rawGranularity)) {
    details.granularity = 'Granularity must be auto, daily, weekly, or monthly.';
  }

  const rawCategory =
    query.category === undefined || query.category === null ? '' : String(query.category).trim();
  if (rawCategory.length > 80) {
    details.category = 'Category filter must be 80 characters or fewer.';
  }

  const rawFrom =
    query.dateFrom === undefined || query.dateFrom === null ? '' : String(query.dateFrom).trim();
  const rawTo =
    query.dateTo === undefined || query.dateTo === null ? '' : String(query.dateTo).trim();

  if (rawRange === 'custom') {
    if (!rawFrom || !isValidIsoDate(rawFrom)) {
      details.dateFrom = 'Custom range requires a valid YYYY-MM-DD dateFrom.';
    }
    if (!rawTo || !isValidIsoDate(rawTo)) {
      details.dateTo = 'Custom range requires a valid YYYY-MM-DD dateTo.';
    }
    if (rawFrom && rawTo && !details.dateFrom && !details.dateTo) {
      if (rawFrom > rawTo) {
        details.dateRange = 'dateFrom cannot be after dateTo.';
      } else {
        const spanDays =
          Math.round(
            (Date.parse(`${rawTo}T00:00:00.000Z`) - Date.parse(`${rawFrom}T00:00:00.000Z`)) /
              MS_PER_DAY
          ) + 1;
        if (spanDays > 366) {
          details.dateRange = 'Custom date range cannot exceed 366 days.';
        }
      }
    }
  } else {
    if (rawFrom && !isValidIsoDate(rawFrom)) {
      details.dateFrom = 'dateFrom must be a valid YYYY-MM-DD date.';
    }
    if (rawTo && !isValidIsoDate(rawTo)) {
      details.dateTo = 'dateTo must be a valid YYYY-MM-DD date.';
    }
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid analytics query parameters.', details);
  }

  return {
    range: rawRange,
    dateFrom: rawFrom,
    dateTo: rawTo,
    category: rawCategory,
    granularity: rawGranularity,
  };
}
