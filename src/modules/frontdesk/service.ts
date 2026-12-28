// Check-in, the guest folio and checkout. The folio is append-only: mistakes are
// reversed with a new line, never edited.
import { z } from 'zod';
import type { Db, Tx } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';
import { addDays, businessDate, isDate } from '../../lib/dates';
import { parseDollars } from '../../lib/money';

export const CHARGES = { parking: ['Parking', 'fee'], pet: ['Pet fee', 'fee'], food: ['Food and beverage', 'food_beverage'], other: ['Other', 'other'] } as const;
export const METHODS = { cash: 'Cash', card_terminal: 'Card (on terminal)', other: 'Other' } as const;

interface TaxRule { id: string; name: string; applies_to: string; percent: string | null; flat_cents: number | null; from: string; to: string | null }

/** Tax in cents, rounded half up per rule and per charge line. */
export function taxCents(amountCents: number, rule: { percent: string | null; flat_cents: number | null }) {
  if (rule.flat_cents !== null) return rule.flat_cents;
  const millionths = Math.round(Number(rule.percent) * 1_000_000);
  return Math.floor((amountCents * millionths + 50_000_000) / 100_000_000);
}

export async function property(tx: Tx, actor: Actor) {
  const [p] = await tx.query<{ time_zone: string; cutoff: string; currency: string }>(
    `SELECT time_zone, business_day_cutoff::text AS cutoff, currency FROM properties WHERE id = $1`, [actor.propertyId]);
  return { ...p, today: businessDate(p.time_zone, p.cutoff) };
}

export const taxRules = (tx: Tx, actor: Actor) => tx.query<TaxRule & Record<string, any>>(
  `SELECT id, name, applies_to, percent::text AS percent, flat_cents::int AS flat_cents, effective_from::text AS "from", effective_to::text AS "to"
     FROM tax_rules WHERE property_id = $1 ORDER BY effective_from, name`, [actor.propertyId]);

export const listTaxRules = (db: Db, actor: Actor) => asActor(db, actor, 'reservations.read', (tx) => taxRules(tx, actor));

const newRule = z.object({
  name: z.string().trim().min(1, 'Name the tax').max(60),
  appliesTo: z.enum(['room', 'fee', 'food_beverage', 'other']),
  kind: z.enum(['percent', 'flat']),
  value: z.string().trim(),
  from: z.string().refine(isDate, 'Enter the start date'),
});

