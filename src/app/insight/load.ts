import { redirect } from 'next/navigation';
import { requireActor } from '../../lib/web';
import { AppError } from '../../lib/context';
import { loadDashboard } from '../../modules/insight/store';
import { complete, monthBefore } from '../../modules/insight/metrics';

/** Every InnSight page needs a signed-in user with financial report access. */
export async function loadInsight() {
  const { db, actor } = await requireActor();
  let dashboard;
  try {
    dashboard = await loadDashboard(db, actor);
  } catch (error) {
    if (error instanceof AppError) redirect('/');
    throw error;
  }
  const { periods } = dashboard;
  const roomPeriods = periods.filter((p) => p.days > 0);
  const costPeriods = periods.filter((p) => Object.keys(p.expensesCents).length > 0);
  // The headline month is the latest with room figures; compare only with the month directly before it.
  const current = roomPeriods.at(-1) ?? periods.at(-1)!;
  const find = (month: string) => periods.find((p) => p.month === month && p.days > 0);
  return {
    db, actor, ...dashboard, roomPeriods, costPeriods, current,
    previous: find(monthBefore(current.month)),
    lastYear: find(monthBefore(current.month, 12)),
    partial: current.days > 0 && !complete(current),
  };
}
