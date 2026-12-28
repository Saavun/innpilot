// Pure calculations. Money is in integer cents.
export interface Period {
  month: string;                 // YYYY-MM
  days: number;                  // days that have room figures
  daysInMonth: number;
  availableRoomNights: number;
  occupiedRoomNights: number;
  roomRevenueCents: number;
  expensesCents: Record<string, number>;
}
export interface HotelConfig { name: string; rooms: number; unavailable: number }

export const daysInMonth = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
export const complete = (p: Period) => p.days === p.daysInMonth;

/** Returns null instead of dividing by zero. */
export function kpis(occupied: number, revenueCents: number, available: number) {
  return {
    occupancy: available > 0 ? (occupied / available) * 100 : null,
    adrCents: occupied > 0 ? Math.round(revenueCents / occupied) : null,
    revparCents: available > 0 ? Math.round(revenueCents / available) : null,
  };
}
export const periodKpis = (p: Period) => kpis(p.occupiedRoomNights, p.roomRevenueCents, p.availableRoomNights);

export const totalExpenses = (p: Period) => Object.values(p.expensesCents).reduce((a, b) => a + b, 0);
export const change = (now: number, before: number) => (before ? ((now - before) / Math.abs(before)) * 100 : null);
export const signed = (percent: number) => `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;

/** The month before `month`, or the same month a year earlier with `back = 12`. */
export function monthBefore(month: string, back = 1) {
  return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 - back, 1)).toISOString().slice(0, 7);
}

export interface Alert { title: string; detail: string }

/** Transparent rules that compare two periods. No model, no benchmarks. */
export function alerts(previous: Period | undefined, current: Period): Alert[] {
  const found: Alert[] = [];
  if (!previous) return found;
  const now = periodKpis(current).occupancy, before = periodKpis(previous).occupancy;
  if (now !== null && before !== null && before - now >= 3) {
    found.push({ title: 'Occupancy fell', detail: `${before.toFixed(1)}% to ${now.toFixed(1)}%. Rule: a fall of 3 points or more.` });
  }
  // Totals are only comparable between whole months.
  if (!complete(previous) || !complete(current)) return found;
  const revenueChange = change(current.roomRevenueCents, previous.roomRevenueCents) ?? 0;
  for (const [category, cents] of Object.entries(current.expensesCents)) {
    const costChange = change(cents, previous.expensesCents[category] ?? 0);
    if (costChange !== null && costChange > 0.5 && costChange - revenueChange >= 8) {
      found.push({ title: `${category} rose faster than room revenue`, detail: `${category} ${signed(costChange)}, room revenue ${signed(revenueChange)}. Rule: a gap of 8 points or more.` });
    }
  }
  return found;
}
