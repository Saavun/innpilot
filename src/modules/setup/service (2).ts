import { z } from 'zod';
import type { Db } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';
import { parseDollars } from '../../lib/money';
import { businessDate } from '../../lib/dates';

const roomType = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,6}$/, 'Code is 1 to 6 letters or numbers'),
  name: z.string().trim().min(1, 'Enter a name'),
  maxOccupancy: z.coerce.number().int().min(1).max(12),
  rate: z.string(),
});

export function addRoomType(db: Db, actor: Actor, input: unknown) {
  const data = roomType.parse(input);
  let cents: number;
  try { cents = parseDollars(data.rate); } catch (e) { throw new AppError((e as Error).message); }
  return asActor(db, actor, 'property.configure', async (tx) => {
    const dup = await tx.query(`SELECT 1 FROM room_types WHERE property_id = $1 AND code = $2`, [actor.propertyId, data.code]);
    if (dup.length) throw new AppError(`Room type ${data.code} already exists.`);
    const [row] = await tx.query<{ id: string }>(
      `INSERT INTO room_types (organization_id, property_id, code, name, max_occupancy, base_rate_cents) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [actor.organizationId, actor.propertyId, data.code, data.name, data.maxOccupancy, cents]);
    return row.id;
  });
}

/** Accepts "101", "101-110" or "101, 102, 201". */
export function parseRoomNumbers(input: string): string[] {
  const numbers = input.split(',').flatMap((part) => {
    const range = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(part);
    if (!range) return part.trim() ? [part.trim()] : [];
    const [from, to] = [Number(range[1]), Number(range[2])];
    if (to < from || to - from >= 200) throw new AppError('Room range must go upward and cover at most 200 rooms.');
    return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  });
  if (!numbers.length || numbers.some((n) => n.length > 10)) throw new AppError('Enter room numbers like 101-110 or 201, 202.');
  return [...new Set(numbers)];
}

export function addRooms(db: Db, actor: Actor, roomTypeId: string, input: string) {
  const numbers = parseRoomNumbers(input);
  return asActor(db, actor, 'property.configure', async (tx) => {
    const existing = await tx.query(`SELECT number FROM rooms WHERE property_id = $1 AND number = ANY($2)`, [actor.propertyId, numbers]);
    if (existing.length) throw new AppError(`Already added: ${existing.map((r) => r.number).join(', ')}`);
    for (const number of numbers) {
      await tx.query(`INSERT INTO rooms (organization_id, property_id, room_type_id, number) VALUES ($1,$2,$3,$4)`,
        [actor.organizationId, actor.propertyId, roomTypeId, number]);
    }
    return numbers.length;
  });
}

export function getProperty(db: Db, actor: Actor) {
  return asActor(db, actor, 'reservations.read', async (tx) => {
    const [p] = await tx.query<{ name: string; time_zone: string; cutoff: string; currency: string }>(
      `SELECT name, time_zone, business_day_cutoff::text AS cutoff, currency FROM properties WHERE id = $1`, [actor.propertyId]);
    return { ...p, today: businessDate(p.time_zone, p.cutoff) };
  });
}

export function listRoomTypes(db: Db, actor: Actor) {
  return asActor(db, actor, 'reservations.read', (tx) =>
    tx.query<{ id: string; code: string; name: string; max_occupancy: number; rate_cents: number; rooms: string[] }>(
      `SELECT t.id, t.code, t.name, t.max_occupancy, t.base_rate_cents::int AS rate_cents,
              coalesce(array_agg(r.number ORDER BY r.number) FILTER (WHERE r.id IS NOT NULL), '{}') AS rooms
         FROM room_types t LEFT JOIN rooms r ON r.room_type_id = t.id AND r.archived_at IS NULL
        WHERE t.property_id = $1 AND t.archived_at IS NULL GROUP BY t.id ORDER BY t.base_rate_cents, t.code`, [actor.propertyId]));
}
