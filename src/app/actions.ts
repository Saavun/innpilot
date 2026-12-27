'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '../lib/db';
import { requireActor, SESSION_COOKIE, setSessionCookie, userMessage, withError } from '../lib/web';
import { createSession, login, register, revokeSession } from '../modules/auth/service';
import { addRooms, addRoomType } from '../modules/setup/service';
import { cancelReservation, createReservation } from '../modules/reservations/service';

const fields = (form: FormData) => Object.fromEntries(form) as Record<string, string>;

/** Runs a change, then sends the user to `ok`, or back to `back` with a readable error. */
async function attempt(back: string, work: () => Promise<string>) {
  let next: string;
  try { next = await work(); } catch (error) { next = withError(back, userMessage(error)); }
  redirect(next);
}

export async function registerAction(form: FormData) {
  await attempt('/register', async () => {
    const db = await getDb();
    const { userId } = await register(db, fields(form));
    await setSessionCookie(await createSession(db, userId));
    return '/rooms';
  });
}

export async function loginAction(form: FormData) {
  await attempt('/login', async () => {
    const { email, password } = fields(form);
    await setSessionCookie(await login(await getDb(), email, password));
    return '/';
  });
}

export async function logoutAction() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(await getDb(), token);
  jar.delete(SESSION_COOKIE);
  redirect('/login');
}

export async function addRoomTypeAction(form: FormData) {
  const { db, actor } = await requireActor();
  await attempt('/rooms', async () => { await addRoomType(db, actor, fields(form)); return '/rooms'; });
}

export async function addRoomsAction(form: FormData) {
  const { db, actor } = await requireActor();
  const { roomTypeId, numbers } = fields(form);
  await attempt('/rooms', async () => { await addRooms(db, actor, roomTypeId, numbers); return '/rooms'; });
}

export async function createReservationAction(form: FormData) {
  const { db, actor } = await requireActor();
  const data = fields(form);
  const back = `/reservations/new?arrival=${encodeURIComponent(data.arrival)}&departure=${encodeURIComponent(data.departure)}`;
  await attempt(back, async () => {
    const { confirmation } = await createReservation(db, actor, data);
    return `/reservations?booked=${confirmation}`;
  });
}

export async function cancelReservationAction(form: FormData) {
  const { db, actor } = await requireActor();
  await attempt('/reservations', async () => { await cancelReservation(db, actor, fields(form).id); return '/reservations'; });
}
