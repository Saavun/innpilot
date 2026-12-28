// Closing a business date: post the night's room and tax charges, mark no-shows, keep the totals.
import type { Db, Tx } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';
import { addDays } from '../../lib/dates';
import { audit, findStay, postNights, property } from './service';

export interface Summary { inHouse: number; rooms: number; noShows: number; roomCents: number; taxCents: number; paymentCents: number }

/** The oldest date that has not been closed yet. */
async function nextDate(tx: Tx, actor: Actor) {
  const [row] = await tx.query<{ last: string | null; start: string }>(
    `SELECT (SELECT max(business_date)::text FROM night_audits WHERE property_id = p.id AND status = 'completed') AS last,
            p.current_business_date::text AS start FROM properties p WHERE p.id = $1`, [actor.propertyId]);
  return row.last ? addDays(row.last, 1) : row.start;
}

const dueStays = (tx: Tx, actor: Actor, date: string) => tx.query<{ id: string; status: string; guest: string; arrival: string; departure: string }>(
  `SELECT r.id, r.status, g.first_name || ' ' || g.last_name AS guest, s.arrival::text AS arrival, s.departure::text AS departure
     FROM reservations r JOIN reservation_rooms s ON s.reservation_id = r.id JOIN guests g ON g.id = r.primary_guest_id
    WHERE r.property_id = $1 AND (r.status = 'checked_in' OR (r.status = 'confirmed' AND s.arrival <= $2::date))
    ORDER BY g.last_name`, [actor.propertyId, date]);

export function auditStatus(db: Db, actor: Actor) {
  return asActor(db, actor, 'nightaudit.run', async (tx) => {
    const { today, currency } = await property(tx, actor);
    const date = await nextDate(tx, actor);
    const stays = await dueStays(tx, actor, date);
    const history = await tx.query<{ date: string; summary: Summary }>(
      `SELECT business_date::text AS date, summary FROM night_audits WHERE property_id = $1 AND status = 'completed' ORDER BY business_date DESC LIMIT 14`, [actor.propertyId]);
    return {
      date, today, currency, history, open: date <= today,
      notArrived: stays.filter((s) => s.status === 'confirmed'),
      // Guests who should already have left must be checked out or extended first.
      overdue: stays.filter((s) => s.status === 'checked_in' && s.departure <= date),
      inHouse: stays.filter((s) => s.status === 'checked_in' && s.arrival <= date).length,
    };
  });
}

export function runNightAudit(db: Db, actor: Actor, date: string) {
  return asActor(db, actor, 'nightaudit.run', async (tx) => {
    await tx.query(`SELECT 1 FROM properties WHERE id = $1 FOR UPDATE`, [actor.propertyId]);
    const { today, currency } = await property(tx, actor);
    if (date !== (await nextDate(tx, actor))) throw new AppError('That date is already closed. Reload the page.');
    if (date > today) throw new AppError('That date has not started yet.');
    const stays = await dueStays(tx, actor, date);
    const overdue = stays.filter((s) => s.status === 'checked_in' && s.departure <= date);
    if (overdue.length) throw new AppError(`Check out or extend first: ${overdue.map((s) => s.guest).join(', ')}.`);

    for (const s of stays.filter((x) => x.status === 'confirmed')) {
      await tx.query(`UPDATE reservations SET status = 'no_show', version = version + 1 WHERE id = $1`, [s.id]);
      await audit(tx, actor, 'nightaudit.no_show', s.id);
    }
    // When catching up on an old date, guests who arrived later are not counted.
    const inHouse = stays.filter((x) => x.status === 'checked_in' && x.arrival <= date);
    for (const s of inHouse) {
      const stay = await findStay(tx, actor, s.id, true);
      const [folio] = await tx.query<{ id: string }>(`SELECT id FROM folios WHERE reservation_id = $1 AND status = 'open' LIMIT 1`, [s.id]);
      if (folio) await postNights(tx, actor, stay, folio.id, date, currency);
    }

    const [money] = await tx.query<{ room: number; tax: number; paid: number }>(
      `SELECT coalesce(sum(amount_cents) FILTER (WHERE code = 'room'), 0)::float8 AS room,
              coalesce(sum(amount_cents) FILTER (WHERE entry_type = 'tax' OR right(code, 4) = '_tax'), 0)::float8 AS tax,
              coalesce(-sum(amount_cents) FILTER (WHERE entry_type IN ('payment','refund')), 0)::float8 AS paid
         FROM folio_entries WHERE property_id = $1 AND business_date = $2`, [actor.propertyId, date]);
    const [{ rooms }] = await tx.query<{ rooms: number }>(
      `SELECT count(*)::int AS rooms FROM rooms WHERE property_id = $1 AND archived_at IS NULL`, [actor.propertyId]);
    const summary: Summary = { inHouse: inHouse.length, rooms, noShows: stays.filter((x) => x.status === 'confirmed').length, roomCents: money.room, taxCents: money.tax, paymentCents: money.paid };
    await tx.query(
      `INSERT INTO night_audits (organization_id, property_id, business_date, status, run_by, summary, completed_at) VALUES ($1,$2,$3,'completed',$4,$5,now())`,
      [actor.organizationId, actor.propertyId, date, actor.userId, JSON.stringify(summary)]);
    await tx.query(`UPDATE properties SET current_business_date = greatest(current_business_date, $2::date) WHERE id = $1`, [actor.propertyId, addDays(date, 1)]);
    return summary;
  });
}
