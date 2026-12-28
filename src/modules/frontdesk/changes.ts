// Changing a booking or a stay: new dates, a different room, bringing back a no-show.
import type { Db } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';
import { addDays, isDate, nightsBetween } from '../../lib/dates';
import { audit, findStay, property } from './service';

const uuid = (value: string) => (/^[0-9a-f-]{36}$/i.test(value) ? value : null);

function conflict(error: unknown): never {
  const message = (error as Error).message;
  if (/no_oversell/.test(message)) throw new AppError('That room type is sold out on one of those nights.');
  if (/room_not_double_booked|room is blocked/.test(message)) throw new AppError('That room is taken on one of those nights. Move the guest to a free room first.');
  throw error;
}

/** Nights already booked keep their agreed price. Added nights use the room type's current rate. */
export async function changeDates(db: Db, actor: Actor, reservationId: string, arrival: string, departure: string) {
  if (!isDate(arrival) || !isDate(departure)) throw new AppError('Enter valid dates.');
  const nights = nightsBetween(arrival, departure);
  if (nights < 1) throw new AppError('Departure must be after arrival.');
  if (nights > 60) throw new AppError('Stays are limited to 60 nights.');
  try {
    await asActor(db, actor, 'reservations.write', async (tx) => {
      const stay = await findStay(tx, actor, reservationId, true);
      const { today } = await property(tx, actor);
      if (!['confirmed', 'checked_in'].includes(stay.status)) throw new AppError('Only an upcoming or in-house stay can be changed.');
      if (stay.status === 'confirmed' && arrival !== stay.arrival && arrival < today) throw new AppError('Arrival cannot be moved into the past.');
      if (stay.status === 'checked_in') {
        if (arrival !== stay.arrival) throw new AppError('The guest has arrived, so only the departure date can change.');
        if (departure < today) throw new AppError('Departure cannot be before today.');
        const [{ posted }] = await tx.query<{ posted: string | null }>(
          `SELECT max(e.business_date)::text AS posted FROM folio_entries e JOIN folios f ON f.id = e.folio_id
            WHERE f.reservation_id = $1 AND e.code = 'room' AND e.entry_type = 'charge'`, [reservationId]);
        if (posted && departure <= posted) throw new AppError(`The night of ${posted} is already on the bill. Departure must be later than that.`);
      }

      // An upcoming booking can quietly get another room of the same type; a guest in house cannot.
      let roomId = stay.room_id;
      if (stay.status === 'confirmed') {
        const [room] = await tx.query<{ id: string }>(
          `SELECT r.id FROM rooms r WHERE r.room_type_id = $1 AND r.archived_at IS NULL AND r.service_state = 'in_service'
              AND NOT EXISTS (SELECT 1 FROM reservation_rooms s WHERE s.room_id = r.id AND s.id <> $2 AND holds_inventory(s.status)
                               AND daterange(s.arrival, s.departure) && daterange($3::date, $4::date))
              AND NOT EXISTS (SELECT 1 FROM availability_blocks b WHERE b.room_id = r.id AND b.released_at IS NULL
                               AND daterange(b.starts_on, b.ends_on) && daterange($3::date, $4::date))
            ORDER BY (r.id = $5::uuid) DESC NULLS LAST, r.number LIMIT 1`,
          [stay.room_type_id, stay.stay_id, arrival, departure, stay.room_id]);
        roomId = room?.id ?? null;
      }

      await tx.query(`DELETE FROM reservation_nights WHERE reservation_room_id = $1 AND (stay_date < $2 OR stay_date >= $3)`, [stay.stay_id, arrival, departure]);
      const [type] = await tx.query<{ rate: number }>(`SELECT base_rate_cents::int AS rate FROM room_types WHERE id = $1`, [stay.room_type_id]);
      for (let n = 0; n < nights; n++) {
        await tx.query(
          `INSERT INTO reservation_nights (organization_id, property_id, reservation_room_id, stay_date, rate_cents) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (reservation_room_id, stay_date) DO NOTHING`,
          [actor.organizationId, actor.propertyId, stay.stay_id, addDays(arrival, n), type.rate]);
      }
      await tx.query(`UPDATE reservation_rooms SET arrival = $2, departure = $3, room_id = $4 WHERE id = $1`, [stay.stay_id, arrival, departure, roomId]);
      await tx.query(`UPDATE reservations SET version = version + 1 WHERE id = $1`, [reservationId]);
      await audit(tx, actor, 'reservation.change_dates', reservationId, { from: [stay.arrival, stay.departure], to: [arrival, departure] });
    });
  } catch (error) { conflict(error); }
}

