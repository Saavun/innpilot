// Made-up hotel, guests and staff.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDb, type Db } from '../src/lib/db';
import type { Actor } from '../src/lib/context';
import { addDays } from '../src/lib/dates';
import { actorForToken, createSession, register } from '../src/modules/auth/service';
import { addRooms, addRoomType, getProperty } from '../src/modules/setup/service';
import { createReservation, searchAvailability } from '../src/modules/reservations/service';
import { addPayment, checkIn, checkOut, getStay } from '../src/modules/frontdesk/service';
import { changeDates, moveRoom, reinstate } from '../src/modules/frontdesk/changes';
import { auditStatus, runNightAudit } from '../src/modules/frontdesk/nightaudit';
import { acceptInvite, cancelInvite, createInvite, findInvite, listTeam, removeMember } from '../src/modules/team/team';

let db: Db, owner: Actor, king: string, queen: string, today: string;
const signIn = async (userId: string) => (await actorForToken(db, (await createSession(db, userId)).token))!;
before(async () => {
  db = await openDb();
  owner = await signIn((await register(db, { fullName: 'Test Owner', email: 'ops@example.com', password: 'correct horse battery', hotelName: 'Test Inn', timeZone: 'America/Chicago' })).userId);
  king = await addRoomType(db, owner, { code: 'SK', name: 'King', maxOccupancy: 2, rate: '100' });
  queen = await addRoomType(db, owner, { code: 'DQ', name: 'Queen', maxOccupancy: 4, rate: '130' });
  await addRooms(db, owner, king, '101-102');
  await addRooms(db, owner, queen, '201');
  today = (await getProperty(db, owner)).today;
});
const book = async (name: string, from: number, to: number, roomTypeId = king) =>
  (await createReservation(db, owner, { roomTypeId, arrival: addDays(today, from), departure: addDays(today, to), adults: 1, firstName: 'Test', lastName: name, email: '', phone: '' })).id;
const free = async (day: number) => Object.fromEntries((await searchAvailability(db, owner, addDays(today, day), addDays(today, day + 1))).map((t) => [t.code, t.free]));

test('changing dates moves inventory, keeps agreed prices and refuses a sold-out night', async () => {
  const id = await book('Dates', 10, 12);
  await changeDates(db, owner, id, addDays(today, 11), addDays(today, 14));
  assert.deepEqual([(await free(10)).SK, (await free(13)).SK], [2, 1]);
  await book('Blocker', 20, 22);
  await book('Blocker2', 20, 22);
  await assert.rejects(changeDates(db, owner, id, addDays(today, 19), addDays(today, 21)), /sold out|taken/);
  assert.equal((await getStay(db, owner, id)).arrival, addDays(today, 11)); // nothing half-saved
});

test('in-house: extend, move rooms, and shortening cannot drop a billed night', async () => {
  const id = await book('Mover', 0, 2);
  await checkIn(db, owner, id, (await getStay(db, owner, id)).room_id!);
  await assert.rejects(changeDates(db, owner, id, addDays(today, 1), addDays(today, 3)), /only the departure/);
  await assert.rejects(changeDates(db, owner, id, today, today), /after arrival/);
  await changeDates(db, owner, id, today, addDays(today, 3));
  const from = await getStay(db, owner, id);
  const target = from.moveRooms.find((r) => r.number === '201')!;
  await assert.rejects(moveRoom(db, owner, id, target.id, ''), /why/);
  await moveRoom(db, owner, id, target.id, 'noisy');
  const after = await getStay(db, owner, id);
  assert.deepEqual([after.room, after.type_name, after.occupancy, after.balance], ['201', 'Queen', 'occupied', 10000]);
  assert.deepEqual(await free(1), { SK: 2, DQ: 0 });
});

test('night audit posts each night once, marks no-shows and can be undone for a late guest', async () => {
  const late = await book('Late', 0, 2);
  assert.equal((await auditStatus(db, owner)).notArrived.length, 1);
  await assert.rejects(runNightAudit(db, { ...owner, role: 'front_desk' }, today), /does not allow/);
  const summary = await runNightAudit(db, owner, today);
  assert.deepEqual([summary.inHouse, summary.noShows, summary.roomCents], [1, 1, 10000]);
  await assert.rejects(runNightAudit(db, owner, today), /already closed/);
  assert.equal((await auditStatus(db, owner)).open, false);
  assert.equal((await getStay(db, owner, late)).status, 'no_show');
  await reinstate(db, owner, late);
  assert.equal((await getStay(db, owner, late)).status, 'confirmed');
});

test('checking out the day a night was billed keeps that night on the stay', async () => {
  const [mover] = (await db.query(`SELECT id FROM reservations WHERE status = 'checked_in'`)) as { id: string }[];
  await addPayment(db, owner, mover.id, 'cash', '100', randomUUID());
  await checkOut(db, owner, mover.id);
  assert.equal((await getStay(db, owner, mover.id)).departure, addDays(today, 1));
});

test('invites: one-time link, limited roles, removal stops access at once', async () => {
  const token = await createInvite(db, owner, 'Desk@Example.com', 'front_desk');
  assert.equal((await findInvite(db, token))!.email, 'desk@example.com');
  const userId = await acceptInvite(db, token, { fullName: 'Test Desk', password: 'another long password' });
  await assert.rejects(acceptInvite(db, token, { fullName: 'Again', password: 'another long password' }), /no longer valid/);
  const clerk = await signIn(userId);
  assert.equal(clerk.role, 'front_desk');
  await assert.rejects(createInvite(db, clerk, 'x@example.com', 'front_desk'), /does not allow/);
  await assert.rejects(createInvite(db, { ...owner, role: 'general_manager' }, 'x@example.com', 'property_owner'), /Only an owner/);
  await assert.rejects(createInvite(db, owner, 'x@example.com', 'org_owner'), /Choose a role/);

  const second = await createInvite(db, owner, 'x@example.com', 'auditor');
  await cancelInvite(db, owner, (await listTeam(db, owner)).invites[0].id);
  assert.equal(await findInvite(db, second), null);

  const member = (await listTeam(db, owner)).members.find((m) => m.userId === userId)!;
  const session = (await createSession(db, userId)).token;
  await removeMember(db, owner, member.id);
  assert.equal(await actorForToken(db, session), null);
});
