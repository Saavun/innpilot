// Pure calculations. Money is in integer cents.
export interface Period {
  month: string;                 // YYYY-MM
  days: number;
  occupiedRoomNights: number;
  roomRevenueCents: number;
  expensesCents: Record<string, number>;
}
export interface HotelConfig { name: string; rooms: number; unavailable: number }

export const availableRoomNights = (config: HotelConfig, days: number) => (config.rooms - config.unavailable) * days;

/** Returns null instead of dividing by zero. */
export function kpis(occupied: number, revenueCents: number, available: number) {
  return {
    occupancy: available > 0 ? (occupied / available) * 100 : null,
    adrCents: occupied > 0 ? Math.round(revenueCents / occupied) : null,
    revparCents: available > 0 ? Math.round(revenueCents / available) : null,
  };
}

export const totalExpenses = (p: Period) => Object.values(p.expensesCents).reduce((a, b) => a + b, 0);
export const change = (now: number, before: number) => (before ? ((now - before) / before) * 100 : null);

export interface Alert { title: string; detail: string }

/** Transparent rules that compare two periods. No model, no benchmarks. */
export function alerts(config: HotelConfig, previous: Period, current: Period): Alert[] {
  const found: Alert[] = [];
  const occ = (p: Period) => kpis(p.occupiedRoomNights, p.roomRevenueCents, availableRoomNights(config, p.days)).occupancy ?? 0;
  const drop = occ(previous) - occ(current);
  if (drop >= 3) {
    found.push({ title: 'Occupancy fell', detail: `${occ(previous).toFixed(1)}% to ${occ(current).toFixed(1)}%. Rule: a fall of 3 points or more.` });
  }
  const revenueChange = change(current.roomRevenueCents, previous.roomRevenueCents) ?? 0;
  for (const [category, cents] of Object.entries(current.expensesCents)) {
    const costChange = change(cents, previous.expensesCents[category] ?? 0);
    if (costChange !== null && costChange > 0.5 && costChange - revenueChange >= 8) {
      found.push({ title: `${category} rose faster than room revenue`, detail: `${category} ${signed(costChange)}, room revenue ${signed(revenueChange)}. Rule: a gap of 8 points or more.` });
    }
  }
  return found;
}

export const signed = (percent: number) => `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;

/** Reads the proposed import template: business_date,rooms_sold,room_revenue */
export function parseDailyCsv(text: string) {
  const [header, ...lines] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (header?.trim().toLowerCase() !== 'business_date,rooms_sold,room_revenue') {
    return { rows: [], errors: ['The first line must be: business_date,rooms_sold,room_revenue'] };
  }
  const rows: { date: string; sold: number; revenueCents: number }[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  lines.forEach((line, i) => {
    const [date = '', sold = '', revenue = '', ...extra] = line.split(',').map((v) => v.trim());
    const realDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (extra.length || !realDate || !/^\d{1,4}$/.test(sold) || !/^\d{1,7}(\.\d{1,2})?$/.test(revenue)) errors.push(`Line ${i + 2} is not valid.`);
    else if (seen.has(date)) errors.push(`Line ${i + 2} repeats ${date}.`);
    else { seen.add(date); rows.push({ date, sold: Number(sold), revenueCents: Math.round(Number(revenue) * 100) }); }
  });
  return { rows, errors };
}
