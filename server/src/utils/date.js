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

export function roundQty(value) {
  return Math.round(Number(value) * 1000) / 1000;
}
