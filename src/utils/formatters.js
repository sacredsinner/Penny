/**
 * Today's date as YYYY-MM-DD in the user's own timezone.
 * (new Date().toISOString() gives the UTC date, which is yesterday/tomorrow
 * for part of the day in many timezones.)
 */
export function todayLocalIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Parses 'YYYY-MM-DD' as a local calendar date (not UTC midnight). */
export function parseLocalDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(dateStr);
}

export function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = parseLocalDate(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

export function formatMonthYear(monthStr) {
  if (!monthStr || !monthStr.includes('-')) return monthStr;
  try {
    const [year, month] = monthStr.split('-');
    const d = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  } catch {
    return monthStr;
  }
}
