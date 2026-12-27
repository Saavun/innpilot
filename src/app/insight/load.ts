import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireActor } from '../../lib/web';
import { asActor, AppError } from '../../lib/context';
import { readConfig } from '../../modules/insight/config';
import { samplePeriods } from '../../modules/insight/sample';

export const CONFIG_COOKIE = 'innsight_config';

/** Every InnSight page needs a signed-in user with financial report access. */
export async function loadInsight() {
  const { db, actor } = await requireActor();
  try {
    await asActor(db, actor, 'reports.financial', async () => {});
  } catch (error) {
    if (error instanceof AppError) redirect('/');
    throw error;
  }
  const config = readConfig((await cookies()).get(CONFIG_COOKIE)?.value);
  const periods = samplePeriods(config);
  return { config, periods, current: periods.at(-1)!, previous: periods.at(-2)! };
}
