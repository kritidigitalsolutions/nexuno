// Calendar periods use UTC date-only values, matching the rest of the admin UI.
export function subscriptionDates(cycle, today = new Date()) {
  if (!['Monthly', 'Yearly'].includes(cycle)) throw new Error('This plan has an unsupported billing interval.');
  const months = cycle === 'Yearly' ? 12 : 1;
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + months;
  const maxDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const expiry = new Date(Date.UTC(year, month, Math.min(today.getUTCDate(), maxDay)));
  return { subscribedAt: today.toISOString().slice(0, 10), expiresAt: expiry.toISOString().slice(0, 10) };
}
