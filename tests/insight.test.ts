// Every hotel, file and figure here is made-up test data.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import writeXlsx from 'write-excel-file/node';
import { openDb, type Db } from '../src/lib/db';
import { actorForToken, createSession, register } from '../src/modules/auth/service';
import type { Actor } from '../src/lib/context';
import { alerts, kpis } from '../src/modules/insight/metrics';
import { DEFAULT_CONFIG, samplePeriods } from '../src/modules/insight/sample';
import { normalize, parseCsv, readTable, suggestMapping, toCents, toDate } from '../src/modules/insight/tables';
import { addDocument, approveDraft, createDraft, getDocument, listDocuments, loadDashboard, reverseBatch, reviewDraft, saveHotel } from '../src/modules/insight/store';

let db: Db, owner: Actor, other: Actor;
const actorFor = async (email: string) => {
  const { userId } = await register(db, { fullName: 'Test Owner', email, password: 'correct horse battery', hotelName: 'Test Inn', timeZone: 'America/Chicago' });
  return (await actorForToken(db, (await createSession(db, userId)).token))!;
};
before(async () => {
  db = await openDb();
  owner = await actorFor('a@example.com');
  other = await actorFor('b@example.com');
});
const upload = async (kind: 'room_stats' | 'expenses', name: string, text: string) => {
  const id = await createDraft(db, owner, kind, name, Buffer.from(text));
  const review = await reviewDraft(db, owner, id);
  await approveDraft(db, owner, id, review.mapping);
  return id;
};
const march = async () => (await loadDashboard(db, owner)).periods.find((p) => p.month === '2027-03')!;

test('occupancy, ADR and RevPAR follow the stated formulas', () => {
  assert.deepEqual(kpis(1500, 15_000_000, 3000), { occupancy: 50, adrCents: 10_000, revparCents: 5_000 });
  assert.deepEqual(kpis(0, 0, 0), { occupancy: null, adrCents: null, revparCents: null });
  const [previous, current] = samplePeriods(DEFAULT_CONFIG).slice(-2);
  assert.ok(alerts(previous, current).length > 0);
  assert.deepEqual(alerts(current, current), []);
  assert.deepEqual(alerts(undefined, current), []);
});

test('files are read with quotes, US dates and money formats', () => {
  assert.deepEqual(parseCsv('a,b\r\n"1,000","say ""hi"""\n'), [['a', 'b'], ['1,000', 'say "hi"']]);
  assert.equal(toDate('3/9/2027'), '2027-03-09');
  assert.equal(toDate('2027-02-30'), null);
  assert.equal(toCents('$1,234.50'), 123450);
  assert.equal(toCents('(12.00)'), -1200);
  assert.equal(toCents('12.345'), null);
  assert.equal(toCents('12,34'), null);
});

test('an Excel file maps its own column names', async () => {
  const bytes = await writeXlsx([['Stay Date', 'Rooms Occupied', 'Room Revenue'], [new Date('2027-03-01T00:00:00Z'), 60, 5400.5]]
    .map((row) => row.map((value) => ({ value, ...(value instanceof Date ? { format: 'yyyy-mm-dd' } : {}) })) ) as any).toBuffer();
  const table = await readTable('report.xlsx', bytes as Buffer);
  const result = normalize('room_stats', table, suggestMapping('room_stats', table.headers));
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rooms, [{ date: '2027-03-01', sold: 60, revenueCents: 540050 }]);
});

test('sample data shows until a real room count and an approved import exist', async () => {
  assert.equal((await loadDashboard(db, owner)).source, 'sample');
  const id = await createDraft(db, owner, 'room_stats', 'a.csv', Buffer.from('date,rooms sold,room revenue\n2027-03-01,40,4000'));
  const review = await reviewDraft(db, owner, id);
  assert.match(review.errors[0], /room count/);
  await assert.rejects(approveDraft(db, owner, id, review.mapping), /Fix the problems/);
  assert.equal((await loadDashboard(db, owner)).source, 'sample');
});

test('approved uploads drive the figures, newer files replace dates, and undo restores them', async () => {
  await saveHotel(db, owner, { name: 'Test Inn', rooms: 52, unavailable: 2 });
  await upload('room_stats', 'first.csv', 'date,rooms sold,room revenue\n2027-03-01,20,2000\n2027-03-02,30,3000');
  let p = await march();
  assert.deepEqual([p.days, p.availableRoomNights, p.occupiedRoomNights, p.roomRevenueCents], [2, 100, 50, 500_000]);
  const fix = await upload('room_stats', 'fix.csv', 'date,rooms sold,room revenue\n2027-03-02,45,4500');
  p = await march();
  assert.deepEqual([p.days, p.occupiedRoomNights, p.roomRevenueCents], [2, 65, 650_000]);
  await reverseBatch(db, owner, fix);
  assert.equal((await march()).occupiedRoomNights, 50);
});

test('bad rows, too many rooms and repeat files are refused', async () => {
  const id = await createDraft(db, owner, 'room_stats', 'bad.csv', Buffer.from('date,rooms sold,room revenue\n2027-04-01,51,1\n2027-04-02,x,1'));
  assert.equal((await reviewDraft(db, owner, id)).errors.length, 2);
  await assert.rejects(createDraft(db, owner, 'room_stats', 'first.csv', Buffer.from('date,rooms sold,room revenue\n2027-03-01,20,2000\n2027-03-02,30,3000')), /already imported/);
});

test('expense lines add up within a file and a later file replaces that month and category', async () => {
  await upload('expenses', 'e1.csv', 'month,category,amount\n2027-03,Payroll,1000\n2027-03,payroll,500\n2027-03,Utilities,300');
  assert.deepEqual((await march()).expensesCents, { Payroll: 150_000, Utilities: 30_000 });
  await upload('expenses', 'e2.csv', 'month,category,amount\n2027-03,PAYROLL,1800');
  assert.deepEqual((await march()).expensesCents, { Payroll: 180_000, Utilities: 30_000 });
});

test('a later room count does not rewrite earlier months', async () => {
  await saveHotel(db, owner, { name: 'Test Inn', rooms: 102, unavailable: 2, appliesFrom: '2027-06-01' });
  assert.equal((await march()).availableRoomNights, 100);
});

test('documents check their contents, and other hotels and roles see nothing', async () => {
  assert.throws(() => addDocument(db, owner, 'bill.pdf', Buffer.from('not a pdf')), /match its name/);
  const id = await addDocument(db, owner, 'bill.pdf', Buffer.from('%PDF-1.4 test'));
  assert.equal((await getDocument(db, owner, id))!.mime_type, 'application/pdf');
  assert.equal(await getDocument(db, other, id), null);
  assert.equal((await listDocuments(db, other)).length, 0);
  assert.equal((await loadDashboard(db, other)).source, 'sample');
  await assert.rejects(loadDashboard(db, { ...owner, role: 'front_desk' }), /does not allow/);
  await assert.rejects(createDraft(db, { ...owner, role: 'auditor' }, 'expenses', 'x.csv', Buffer.from('a,b\n1,2')), /does not allow/);
});