export function addTaxRule(db: Db, actor: Actor, input: unknown) {
  const data = newRule.parse(input);
  let percent: string | null = null, flat: number | null = null;
  if (data.kind === 'percent') {
    if (!/^\d{1,2}(\.\d{1,6})?$/.test(data.value)) throw new AppError('Enter a percentage like 8.875');
    percent = data.value;
  } else {
    try { flat = parseDollars(data.value); } catch (e) { throw new AppError((e as Error).message); }
  }
  return asActor(db, actor, 'property.configure', async (tx) => {
    await tx.query(`INSERT INTO tax_rules (organization_id, property_id, name, applies_to, percent, flat_cents, effective_from) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [actor.organizationId, actor.propertyId, data.name, data.appliesTo, percent, flat, data.from]);
  });
}

export const endTaxRule = (db: Db, actor: Actor, id: string) => asActor(db, actor, 'property.configure', async (tx) => {
  const { today } = await property(tx, actor);
  await tx.query(`UPDATE tax_rules SET effective_to = $3 WHERE id = $1 AND property_id = $2 AND effective_to IS NULL`, [id, actor.propertyId, today]);
});

export interface StayRow {
  reservation_id: string; status: string; confirmation: string; guest: string; stay_id: string; room_type_id: string; type_name: string;
  room_id: string | null; room: string | null; cleanliness: string | null; occupancy: string | null; arrival: string; departure: string; adults: number;
}

export async function findStay(tx: Tx, actor: Actor, reservationId: string, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(reservationId)) throw new AppError('Stay not found.');
  if (lock) await tx.query(`SELECT 1 FROM reservations WHERE id = $1 FOR UPDATE`, [reservationId]);
  const [stay] = await tx.query<StayRow & Record<string, any>>(
    `SELECT r.id AS reservation_id, r.status, r.confirmation_number AS confirmation, g.first_name || ' ' || g.last_name AS guest,
            s.id AS stay_id, s.room_type_id, t.name AS type_name, s.room_id, rm.number AS room, rm.cleanliness, rm.occupancy,
            s.arrival::text AS arrival, s.departure::text AS departure, s.adults
       FROM reservations r
       JOIN reservation_rooms s ON s.reservation_id = r.id
       JOIN guests g ON g.id = r.primary_guest_id
       JOIN room_types t ON t.id = s.room_type_id
       LEFT JOIN rooms rm ON rm.id = s.room_id
      WHERE r.id = $1 AND r.property_id = $2`, [reservationId, actor.propertyId]);
  if (!stay) throw new AppError('Stay not found.');
  return stay;
}

export interface Entry { id: string; date: string; type: string; code: string; description: string; cents: number; reversed: boolean; reverses: string | null }

export async function folioOf(tx: Tx, reservationId: string) {
  const [folio] = await tx.query<{ id: string; status: string }>(`SELECT id, status FROM folios WHERE reservation_id = $1 LIMIT 1`, [reservationId]);
  if (!folio) return { folio: undefined, entries: [] as Entry[], balance: 0 };
  const entries = await tx.query<Entry & Record<string, any>>(
    `SELECT e.id, e.business_date::text AS date, e.entry_type AS type, e.code, e.description, e.amount_cents::float8 AS cents,
            EXISTS (SELECT 1 FROM folio_entries x WHERE x.reverses_entry_id = e.id) AS reversed, e.reverses_entry_id AS reverses
       FROM folio_entries e WHERE e.folio_id = $1 ORDER BY e.created_at, e.business_date, e.entry_type, e.id`, [folio.id]);
  return { folio, entries, balance: entries.reduce((sum, e) => sum + e.cents, 0) };
}

/** Writes one ledger line. The key makes a repeated request do nothing. */
async function post(tx: Tx, actor: Actor, folioId: string, date: string, currency: string,
  line: { type: string; code: string; description: string; cents: number; key: string; reason?: string; reverses?: string }) {
  if (!line.cents) return;
  await tx.query(
    `INSERT INTO folio_entries (organization_id, property_id, folio_id, business_date, entry_type, code, description, amount_cents, currency, reverses_entry_id, reason, idempotency_key, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (property_id, idempotency_key) DO NOTHING`,
    [actor.organizationId, actor.propertyId, folioId, date, line.type, line.code, line.description, line.cents, currency,
      line.reverses ?? null, line.reason ?? null, line.key, actor.userId]);
}

/** Posts room and tax for every booked night up to `through` that is not already on the folio. */
export async function postNights(tx: Tx, actor: Actor, stay: StayRow, folioId: string, through: string, currency: string) {
  const rules = (await taxRules(tx, actor)).filter((r) => r.applies_to === 'room');
  const nights = await tx.query<{ date: string; cents: number }>(
    `SELECT stay_date::text AS date, rate_cents::int AS cents FROM reservation_nights WHERE reservation_room_id = $1 AND stay_date <= $2 ORDER BY stay_date`,
    [stay.stay_id, through]);
  for (const night of nights) {
    await post(tx, actor, folioId, night.date, currency, { type: 'charge', code: 'room', description: `Room, night of ${night.date}`, cents: night.cents, key: `night:${stay.stay_id}:${night.date}` });
    for (const rule of rules.filter((r) => r.from <= night.date && (!r.to || night.date < r.to))) {
      await post(tx, actor, folioId, night.date, currency, { type: 'tax', code: 'room_tax', description: `${rule.name}, night of ${night.date}`, cents: taxCents(night.cents, rule), key: `tax:${rule.id}:${stay.stay_id}:${night.date}` });
    }
  }
}

export const audit = (tx: Tx, a: Actor, action: string, id: string, after?: unknown) => tx.query(
  `INSERT INTO audit_logs (organization_id, property_id, user_id, action, entity_type, entity_id, after) VALUES ($1,$2,$3,$4,'reservation',$5,$6)`,
  [a.organizationId, a.propertyId, a.userId, action, id, after ? JSON.stringify(after) : null]);

export function getStay(db: Db, actor: Actor, reservationId: string) {
  return asActor(db, actor, 'reservations.read', async (tx) => {
    const stay = await findStay(tx, actor, reservationId);
    const { today, currency } = await property(tx, actor);
    // Rooms of the booked type that are free for the whole stay.
    const rooms = await tx.query<{ id: string; number: string; cleanliness: string; occupancy: string }>(
      `SELECT r.id, r.number, r.cleanliness, r.occupancy FROM rooms r
        WHERE r.room_type_id = $1 AND r.archived_at IS NULL AND r.service_state = 'in_service'
          AND NOT EXISTS (SELECT 1 FROM reservation_rooms s WHERE s.room_id = r.id AND s.id <> $2 AND holds_inventory(s.status)
                           AND daterange(s.arrival, s.departure) && daterange($3::date, $4::date))
          AND NOT EXISTS (SELECT 1 FROM availability_blocks b WHERE b.room_id = r.id AND b.released_at IS NULL
                           AND daterange(b.starts_on, b.ends_on) && daterange($3::date, $4::date))
        ORDER BY r.number`, [stay.room_type_id, stay.stay_id, stay.arrival, stay.departure]);
    // Any free room, of any type, for moving the guest.
    const moveRooms = await tx.query<{ id: string; number: string; cleanliness: string; occupancy: string; type_name: string }>(
      `SELECT r.id, r.number, r.cleanliness, r.occupancy, t.name AS type_name FROM rooms r JOIN room_types t ON t.id = r.room_type_id
        WHERE r.property_id = $1 AND r.archived_at IS NULL AND r.service_state = 'in_service' AND r.id IS DISTINCT FROM $5::uuid AND t.max_occupancy >= $6
          AND NOT EXISTS (SELECT 1 FROM reservation_rooms s WHERE s.room_id = r.id AND s.id <> $2 AND holds_inventory(s.status)
                           AND daterange(s.arrival, s.departure) && daterange($3::date, $4::date))
          AND NOT EXISTS (SELECT 1 FROM availability_blocks b WHERE b.room_id = r.id AND b.released_at IS NULL
                           AND daterange(b.starts_on, b.ends_on) && daterange($3::date, $4::date))
        ORDER BY (r.cleanliness IN ('dirty','cleaning')), r.number`, [actor.propertyId, stay.stay_id, stay.arrival, stay.departure, stay.room_id, stay.adults]);
    return { ...stay, today, currency, rooms, moveRooms, ...(await folioOf(tx, reservationId)) };
  });
}

export function checkIn(db: Db, actor: Actor, reservationId: string, roomId: string, override = false) {
  return asActor(db, actor, 'frontdesk.operate', async (tx) => {
    const stay = await findStay(tx, actor, reservationId, true);
    const { today, currency } = await property(tx, actor);
    if (stay.status !== 'confirmed') throw new AppError('Only a confirmed reservation can be checked in.');
    if (today < stay.arrival || today >= stay.departure) throw new AppError(`This stay can be checked in from ${stay.arrival} until ${addDays(stay.departure, -1)}.`);
    const [room] = await tx.query<{ number: string; cleanliness: string; occupancy: string }>(
      `SELECT number, cleanliness, occupancy FROM rooms WHERE id = $1 AND room_type_id = $2 AND archived_at IS NULL AND service_state = 'in_service' FOR UPDATE`,
      [/^[0-9a-f-]{36}$/i.test(roomId) ? roomId : null, stay.room_type_id]);
    if (!room) throw new AppError('Choose a room of the booked type that is in service.');
    if (room.occupancy === 'occupied') throw new AppError(`Room ${room.number} is still occupied.`);
    const notReady = !['clean', 'inspected'].includes(room.cleanliness);
    if (notReady) {
      // Only a manager may hand over a room that is not ready, and it is logged.
      const manager = await tx.query(`SELECT 1 FROM role_permissions WHERE role_key = $1 AND permission_key = 'rates.override'`, [actor.role]);
      if (!override || !manager.length) throw new AppError(`Room ${room.number} is not clean. Mark it clean, pick another room, or have a manager override.`);
    }
    try {
      await tx.query(`UPDATE reservation_rooms SET room_id = $2 WHERE id = $1`, [stay.stay_id, roomId]);
    } catch (error) {
      if (/room_not_double_booked/.test((error as Error).message)) throw new AppError('That room is booked by another guest during this stay.');
      throw error;
    }
    await tx.query(`UPDATE reservations SET status = 'checked_in', version = version + 1 WHERE id = $1`, [reservationId]);
    await tx.query(`UPDATE rooms SET occupancy = 'occupied' WHERE id = $1`, [roomId]);
    const [folio] = await tx.query<{ id: string }>(`INSERT INTO folios (organization_id, property_id, reservation_id) VALUES ($1,$2,$3) RETURNING id`,
      [actor.organizationId, actor.propertyId, reservationId]);
    await postNights(tx, actor, stay, folio.id, today, currency);
    await audit(tx, actor, 'frontdesk.check_in', reservationId, { room: room.number, notReadyOverride: notReady });
  });
}

/** Loads an open folio for a guest who is in house, and brings its room charges up to date. */
async function openFolio(tx: Tx, actor: Actor, reservationId: string) {
  const stay = await findStay(tx, actor, reservationId, true);
  const { today, currency } = await property(tx, actor);
  const { folio } = await folioOf(tx, reservationId);
  if (stay.status !== 'checked_in' || !folio || folio.status !== 'open') throw new AppError('This folio is not open.');
  return { stay, today, currency, folioId: folio.id };
}

const amount = (value: string) => {
  let cents: number;
  try { cents = parseDollars(value); } catch (e) { throw new AppError((e as Error).message); }
  if (!cents) throw new AppError('The amount must be more than zero.');
  return cents;
};
const requestKey = (value: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new AppError('Reload the page and try again.');
  return value;
};

export function addCharge(db: Db, actor: Actor, reservationId: string, code: string, value: string, key: string) {
  const charge = CHARGES[code as keyof typeof CHARGES];
  if (!charge) throw new AppError('Choose a charge.');
  const cents = amount(value);
  return asActor(db, actor, 'frontdesk.operate', async (tx) => {
    const f = await openFolio(tx, actor, reservationId);
    await post(tx, actor, f.folioId, f.today, f.currency, { type: 'charge', code, description: charge[0], cents, key: `charge:${requestKey(key)}` });
    for (const rule of (await taxRules(tx, actor)).filter((r) => r.applies_to === charge[1] && r.from <= f.today && (!r.to || f.today < r.to))) {
      await post(tx, actor, f.folioId, f.today, f.currency, { type: 'tax', code: `${code}_tax`, description: `${rule.name} on ${charge[0].toLowerCase()}`, cents: taxCents(cents, rule), key: `charge:${key}:${rule.id}` });
    }
  });
}

/** Records money taken outside InnPilot. No card numbers are asked for or stored. */
export function addPayment(db: Db, actor: Actor, reservationId: string, method: string, value: string, key: string) {
  const label = METHODS[method as keyof typeof METHODS];
  if (!label) throw new AppError('Choose a payment method.');
  const cents = amount(value);
  return asActor(db, actor, 'payments.collect', async (tx) => {
    const f = await openFolio(tx, actor, reservationId);
    await post(tx, actor, f.folioId, f.today, f.currency, { type: 'payment', code: method, description: `Payment, ${label.toLowerCase()}`, cents: -cents, key: `pay:${requestKey(key)}` });
  });
}

export function refund(db: Db, actor: Actor, reservationId: string, value: string, reason: string, key: string) {
  const cents = amount(value);
  if (!reason.trim()) throw new AppError('Say why this is being refunded.');
  return asActor(db, actor, 'payments.refund', async (tx) => {
    const f = await openFolio(tx, actor, reservationId);
    const [{ paid }] = await tx.query<{ paid: number }>(
      `SELECT coalesce(-sum(amount_cents), 0)::float8 AS paid FROM folio_entries WHERE folio_id = $1 AND entry_type IN ('payment','refund')`, [f.folioId]);
    const [done] = await tx.query(`SELECT 1 FROM folio_entries WHERE property_id = $1 AND idempotency_key = $2`, [actor.propertyId, `refund:${requestKey(key)}`]);
    if (!done && cents > paid) throw new AppError('A refund cannot be more than what was paid.');
    await post(tx, actor, f.folioId, f.today, f.currency, { type: 'refund', code: 'refund', description: `Refund: ${reason.trim().slice(0, 120)}`, cents, key: `refund:${key}`, reason: reason.trim() });
  });
}

export function reverseEntry(db: Db, actor: Actor, reservationId: string, entryId: string, reason: string) {
  if (!reason.trim()) throw new AppError('Say why this line is being reversed.');
  return asActor(db, actor, 'folio.adjust', async (tx) => {
    const f = await openFolio(tx, actor, reservationId);
    const line = (await folioOf(tx, reservationId)).entries.find((e) => e.id === entryId);
    if (!line || line.reversed || line.reverses) throw new AppError('That line cannot be reversed.');
    await post(tx, actor, f.folioId, f.today, f.currency, {
      type: line.type === 'payment' ? 'payment' : 'adjustment', code: line.code, description: `Reversal of ${line.description}: ${reason.trim().slice(0, 100)}`,
      cents: -line.cents, key: `reverse:${line.id}`, reason: reason.trim(), reverses: line.id,
    });
  });
}

export function checkOut(db: Db, actor: Actor, reservationId: string, unpaidReason = '') {
  return asActor(db, actor, 'frontdesk.operate', async (tx) => {
    const f = await openFolio(tx, actor, reservationId);
    const { stay, today } = f;
    // Every completed night is charged, and at least the first one.
    let lastNight = today > stay.arrival ? addDays(today, -1) : stay.arrival;
    // A night already on the bill (tonight's, at check-in or by the night audit) stays part of the stay.
    const [{ posted }] = await tx.query<{ posted: string | null }>(
      `SELECT max(business_date)::text AS posted FROM folio_entries WHERE folio_id = $1 AND code = 'room' AND entry_type = 'charge'`, [f.folioId]);
    if (posted && posted > lastNight) lastNight = posted;
    await postNights(tx, actor, stay, f.folioId, lastNight, f.currency);
    const { balance } = await folioOf(tx, reservationId);
    if (balance !== 0) {
      const allowed = await tx.query(`SELECT 1 FROM role_permissions WHERE role_key = $1 AND permission_key = 'folio.adjust'`, [actor.role]);
      if (!unpaidReason.trim() || !allowed.length) {
        const text = (Math.abs(balance) / 100).toFixed(2);
        throw new AppError(balance > 0 ? `$${text} is still owed. Take payment first, or a permitted user can check out with a reason.` : `The guest is owed $${text}. Refund it first.`);
      }
    }
    // Leaving early gives the unused nights back.
    const newDeparture = lastNight >= stay.departure ? stay.departure : addDays(lastNight, 1);
    if (newDeparture < stay.departure) {
      await tx.query(`DELETE FROM reservation_nights WHERE reservation_room_id = $1 AND stay_date >= $2`, [stay.stay_id, newDeparture]);
      await tx.query(`UPDATE reservation_rooms SET departure = $2 WHERE id = $1`, [stay.stay_id, newDeparture]);
    }
    await tx.query(`UPDATE reservations SET status = 'checked_out', version = version + 1 WHERE id = $1`, [reservationId]);
    await tx.query(`UPDATE folios SET status = 'closed', closed_at = now() WHERE id = $1`, [f.folioId]);
    await tx.query(`UPDATE rooms SET occupancy = 'vacant', cleanliness = 'dirty' WHERE id = $1`, [stay.room_id]);
    await tx.query(`INSERT INTO housekeeping_tasks (organization_id, property_id, room_id, business_date, task_type) VALUES ($1,$2,$3,$4,'checkout') ON CONFLICT DO NOTHING`,
      [actor.organizationId, actor.propertyId, stay.room_id, today]);
    await audit(tx, actor, 'frontdesk.check_out', reservationId, { balanceCents: balance, unpaidReason: unpaidReason.trim() || undefined });
  });
}

export function markClean(db: Db, actor: Actor, roomId: string) {
  return asActor(db, actor, 'frontdesk.operate', async (tx) => {
    await tx.query(`UPDATE rooms SET cleanliness = 'clean' WHERE id = $1 AND property_id = $2 AND cleanliness IN ('dirty','cleaning')`, [roomId, actor.propertyId]);
    await tx.query(`UPDATE housekeeping_tasks SET status = 'done', completed_by = $2, completed_at = now() WHERE room_id = $1 AND status IN ('pending','in_progress')`, [roomId, actor.userId]);
  });
}

export function frontDesk(db: Db, actor: Actor) {
  return asActor(db, actor, 'reservations.read', async (tx) => {
    const { today } = await property(tx, actor);
    const stays = await tx.query<{ id: string; status: string; guest: string; arrival: string; departure: string; room: string | null; type: string }>(
      `SELECT r.id, r.status, g.first_name || ' ' || g.last_name AS guest, s.arrival::text AS arrival, s.departure::text AS departure, rm.number AS room, t.name AS type
         FROM reservations r JOIN reservation_rooms s ON s.reservation_id = r.id JOIN guests g ON g.id = r.primary_guest_id
         JOIN room_types t ON t.id = s.room_type_id LEFT JOIN rooms rm ON rm.id = s.room_id
        WHERE r.property_id = $1 AND (r.status = 'checked_in' OR (r.status = 'confirmed' AND s.arrival <= $2::date AND s.departure > $2::date))
        ORDER BY s.departure, g.last_name`, [actor.propertyId, today]);
    const dirty = await tx.query<{ id: string; number: string }>(
      `SELECT id, number FROM rooms WHERE property_id = $1 AND archived_at IS NULL AND cleanliness IN ('dirty','cleaning') ORDER BY number`, [actor.propertyId]);
    return { today, arrivals: stays.filter((s) => s.status === 'confirmed'), inHouse: stays.filter((s) => s.status === 'checked_in'), dirty };
  });
}
