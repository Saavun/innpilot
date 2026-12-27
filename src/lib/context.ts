// Who is acting, what they may do, and a transaction scoped to their organization.
import type { Db, Tx } from './db';

export class AppError extends Error {}

export interface Actor {
  userId: string;
  userName: string;
  organizationId: string;
  propertyId: string;
  role: string;
}

/** Runs `fn` as the restricted database role, inside the actor's organization, after a permission check. */
export function asActor<T>(db: Db, actor: Actor, permission: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query('SET LOCAL ROLE innpilot_app');
    await tx.query(`SELECT set_config('app.organization_id', $1, true), set_config('app.user_id', $2, true)`, [actor.organizationId, actor.userId]);
    const allowed = await tx.query(`SELECT 1 FROM role_permissions WHERE role_key = $1 AND permission_key = $2`, [actor.role, permission]);
    if (!allowed.length) throw new AppError('Your role does not allow this.');
    return fn(tx);
  });
}
