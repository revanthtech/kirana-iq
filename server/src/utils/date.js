/**
 * Returns today's date as YYYY-MM-DD in the given IANA timezone (default Asia/Kolkata).
 */
export function getTodayIsoDate(timeZone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Computes the UTC offset in milliseconds for an instant in an IANA timezone.
 */
function getTimeZoneOffsetMs(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const asUtcMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return asUtcMs - utcMs;
}

/**
 * Converts a local YYYY-MM-DD start-of-day (00:00:00.000) in `timeZone` to a UTC ISO string.
 */
export function getLocalDayStartUtcIso(isoDate, timeZone = 'Asia/Kolkata') {
  const [y, m, d] = isoDate.split('-').map(Number);
  const naiveUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  try {
    const offset = getTimeZoneOffsetMs(naiveUtcMs, timeZone);
    return new Date(naiveUtcMs - offset).toISOString();
  } catch {
    return new Date(naiveUtcMs).toISOString();
  }
}

/**
 * Converts a local YYYY-MM-DD end-of-day (23:59:59.999) in `timeZone` to a UTC ISO string.
 */
export function getLocalDayEndUtcIso(isoDate, timeZone = 'Asia/Kolkata') {
  const [y, m, d] = isoDate.split('-').map(Number);
  const naiveUtcSecMs = Date.UTC(y, m - 1, d, 23, 59, 59, 0);
  try {
    const offset = getTimeZoneOffsetMs(naiveUtcSecMs, timeZone);
    return new Date(naiveUtcSecMs - offset + 999).toISOString();
  } catch {
    return new Date(naiveUtcSecMs + 999).toISOString();
  }
}

export function roundQty(value) {
  return Math.round(Number(value) * 1000) / 1000;
}
