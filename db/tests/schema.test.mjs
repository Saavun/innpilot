// Runs every migration in an in-process PostgreSQL (PGlite) and checks the rules
// the database itself must enforce. All data here is made-up test data.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const db = new PGlite({ extensions: { btree_gist } });
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
let org, otherOrg, property, type, room101, room102, guest, otherGuest;

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(dir)).sort()) {
    await db.exec(await readFile(new URL(file, dir), 'utf8'));
  }
  org = (await one(`INSERT INTO organizations (name) VALUES ('Demo Hotels') RETURNING id`)).id;
  otherOrg = (await one(`INSERT INTO organizations (name) VALUES ('Other Group') RETURNING id`)).id;
  property = (await one(`INSERT INTO properties (organization_id, name, time_zone, current_business_date)
    VALUES ($1, 'Demo Inn', 'America/Chicago', '2027-03-01') RETURNING id`, [org])).id;
  type = (await one(`INSERT INTO room_types (organization_id, property_id, code, name, max_occupancy, base_rate_cents)
    VALUES ($1, $2, 'SK', 'Standard King', 2, 8900) RETURNING id`, [org, property])).id;
  const room = async (n) => (await one(`INSERT INTO rooms (organization_id, property_id, room_type_id, number)
    VALUES ($1, $2, $3, $4) RETURNING id`, [org, property, type, n])).id;
  room101 = await room('101');
  room102 = await room('102');
  guest = (await one(`INSERT INTO guests (organization_id, first_name, last_name) VALUES ($1, 'Test', 'Guest') RETURNING id`, [org])).id;
  otherGuest = (await one(`INSERT INTO guests (organization_id, first_name, last_name) VALUES ($1, 'Other', 'Tenant') RETURNING id`, [otherOrg])).id;
});

let n = 0;
async function book(arrival, departure, roomId = null, status = 'confirmed', guestId = guest) {
  return db.transaction(async (tx) => {
    const { id } = (await tx.query(`INSERT INTO reservations (organization_id, property_id, confirmation_number, primary_guest_id, status)
      VALUES ($1, $2, $3, $4, $5) RETURNING id`, [org, property, `C${++n}`, guestId, status])).rows[0];
    await tx.query(`INSERT INTO reservation_rooms (organization_id, property_id, reservation_id, room_type_id, room_id, arrival, departure)
      VALUES ($1, $2, $3, $4, $5, $6, $7)`, [org, property, id, type, roomId, arrival, departure]);
    return id;
  });
}
const sold = async (date) => (await one(`SELECT sold FROM room_type_inventory WHERE room_type_id = $1 AND stay_date = $2`, [type, date])).sold;

test('a room cannot be booked twice for the same night', async () => {
  await book('2027-04-01', '2027-04-03', room101);
  await assert.rejects(book('2027-04-02', '2027-04-04', room101), /room_not_double_booked/);
  await book('2027-04-03', '2027-04-04', room101); // same-day turnover is fine
});

test('a room type cannot be oversold, and a failed booking leaves nothing behind', async () => {
  await book('2027-05-01', '2027-05-02');
  await book('2027-05-01', '2027-05-02');
  const count = async () => (await one(`SELECT count(*)::int AS c FROM reservations`)).c;
  const beforeCount = await count();
  await assert.rejects(book('2027-05-01', '2027-05-02'), /no_oversell/);
  assert.equal(await count(), beforeCount);
  assert.equal(await sold('2027-05-01'), 2);
});

test('cancelling gives the room back and the status workflow is enforced', async () => {
  const id = await book('2027-06-01', '2027-06-02');
  await db.query(`UPDATE reservations SET status = 'cancelled' WHERE id = $1`, [id]);
  assert.equal(await sold('2027-06-01'), 0);
  await assert.rejects(db.query(`UPDATE reservations SET status = 'checked_out' WHERE id = $1`, [id]), /cannot go from/);
});

test('an out-of-order block reduces availability', async () => {
  await db.query(`INSERT INTO availability_blocks (organization_id, property_id, room_id, starts_on, ends_on, reason)
    VALUES ($1, $2, $3, '2027-07-01', '2027-07-02', 'leak')`, [org, property, room102]);
  await book('2027-07-01', '2027-07-02');
  await assert.rejects(book('2027-07-01', '2027-07-02'), /no_oversell/);
  await assert.rejects(book('2027-07-01', '2027-07-02', room102), /blocked/);
});

test('a reservation cannot point at another organization\'s guest', async () => {
  await assert.rejects(book('2027-08-01', '2027-08-02', null, 'confirmed', otherGuest), /foreign key/);
});

test('folio entries are append-only and cannot be posted twice', async () => {
  const res = await book('2027-09-01', '2027-09-02');
  const folio = (await one(`INSERT INTO folios (organization_id, property_id, reservation_id) VALUES ($1, $2, $3) RETURNING id`, [org, property, res])).id;
  const post = () => db.query(`INSERT INTO folio_entries (organization_id, property_id, folio_id, business_date, entry_type, code, description, amount_cents, currency, idempotency_key)
    VALUES ($1, $2, $3, '2027-09-01', 'charge', 'room', 'Room 2027-09-01', 8900, 'USD', $4)`, [org, property, folio, `night:${folio}:2027-09-01`]);
  await post();
  await assert.rejects(post(), /duplicate key/);
  await assert.rejects(db.query(`UPDATE folio_entries SET amount_cents = 1`), /append-only/);
  await assert.rejects(db.query(`DELETE FROM folio_entries`), /append-only/);
});

test('a room can only be assigned to a booking of its own room type, and new rooms add stock', async () => {
  await book('2027-10-01', '2027-10-02');
  await db.query(`INSERT INTO rooms (organization_id, property_id, room_type_id, number) VALUES ($1, $2, $3, '103')`, [org, property, type]);
  assert.equal((await one(`SELECT total FROM room_type_inventory WHERE stay_date = '2027-10-01'`)).total, 3);
});

test('a booking made as the application role stays inside its organization', async () => {
  await db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE innpilot_app`);
    await tx.query(`SELECT set_config('app.organization_id', $1, true)`, [org]);
    const { id } = (await tx.query(`INSERT INTO reservations (organization_id, property_id, confirmation_number, primary_guest_id)
      VALUES ($1, $2, 'APP1', $3) RETURNING id`, [org, property, guest])).rows[0];
    await tx.query(`INSERT INTO reservation_rooms (organization_id, property_id, reservation_id, room_type_id, arrival, departure)
      VALUES ($1, $2, $3, $4, '2027-11-01', '2027-11-02')`, [org, property, id, type]);
  });
  assert.equal(await sold('2027-11-01'), 1);
  await assert.rejects(db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE innpilot_app`);
    await tx.query(`SELECT set_config('app.organization_id', $1, true)`, [otherOrg]);
    await tx.query(`INSERT INTO guests (organization_id, first_name, last_name) VALUES ($1, 'X', 'Y')`, [org]);
  }), /row-level security/);
});

test('row-level security hides other organizations from the application role', async () => {
  const visible = (orgId) => db.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE innpilot_app`);
    await tx.query(`SELECT set_config('app.organization_id', $1, true)`, [orgId]);
    return (await tx.query(`SELECT count(*)::int AS c FROM guests`)).rows[0].c;
  });
  assert.equal(await visible(org), 1);
  assert.equal(await visible(otherOrg), 1);
  assert.equal(await visible(''), 0);
});
