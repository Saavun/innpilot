import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Db, Tx } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';
import { addDays, isDate, nightsBetween } from '../../lib/dates';

export interface Availability {
  id: string; code: string; name: string; max_occupancy: number; rate_cents: number; free: number;
}

function checkStay(arrival: string, departure: string) {
  if (!isDate(arrival) || !isDate(departure)) throw new AppError('Enter valid dates.');
  const nights = nightsBetween(arrival, departure);
  if (nights < 1) throw new AppError('Departure must be after arrival.');
  if (nights > 60) throw new AppError('Stays are limited to 60 nights.');
  return nights;
}

// A room type is only as free as its fullest night.
const AVAILABILITY_SQL = `
  SELECT t.id, t.code, t.name, t.max_occupancy, t.base_rate_cents::int AS rate_cents,
         greatest(min(coalesce(i.total + i.overbook_limit - i.sold - i.blocked,
           (SELECT count(*) FROM rooms r WHERE r.room_type_id = t.id AND r.archived_at IS NULL))), 0)::int AS free
    FROM room_types t
    CROSS JOIN generate_series($2::date, $3::date - 1, interval '1 day') night
    LEFT JOIN room_type_inventory i ON i.room_type_id = t.id AND i.stay_date = night::date
   WHERE t.property_id = $1 AND t.archived_at IS NULL
   GROUP BY t.id ORDER BY t.base_rate_cents, t.code`;

const availability = (tx: Tx, actor: Actor, arrival: string, departure: string) =>
  tx.query<Availability & Record<string, any>>(AVAILABILITY_SQL, [actor.propertyId, arrival, departure]);

export function searchAvailability(db: Db, actor: Actor, arrival: string, departure: string) {
  checkStay(arrival, departure);
  return asActor(db, actor, 'reservations.read', (tx) => availability(tx, actor, arrival, departure));
}

const booking = z.object({
  roomTypeId: z.string().uuid('Choose a room type'),
  arrival: z.string(),
  departure: z.string(),
  adults: z.coerce.number().int().min(1).max(12),
  firstName: z.string().trim().min(1, 'Enter a first name').max(80),
  lastName: z.string().trim().min(1, 'Enter a last name').max(80),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email')]).default(''),
  phone: z.string().trim().max(30).default(''),
  requests: z.string().trim().max(1000).default(''),
});

