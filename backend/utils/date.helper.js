/**
 * Helper to compute exact date ranges based on Indian Standard Time (IST, UTC+05:30).
 * Rocco Play operates for Indian users and billing. Calculating "Today", "Yesterday",
 * "Weekly", "Monthly", and "Yearly" aligned with IST ensures that regardless of whether
 * the backend runs in UTC (AWS, Render, Linux VPS, Docker) or local system time,
 * the midnight boundaries match 12:00:00 AM IST (which is 18:30:00 UTC of previous day).
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // +05:30 in ms

function getIstDateRanges(referenceDate = new Date()) {
  const nowMs = referenceDate.getTime();
  const nowIST = new Date(nowMs + IST_OFFSET_MS);

  const y = nowIST.getUTCFullYear();
  const m = nowIST.getUTCMonth();
  const d = nowIST.getUTCDate();
  const dayOfWeek = nowIST.getUTCDay(); // 0 is Sunday

  // Start of today in IST mapped to UTC Date instance
  const startOfToday = new Date(Date.UTC(y, m, d) - IST_OFFSET_MS);
  const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
  const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);

  // Start of week (Sunday 00:00:00 IST)
  const startOfWeek = new Date(startOfToday.getTime() - dayOfWeek * 24 * 60 * 60 * 1000);

  // Start of month (1st of current month 00:00:00 IST)
  const startOfMonth = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);

  // Start of year (Jan 1st 00:00:00 IST)
  const startOfYear = new Date(Date.UTC(y, 0, 1) - IST_OFFSET_MS);

  return {
    startOfYesterday,
    startOfToday,
    startOfTomorrow,
    startOfWeek,
    startOfMonth,
    startOfYear,
  };
}

module.exports = {
  IST_OFFSET_MS,
  getIstDateRanges,
};
