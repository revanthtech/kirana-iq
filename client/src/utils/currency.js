const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPaiseToInr(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return '₹0.00';
  return INR_FORMATTER.format(num / 100);
}

export function paiseToRupeeInput(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return '';
  return (num / 100).toFixed(2);
}

export function parseRupeesToPaise(input) {
  const trimmed = String(input ?? '').trim();
  if (trimmed === '') return NaN;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return Math.round(num * 100);
}