/** Creates the guest (or reuses one with the same email and name), the stay and its nightly prices. */
export async function createReservation(db: Db, actor: Actor, input: unknown) {
  const data = booking.parse(input);
  const nights = checkStay(data.arrival, data.departure);
  try {
    return await asActor(db, actor, 'reservations.write', async (tx) => {
      const type = (await availability(tx, actor, data.arrival, data.departure)).find((t) => t.id === data.roomTypeId);
      if (!type || type.free < 1) throw new AppError('That room type is sold out for these dates.');
      if (data.adults > type.max_occupancy) throw new AppError(`${type.name} sleeps up to ${type.max_occupancy}.`);

      const org = actor.organizationId, property = actor.propertyId;
      let [guest] = data.email
        ? await tx.query<{ id: string }>(
            `SELECT id FROM guests WHERE lower(email) = $1 AND lower(first_name) = lower($2) AND lower(last_name) = lower($3) AND merged_into_id IS NULL LIMIT 1`,
            [data.email, data.firstName, data.lastName])
        : [];
      guest ??= (await tx.query<{ id: string }>(
        `INSERT INTO guests (organization_id, first_name, last_name, email, phone) VALUES ($1,$2,$3,nullif($4,''),nullif($5,'')) RETURNING id`,
        [org, data.firstName, data.lastName, data.email, data.phone]))[0];

      // Give the stay a physical room when one is free for every night; otherwise leave it unassigned.
      const [room] = await tx.query<{ id: string }>(
        `SELECT r.id FROM rooms r WHERE r.room_type_id = $1 AND r.archived_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM reservation_rooms s WHERE s.room_id = r.id AND holds_inventory(s.status)
                             AND daterange(s.arrival, s.departure) && daterange($2::date, $3::date))
            AND NOT EXISTS (SELECT 1 FROM availability_blocks b WHERE b.room_id = r.id AND b.released_at IS NULL
                             AND daterange(b.starts_on, b.ends_on) && daterange($2::date, $3::date))
          ORDER BY r.number LIMIT 1`, [type.id, data.arrival, data.departure]);

      const confirmation = `IP-${randomBytes(4).toString('hex').toUpperCase()}`;
      const [reservation] = await tx.query<{ id: string }>(
        `INSERT INTO reservations (organization_id, property_id, confirmation_number, primary_guest_id, special_requests, created_by)
         VALUES ($1,$2,$3,$4,nullif($5,''),$6) RETURNING id`, [org, property, confirmation, guest.id, data.requests, actor.userId]);
      const [stay] = await tx.query<{ id: string }>(
        `INSERT INTO reservation_rooms (organization_id, property_id, reservation_id, room_type_id, room_id, arrival, departure, adults)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [org, property, reservation.id, type.id, room?.id ?? null, data.arrival, data.departure, data.adults]);
      for (let n = 0; n < nights; n++) {
        await tx.query(`INSERT INTO reservation_nights (organization_id, property_id, reservation_room_id, stay_date, rate_cents) VALUES ($1,$2,$3,$4,$5)`,
          [org, property, stay.id, addDays(data.arrival, n), type.rate_cents]);
      }
      await tx.query(`INSERT INTO audit_logs (organization_id, property_id, user_id, action, entity_type, entity_id) VALUES ($1,$2,$3,'reservation.create','reservation',$4)`,
        [org, property, actor.userId, reservation.id]);
      return { id: reservation.id, confirmation };
    });
  } catch (error) {
    // Another booking took the last room between the check and the insert.
    if (/no_oversell|room_not_double_booked/.test((error as Error).message)) throw new AppError('That room was just booked. Search again.');
    throw error;
  }
}

export function cancelReservation(db: Db, actor: Actor, id: string) {
  return asActor(db, actor, 'reservations.write', async (tx) => {
    const rows = await tx.query(`UPDATE reservations SET status = 'cancelled', version = version + 1
      WHERE id = $1 AND property_id = $2 AND status IN ('confirmed','tentative') RETURNING id`, [id, actor.propertyId]);
    if (!rows.length) throw new AppError('Only upcoming reservations can be cancelled.');
    await tx.query(`INSERT INTO audit_logs (organization_id, property_id, user_id, action, entity_type, entity_id) VALUES ($1,$2,$3,'reservation.cancel','reservation',$4)`,
      [actor.organizationId, actor.propertyId, actor.userId, id]);
  });
}

export interface Stay {
  id: string; confirmation: string; status: string; guest: string; arrival: string; departure: string;
  room: string | null; type_code: string; total_cents: number;
}

/** Reservations overlapping [from, to), or matching a search by guest, phone, email or confirmation number. */
export function listStays(db: Db, actor: Actor, filter: { from?: string; to?: string; search?: string } = {}) {
  return asActor(db, actor, 'reservations.read', (tx) => tx.query<Stay & Record<string, any>>(
    `SELECT r.id, r.confirmation_number AS confirmation, r.status, g.first_name || ' ' || g.last_name AS guest,
            s.arrival::text AS arrival, s.departure::text AS departure, rm.number AS room, t.code AS type_code,
            (SELECT coalesce(sum(n.rate_cents), 0) FROM reservation_nights n WHERE n.reservation_room_id = s.id)::int AS total_cents
       FROM reservations r
       JOIN reservation_rooms s ON s.reservation_id = r.id
       JOIN guests g ON g.id = r.primary_guest_id
       JOIN room_types t ON t.id = s.room_type_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
      WHERE r.property_id = $1
        AND ($2::date IS NULL OR s.departure > $2::date) AND ($3::date IS NULL OR s.arrival < $3::date)
        AND ($4 = '' OR concat_ws(' ', g.first_name, g.last_name, g.email, g.phone, r.confirmation_number, rm.number) ILIKE '%' || $4 || '%')
      ORDER BY s.arrival, g.last_name LIMIT 500`,
    [actor.propertyId, filter.from ?? null, filter.to ?? null, filter.search?.trim() ?? '']));
}
