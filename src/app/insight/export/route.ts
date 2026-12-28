import { loadInsight } from '../load';
import { periodKpis, totalExpenses } from '../../../modules/insight/metrics';

const dollars = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));

/** Monthly figures as CSV. Only numbers and months, so no spreadsheet formulas can ride along. */
export async function GET() {
  const { periods, source } = await loadInsight();
  const lines = ['month,days_with_room_data,available_room_nights,occupied_room_nights,room_revenue,occupancy_pct,adr,revpar,selected_expenses'];
  for (const p of periods) {
    const k = periodKpis(p);
    lines.push([p.month, p.days, p.availableRoomNights, p.occupiedRoomNights, dollars(p.roomRevenueCents), k.occupancy?.toFixed(1) ?? '', dollars(k.adrCents), dollars(k.revparCents),
      Object.keys(p.expensesCents).length ? dollars(totalExpenses(p)) : ''].join(','));
  }
  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="innsight-monthly-${source}.csv"` },
  });
}
