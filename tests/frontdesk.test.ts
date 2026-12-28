// Made-up hotel, guests and rates.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, type Db } from '../src/lib/db';
import type { Actor } from '../src/lib/context';
import { addDays } from '../src/lib/dates';
import { actorForToken, createSession, register } from '../src/modules/auth/service';
import { addRooms, addRoomType, getProperty } from '../src/modules/setup/service';
import { createReservation, searchAvailability } from '../src/modules/reservations/service';
import { addCharge, addPayment, addTaxRule, checkIn, checkOut, frontDesk, getStay, markClean, refund, reverseEntry, taxCents } from '../src/modules/frontdesk/service';
import { randomUUID } from 'node:crypto';

let db: Db, owner: Actor, clerk: Actor, type: string, today: string;
before(async () => {
  db = await openDb();
  const { userId } = await register(db, { fullName: 'Test Owner', email: 'desk@example.com', password: 'correct horse battery', hotelName: 'Test Inn', timeZone: 'America/Chicago' });
  owner = (await actorForToken(db, (await createSession(db, userId)).token))!;
  clerk = { ...owner, role: 'front_desk' };
  type = await addRoomType(db, owner, { code: 'SK', name: 'King', maxOccupancy: 2, rate: '100' });
  await addRooms(db, owner, type, '101-102');
  today = (await getProperty(db, owner)).today;
  await addTaxRule(db, owner, { name: 'Test tax', appliesTo: 'room', kind: 'percent', value: '8.875', from: '2020-01-01' });
  await addTaxRule(db, owner, { name: 'Test nightly fee', appliesTo: 'room', kind: 'flat', value: '1.50', from: '2020-01-01' });
});
const book = async (nights: number, name: string) =>
  (await createReservation(db, owner, { roomTypeId: type, arrival: today, departure: addDays(today, nights), adults: 1, firstName: 'Test', lastName: name, email: '', phone: '' })).id;

test('tax rounds half up per line', () => {
  assert.equal(taxCents(10000, { percent: '8.875', flat_cents: null }), 888);
  assert.equal(taxCents(10000, { percent: null, flat_cents: 150 }), 150);
});

test('check-in posts tonight, payment and checkout close the folio, and the room turns dirty', async () => {
  const id = await book(3, 'One');
  let stay = await getStay(db, clerk, id);
  await checkIn(db, clerk, id, stay.room_id!);
  await assert.rejects(checkIn(db, clerk, id, stay.room_id!), /confirmed/);
  stay = await getStay(db, clerk, id);
  assert.equal(stay.balance, 10000 + 888 + 150);
  await assert.rejects(checkOut(db, clerk, id), /still owed/);
  await assert.rejects(checkOut(db, clerk, id, 'no money'), /still owed/);
  const key = randomUUID();
  await addPayment(db, clerk, id, 'cash', '110.38', key);
  await addPayment(db, clerk, id, 'cash', '110.38', key); // double click
  assert.equal((await getStay(db, clerk, id)).balance, 0);
  await checkOut(db, clerk, id);
  stay = await getStay(db, clerk, id);
  assert.deepEqual([stay.status, stay.folio!.status, stay.cleanliness, stay.occupancy, stay.departure], ['checked_out', 'closed', 'dirty', 'vacant', addDays(today, 1)]);
  assert.equal((await searchAvailability(db, owner, addDays(today, 1), addDays(today, 3)))[0].free, 2); // unused nights released
  await assert.rejects(addCharge(db, clerk, id, 'parking', '5', randomUUID()), /not open/);
});

test('a dirty room blocks check-in until cleaned or a manager overrides', async () => {
  const dirty = (await frontDesk(db, owner)).dirty[0];
  const id = await book(1, 'Two');
  await assert.rejects(checkIn(db, clerk, id, dirty.id), /not clean/);
  await assert.rejects(checkIn(db, clerk, id, dirty.id, true), /not clean/);
  await markClean(db, clerk, dirty.id);
  await checkIn(db, clerk, id, dirty.id);
});

test('refunds and reversals need permission, a reason and stay within limits', async () => {
  const [guest] = (await frontDesk(db, owner)).inHouse;
  await addPayment(db, owner, guest.id, 'card_terminal', '50', randomUUID());
  await assert.rejects(refund(db, clerk, guest.id, '10', 'x', randomUUID()), /does not allow/);
  await assert.rejects(refund(db, owner, guest.id, '60', 'too much', randomUUID()), /more than what was paid/);
  await refund(db, owner, guest.id, '10', 'overpaid', randomUUID());
  await addCharge(db, owner, guest.id, 'pet', '20', randomUUID());
  const line = (await getStay(db, owner, guest.id)).entries.find((e) => e.code === 'pet')!;
  const before = (await getStay(db, owner, guest.id)).balance;
  await reverseEntry(db, owner, guest.id, line.id, 'no pet');
  assert.equal((await getStay(db, owner, guest.id)).balance, before - 2000);
  await assert.rejects(reverseEntry(db, owner, guest.id, line.id, 'again'), /cannot be reversed/);
  await checkOut(db, owner, guest.id, 'company will be invoiced');
});
