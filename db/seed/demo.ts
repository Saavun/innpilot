// Fills a local database with a clearly labelled DEMO hotel. Every guest is made up.
// Run with the app stopped: npm run seed
import path from 'node:path';
import { openDb } from '../../src/lib/db';
import { actorForToken, createSession, register } from '../../src/modules/auth/service';
import { addRooms, addRoomType, getProperty } from '../../src/modules/setup/service';
import { createReservation } from '../../src/modules/reservations/service';
import { addDays } from '../../src/lib/dates';

const db = await openDb({ dataDir: path.join(process.cwd(), '.data', 'db') }) // local only: it creates a known password;
const account = { fullName: 'Demo Owner', email: 'demo@example.com', password: 'demo-password-only', hotelName: 'Demo Inn (sample data)', timeZone: 'America/Chicago' };
const { userId } = await register(db, account);
const actor = (await actorForToken(db, (await createSession(db, userId)).token))!;

const king = await addRoomType(db, actor, { code: 'SK', name: 'Standard King', maxOccupancy: 2, rate: '89' });
const queens = await addRoomType(db, actor, { code: 'DQ', name: 'Double Queen', maxOccupancy: 4, rate: '104' });
await addRooms(db, actor, king, '101-105');
await addRooms(db, actor, queens, '201-204');

const { today } = await getProperty(db, actor);
const stays: [string, number, number, string][] = [
  [king, 0, 3, 'Ada'], [king, 0, 2, 'Ben'], [king, 1, 4, 'Cleo'], [king, 4, 3, 'Dev'], [king, 6, 2, 'Eli'],
  [queens, 0, 4, 'Fay'], [queens, 2, 5, 'Gus'], [queens, 5, 2, 'Hana'], [queens, 8, 4, 'Ivo'], [king, 9, 3, 'Jun'],
];
for (const [roomTypeId, offset, nights, firstName] of stays) {
  await createReservation(db, actor, { roomTypeId, arrival: addDays(today, offset), departure: addDays(today, offset + nights), adults: 1, firstName, lastName: 'Sample', email: '', phone: '' });
}
console.log('Demo hotel ready. Sign in with demo@example.com / demo-password-only (local demo only).');
process.exit(0);
