const DAY = 86400000;
const sampleEnd = Date.UTC(2026, 11, 4);
const labelDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const labelMonth = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

function dayOf(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return null;
  const time = Date.parse(value.slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value.slice(0, 10) ? time : null;
}

export function recordWindow(period, demo, now = Date.now()) {
  const end = demo ? sampleEnd : Math.floor(now / DAY) * DAY;
  const days = { Day: 1, Week: 7, Month: 30, Year: 365 }[period];
  return { start: days ? end - (days - 1) * DAY : -Infinity, end };
}

export function recordsByPeriod(records, period, window, dateField, valueFor = () => 1) {
  const { start, end } = window;
  const points = new Map();
  const monthly = period === 'Year';
  let firstYear = new Date(end).getUTCFullYear();
  function bucket(day) {
    const date = new Date(day);
    if (period === 'All') {
      const year = date.getUTCFullYear();
      return { key: year, label: String(year) };
    }
    if (monthly) {
      const key = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
      return { key, label: labelMonth.format(key) };
    }
    const step = period === 'Month' ? 5 * DAY : DAY;
    const key = start + Math.floor((day - start) / step) * step;
    const last = Math.min(key + step - DAY, end);
    return { key, label: step === DAY ? labelDate.format(key) : labelDate.format(key) + '–' + labelDate.format(last) };
  }
  let recordsUsed = 0;
  for (const record of records) {
    const date = dayOf(record[dateField]);
    const value = valueFor(record);
    if (date === null || date < start || date > end || !Number.isFinite(value) || value < 0) continue;
    const { key, label } = bucket(date);
    points.set(key, { label, value: (points.get(key)?.value ?? 0) + value });
    if (period === 'All') firstYear = Math.min(firstYear, key);
    recordsUsed += 1;
  }
  if (!recordsUsed) return { points: [], total: 0 };
  if (period === 'All') {
    const finalYear = new Date(end).getUTCFullYear();
    const step = Math.max(1, Math.ceil((finalYear - firstYear + 1) / 9));
    const years = [];
    for (let first = firstYear; first <= finalYear; first += step) {
      const last = Math.min(finalYear, first + step - 1);
      let value = 0;
      for (let year = first; year <= last; year += 1) value += points.get(year)?.value ?? 0;
      years.push({ label: first === last ? String(first) : first + '–' + last, value });
    }
    return { points: years, total: years.reduce((sum, item) => sum + item.value, 0) };
  }
  for (let date = start; date <= end; date += DAY) {
    const { key, label } = bucket(date);
    if (!points.has(key)) points.set(key, { label, value: 0 });
  }
  const ordered = [...points].sort(([a], [b]) => a - b).map(([, item]) => item);
  return { points: ordered, total: ordered.reduce((sum, item) => sum + item.value, 0) };
}

export function paymentAmount(record) {
  if (!['number', 'string'].includes(typeof record.amount) || String(record.amount).trim() === '') return NaN;
  return Math.round(Number(record.amount) * 100);
}

export function inPeriod(records, dateField, { start, end }) {
  return records.filter(record => {
    const day = dayOf(record[dateField]);
    return day !== null && day >= start && day <= end;
  });
}
