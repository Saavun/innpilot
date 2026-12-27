import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';
import type { Db } from '../../lib/db';
import { AppError, type Actor } from '../../lib/context';
import { businessDate } from '../../lib/dates';

const SESSION_HOURS = 12;
const MAX_FAILURES = 5;
const tokenHash = (token: string) => createHash('sha256').update(token).digest();

const registration = z.object({
  fullName: z.string().trim().min(1, 'Enter your name'),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
  hotelName: z.string().trim().min(1, 'Enter the hotel name'),
  timeZone: z.enum(['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu']),
});

/** Creates an organization, its first property and the owner account together. */
export async function register(db: Db, input: unknown) {
  const data = registration.parse(input);
  const passwordHash = await hash(data.password);
  return db.transaction(async (tx) => {
    const taken = await tx.query(`SELECT 1 FROM users WHERE lower(email) = $1`, [data.email]);
    if (taken.length) throw new AppError('An account with that email already exists.');
    const organizationId = randomUUID();
    const userId = randomUUID();
    const propertyId = randomUUID();
    await tx.query(`INSERT INTO organizations (id, name) VALUES ($1, $2)`, [organizationId, data.hotelName]);
    await tx.query(`INSERT INTO users (id, email, full_name, password_hash) VALUES ($1, $2, $3, $4)`, [userId, data.email, data.fullName, passwordHash]);
    await tx.query(`INSERT INTO properties (id, organization_id, name, time_zone, current_business_date) VALUES ($1, $2, $3, $4, $5)`,
      [propertyId, organizationId, data.hotelName, data.timeZone, businessDate(data.timeZone)]);
    await tx.query(`INSERT INTO memberships (organization_id, user_id, role_key) VALUES ($1, $2, 'org_owner')`, [organizationId, userId]);
    return { userId, organizationId, propertyId };
  });
}

export async function createSession(db: Db, userId: string): Promise<{ token: string; expires: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3_600_000);
  await db.query(`INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, [userId, tokenHash(token), expires.toISOString()]);
  return { token, expires };
}

export async function login(db: Db, email: string, password: string) {
  const wrong = new AppError('Email or password is incorrect, or the account is locked for 15 minutes.');
  const [user] = await db.query(
    `SELECT id, password_hash, coalesce(locked_until > now(), false) AS locked FROM users WHERE lower(email) = $1 AND disabled_at IS NULL`,
    [email.trim().toLowerCase()]);
  if (!user || user.locked) throw wrong;
  if (!(await verify(user.password_hash, password))) {
    await db.query(
      `UPDATE users SET failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0 ELSE failed_login_count + 1 END,
         locked_until = CASE WHEN failed_login_count + 1 >= $2 THEN now() + interval '15 minutes' ELSE locked_until END
       WHERE id = $1`, [user.id, MAX_FAILURES]);
    throw wrong;
  }
  await db.query(`UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1`, [user.id]);
  return createSession(db, user.id);
}

export async function actorForToken(db: Db, token: string): Promise<Actor | null> {
  const [row] = await db.query(
    `SELECT u.id AS "userId", u.full_name AS "userName", m.organization_id AS "organizationId",
            coalesce(m.property_id, p.id) AS "propertyId", m.role_key AS role
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id AND u.disabled_at IS NULL
       JOIN memberships m ON m.user_id = u.id AND m.revoked_at IS NULL
       JOIN properties p ON p.organization_id = m.organization_id AND (m.property_id IS NULL OR p.id = m.property_id)
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
      ORDER BY p.created_at LIMIT 1`, [tokenHash(token)]);
  return (row as Actor) ?? null;
}

export const revokeSession = (db: Db, token: string) =>
  db.query(`UPDATE user_sessions SET revoked_at = now() WHERE token_hash = $1`, [tokenHash(token)]);
