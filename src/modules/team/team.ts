// Staff: invite by link, join, and remove access. InnPilot sends no email; the owner shares the link.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';
import type { Db, Tx } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';

// Housekeeping and maintenance roles are left out until they have screens of their own.
export const ROLES = {
  property_owner: 'Property owner', general_manager: 'General manager', assistant_manager: 'Assistant manager',
  front_desk_manager: 'Front desk manager', front_desk: 'Front desk', finance: 'Accountant', auditor: 'Read-only auditor',
} as const;
export type Role = keyof typeof ROLES;
const OWNERS = ['org_owner', 'property_owner'];
const INVITE_DAYS = 7;
const tokenHash = (token: string) => createHash('sha256').update(token).digest();

/** Only an owner may hand out, or take away, owner and general manager access. */
export const canManage = (actorRole: string, role: string) =>
  role !== 'org_owner' && (OWNERS.includes(actorRole) || !['property_owner', 'general_manager'].includes(role));

const log = (tx: Tx, a: Actor, action: string, id: string, after?: unknown) => tx.query(
  `INSERT INTO audit_logs (organization_id, property_id, user_id, action, entity_type, entity_id, after) VALUES ($1,$2,$3,$4,'staff',$5,$6)`,
  [a.organizationId, a.propertyId, a.userId, action, id, after ? JSON.stringify(after) : null]);

export function listTeam(db: Db, actor: Actor) {
  return asActor(db, actor, 'users.manage', async (tx) => ({
    members: await tx.query<{ id: string; userId: string; name: string; email: string; role: string }>(
      `SELECT m.id, u.id AS "userId", u.full_name AS name, u.email, m.role_key AS role
         FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1 AND m.revoked_at IS NULL ORDER BY m.created_at`, [actor.organizationId]),
    invites: await tx.query<{ id: string; email: string; role: string; expires: string }>(
      `SELECT id, email, role_key AS role, to_char(expires_at, 'YYYY-MM-DD') AS expires FROM staff_invites
        WHERE property_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at`, [actor.propertyId]),
  }));
}

/** Returns the one-time token. It is shown once and cannot be read back. */
export async function createInvite(db: Db, actor: Actor, email: string, role: string) {
  const parsed = z.string().trim().toLowerCase().email().safeParse(email);
  if (!parsed.success) throw new AppError('Enter a valid email.');
  if (!(role in ROLES)) throw new AppError('Choose a role.');
  const token = randomBytes(32).toString('base64url');
  await asActor(db, actor, 'users.manage', async (tx) => {
    if (!canManage(actor.role, role)) throw new AppError('Only an owner can give that role.');
    const member = await tx.query(
      `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.organization_id = $1 AND m.revoked_at IS NULL AND lower(u.email) = $2`,
      [actor.organizationId, parsed.data]);
    if (member.length) throw new AppError('That person is already on the team.');
    // A new link replaces any earlier one for the same address.
    await tx.query(`UPDATE staff_invites SET revoked_at = now() WHERE lower(email) = $1 AND accepted_at IS NULL AND revoked_at IS NULL`, [parsed.data]);
    const [invite] = await tx.query<{ id: string }>(
      `INSERT INTO staff_invites (organization_id, property_id, email, role_key, token_hash, invited_by, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(days => $7)) RETURNING id`,
      [actor.organizationId, actor.propertyId, parsed.data, role, tokenHash(token), actor.userId, INVITE_DAYS]);
    await log(tx, actor, 'staff.invite', invite.id, { role });
  });
  return token;
}

export function cancelInvite(db: Db, actor: Actor, id: string) {
  return asActor(db, actor, 'users.manage', async (tx) => {
    const [invite] = await tx.query<{ role: string }>(`SELECT role_key AS role FROM staff_invites WHERE id = $1 AND property_id = $2 AND accepted_at IS NULL`, [id, actor.propertyId]);
    if (!invite || !canManage(actor.role, invite.role)) throw new AppError('You cannot cancel that invite.');
    await tx.query(`UPDATE staff_invites SET revoked_at = now() WHERE id = $1`, [id]);
    await log(tx, actor, 'staff.invite_cancel', id);
  });
}

/** Access stops at once: every request checks for a live membership. */
export function removeMember(db: Db, actor: Actor, membershipId: string) {
  return asActor(db, actor, 'users.manage', async (tx) => {
    const [m] = await tx.query<{ userId: string; role: string }>(
      `SELECT user_id AS "userId", role_key AS role FROM memberships WHERE id = $1 AND organization_id = $2 AND revoked_at IS NULL`,
      [membershipId, actor.organizationId]);
    if (!m || m.userId === actor.userId || !canManage(actor.role, m.role)) throw new AppError('You cannot remove that person.');
    await tx.query(`UPDATE memberships SET revoked_at = now() WHERE id = $1`, [membershipId]);
    await log(tx, actor, 'staff.remove', membershipId, { role: m.role });
  });
}

// Joining happens before sign-in, so like registration it runs outside an organization scope.
const openInvite = (tx: Tx, token: string, lock = '') => tx.query<{ id: string; organizationId: string; propertyId: string; email: string; role: Role; hotel: string }>(
  `SELECT i.id, i.organization_id AS "organizationId", i.property_id AS "propertyId", i.email, i.role_key AS role, p.name AS hotel
     FROM staff_invites i JOIN properties p ON p.id = i.property_id
    WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now() ${lock}`, [tokenHash(token)]);

export const findInvite = async (db: Db, token: string) => (await openInvite(db, token))[0] ?? null;

const joiner = z.object({
  fullName: z.string().trim().min(1, 'Enter your name'),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});

export async function acceptInvite(db: Db, token: string, input: unknown) {
  const data = joiner.parse(input);
  const passwordHash = await hash(data.password);
  return db.transaction(async (tx) => {
    const [invite] = await openInvite(tx, token, 'FOR UPDATE OF i');
    if (!invite) throw new AppError('This invite link is no longer valid. Ask for a new one.');
    const [user] = await tx.query<{ id: string; password_hash: string; busy: boolean }>(
      `SELECT u.id, u.password_hash, EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.revoked_at IS NULL) AS busy
         FROM users u WHERE lower(u.email) = $1 AND u.disabled_at IS NULL`, [invite.email]);
    let userId = user?.id;
    if (user) {
      // A returning staff member proves it is them with the password they already have.
      if (user.busy || !(await verify(user.password_hash, data.password))) throw new AppError('That email already has an account. Use its password, or ask to be invited with another email.');
    } else {
      userId = randomUUID();
      await tx.query(`INSERT INTO users (id, email, full_name, password_hash) VALUES ($1,$2,$3,$4)`, [userId, invite.email, data.fullName, passwordHash]);
    }
    await tx.query(`INSERT INTO memberships (organization_id, property_id, user_id, role_key) VALUES ($1,$2,$3,$4)`,
      [invite.organizationId, invite.propertyId, userId, invite.role]);
    await tx.query(`UPDATE staff_invites SET accepted_at = now() WHERE id = $1`, [invite.id]);
    return userId!;
  });
}
