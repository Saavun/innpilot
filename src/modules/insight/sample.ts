// SAMPLE DATA. Invented to show how the screens work. It is not any hotel's performance.
import type { HotelConfig, Period } from './metrics';

export const DEFAULT_CONFIG: HotelConfig = { name: 'Sample Hotel', rooms: 110, unavailable: 2 };

// month, days, occupancy %, average rate in dollars, then expenses in thousands of dollars
const MONTHS: [string, number, number, number, number[]][] = [
  ['2025-12', 31, 55, 92, [52, 17, 21, 8, 9]], ['2026-01', 31, 52, 89, [50, 19, 19, 7, 8]], ['2026-02', 28, 58, 91, [49, 17, 20, 8, 8]],
  ['2026-03', 31, 67, 97, [58, 16, 28, 9, 11]], ['2026-04', 30, 66, 99, [57, 15, 27, 10, 11]], ['2026-05', 31, 70, 102, [62, 16, 30, 9, 12]],
  ['2026-06', 30, 74, 108, [64, 19, 32, 10, 12]], ['2026-07', 31, 76, 111, [68, 23, 36, 11, 13]], ['2026-08', 31, 68, 103, [62, 23, 29, 12, 12]],
  ['2026-09', 30, 63, 100, [56, 20, 25, 9, 10]], ['2026-10', 31, 71, 106, [61, 17, 31, 9, 11]], ['2026-11', 30, 64, 101, [62, 17, 27, 13, 10]],
];
export const CATEGORIES = ['Payroll', 'Utilities', 'OTA commissions', 'Maintenance', 'Supplies'];

export function samplePeriods(config: HotelConfig): Period[] {
  const sellable = config.rooms - config.unavailable;
  const scale = sellable / (DEFAULT_CONFIG.rooms - DEFAULT_CONFIG.unavailable);
  return MONTHS.map(([month, days, occupancy, rate, expenses]) => {
    const occupied = Math.round(sellable * days * occupancy / 100);
    return {
      month, days, daysInMonth: days, availableRoomNights: sellable * days,
      occupiedRoomNights: occupied, roomRevenueCents: occupied * rate * 100,
      expensesCents: Object.fromEntries(CATEGORIES.map((c, i) => [c, Math.round(expenses[i] * scale) * 100_000])),
    };
  });
}