/** Moves a booking to another room, of any type. The agreed nightly price does not change. */
export async function moveRoom(db: Db, actor: Actor, reservationId: string, roomId: string, reason: string, override = false) {
  try {
    await asActor(db, actor, 'frontdesk.operate', async (tx) => {
      const stay = await findStay(tx, actor, reservationId, true);
      const { today } = await property(tx, actor);
      if (!['confirmed', 'checked_in'].includes(stay.status)) throw new AppError('Only an upcoming or in-house stay can be moved.');
      const inHouse = stay.status === 'checked_in';
      if (inHouse && !reason.trim()) throw new AppError('Say why the guest is moving.');
      const [room] = await tx.query<{ id: string; number: string; type: string; sleeps: number; cleanliness: string; occupancy: string }>(
        `SELECT r.id, r.number, r.room_type_id AS type, t.max_occupancy AS sleeps, r.cleanliness, r.occupancy FROM rooms r JOIN room_types t ON t.id = r.room_type_id
          WHERE r.id = $1 AND r.property_id = $2 AND r.archived_at IS NULL AND r.service_state = 'in_service' FOR UPDATE OF r`,
        [uuid(roomId), actor.propertyId]);
      if (!room || room.id === stay.room_id) throw new AppError('Choose a different room that is in service.');
      if (stay.adults > room.sleeps) throw new AppError(`Room ${room.number} sleeps up to ${room.sleeps}.`);
      if (inHouse) {
        if (room.occupancy === 'occupied') throw new AppError(`Room ${room.number} is still occupied.`);
        if (!['clean', 'inspected'].includes(room.cleanliness)) {
          const manager = await tx.query(`SELECT 1 FROM role_permissions WHERE role_key = $1 AND permission_key = 'rates.override'`, [actor.role]);
          if (!override || !manager.length) throw new AppError(`Room ${room.number} is not clean. Mark it clean, pick another room, or have a manager override.`);
        }
      }
      await tx.query(`UPDATE reservation_rooms SET room_type_id = $2, room_id = $3 WHERE id = $1`, [stay.stay_id, room.type, room.id]);
      if (inHouse) {
        await tx.query(`UPDATE rooms SET occupancy = 'vacant', cleanliness = 'dirty' WHERE id = $1`, [stay.room_id]);
        await tx.query(`UPDATE rooms SET occupancy = 'occupied' WHERE id = $1`, [room.id]);
        await tx.query(`INSERT INTO housekeeping_tasks (organization_id, property_id, room_id, business_date, task_type) VALUES ($1,$2,$3,$4,'checkout') ON CONFLICT DO NOTHING`,
          [actor.organizationId, actor.propertyId, stay.room_id, today]);
      }
      await tx.query(`UPDATE reservations SET version = version + 1 WHERE id = $1`, [reservationId]);
      await audit(tx, actor, 'frontdesk.move_room', reservationId, { from: stay.room, to: room.number, reason: reason.trim() || undefined });
    });
  } catch (error) { conflict(error); }
}

/** For a guest who turns up after the night audit marked them as a no-show. */
export async function reinstate(db: Db, actor: Actor, reservationId: string) {
  try {
    await asActor(db, actor, 'reservations.write', async (tx) => {
      const stay = await findStay(tx, actor, reservationId, true);
      const { today } = await property(tx, actor);
      if (stay.status !== 'no_show') throw new AppError('Only a no-show can be brought back.');
      if (stay.departure <= today) throw new AppError('This stay is already over.');
      await tx.query(`UPDATE reservations SET status = 'confirmed', version = version + 1 WHERE id = $1`, [reservationId]);
      await audit(tx, actor, 'reservation.reinstate', reservationId);
    });
  } catch (error) { conflict(error); }
}
