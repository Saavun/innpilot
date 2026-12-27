// Service-level tests for stage 1. Every name and number here is made-up test data.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, type Db } from '../src/lib/db';
import { actorForToken, createSession, login, register, revokeSession } from '../src/modules/auth/service';
import { addRooms, addRoomType, listRoomTypes, parseRoomNumbers } from '../src/modules/setup/service';
import { cancelReservation, createReservation, listStays, searchAvailability } from '../src/modules/reservations/service';
import { parseDollars } from '../src/lib/money';
import { businessDate } from '../src/lib/dates';
import type { Actor } from '../src/lib/context';

let db: Db, owner: Actor, other: Actor, king: string;
const account = (email: string) => ({ fullName: 'Test Owner', email, password: 'correct horse battery', hotelName: 'Test Inn', timeZone: 'America/Chicago' });
const actorFor = async (email: string) => {
  const { userId } = await register(db, account(email));
  return (await actorForToken(db, (await createSession(db, userId)).token))!;
};
const stay = (arrival: string, departure: string, lastName: string) =>
  ({ roomTypeId: king, arrival, departure, adults: 2, firstName: 'Test', lastName, email: '', phone: '' });

before(async () => {
  db = await openDb();
  owner = await actorFor('owner@example.com');
  other = await actorFor('other@example.com');
  king = await addRoomType(db, owner, { code: 'sk', name: 'Standard King', maxOccupancy: 2, rate: '89.50' });
  await addRooms(db, owner, king, '101-102');
});

test('money, room numbers and the business date', () => {
  assert.equal(parseDollars('89.5'), 8950);
  assert.throws(() => parseDollars('89.999'));
  assert.deepEqual(parseRoomNumbers('101-103, 201'), ['101', '102', '103', '201']);
  assert.equal(businessDate('America/Chicago', '03:00', new Date('2027-03-02T07:30:00Z')), '2027-03-01');
  assert.equal(businessDate('America/Chicago', '03:00', new Date('2027-03-02T09:30:00Z')), '2027-03-02');
});

test('two requests for the last room give exactly one booking', async () => {
  await createReservation(db, owner, stay('2027-04-01', '2027-04-03', 'First'));
  const results = await Promise.allSettled([
    createReservation(db, owner, stay('2027-04-01', '2027-04-02', 'Second')),
    createReservation(db, owner, stay('2027-04-01', '2027-04-02', 'Third')),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await searchAvailability(db, owner, '2027-04-01', '2027-04-02'))[0].free, 0);
});

test('a booking stores a price per night, gets a room, and cancelling frees it', async () => {
  const { id } = await createReservation(db, owner, stay('2027-05-01', '2027-05-04', 'Nightly'));
  const [row] = await listStays(db, owner, { search: 'nightly' });
  assert.equal(row.total_cents, 3 * 8950);
  assert.equal(row.room, '101');
  await cancelReservation(db, owner, id);
  assert.equal((await searchAvailability(db, owner, '2027-05-01', '2027-05-04'))[0].free, 2);
});

test('bad dates and too many guests are refused', async () => {
  await assert.rejects(createReservation(db, owner, stay('2027-06-02', '2027-06-02', 'Zero')), /after arrival/);
  await assert.rejects(createReservation(db, owner, { ...stay('2027-06-01', '2027-06-02', 'Crowd'), adults: 3 }), /sleeps up to 2/);
});

test('another hotel sees nothing and cannot cancel', async () => {
  const [mine] = await listStays(db, owner);
  assert.equal((await listStays(db, other)).length, 0);
  assert.equal((await listRoomTypes(db, other)).length, 0);
  await assert.rejects(cancelReservation(db, other, mine.id));
});

test('roles limit what staff can change', async () => {
  const housekeeper = { ...owner, role: 'housekeeper' };
  await assert.rejects(listStays(db, housekeeper), /does not allow/);
  await assert.rejects(addRoomType(db, { ...owner, role: 'front_desk' }, { code: 'X', name: 'X', maxOccupancy: 1, rate: '1' }), /does not allow/);
});

test('sign-out ends the session and repeated wrong passwords lock the account', async () => {
  const session = await login(db, 'other@example.com', 'correct horse battery');
  assert.ok(await actorForToken(db, session.token));
  await revokeSession(db, session.token);
  assert.equal(await actorForToken(db, session.token), null);
  for (let i = 0; i < 5; i++) await assert.rejects(login(db, 'other@example.com', 'wrong password'));
  await assert.rejects(login(db, 'other@example.com', 'correct horse battery'), /locked/);
});
