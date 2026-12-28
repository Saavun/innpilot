'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '../lib/db';
import { requireActor, setSessionCookie, userMessage, withError } from '../lib/web';
import { createSession } from '../modules/auth/service';
import { acceptInvite, cancelInvite, createInvite, removeMember } from '../modules/team/team';

const text = (form: FormData, key: string) => String(form.get(key) ?? '');

export async function inviteAction(form: FormData) {
  const { db, actor } = await requireActor();
  let next = '/team';
  try {
    const token = await createInvite(db, actor, text(form, 'email'), text(form, 'role'));
    // Held briefly in a cookie so the link never lands in a URL or server log on this side.
    (await cookies()).set('innpilot_invite', token, { httpOnly: true, sameSite: 'strict', path: '/team', maxAge: 300, secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== '1' });
  } catch (error) { next = withError(next, userMessage(error)); }
  redirect(next);
}
async function manage(work: (c: Awaited<ReturnType<typeof requireActor>>) => Promise<unknown>) {
  const context = await requireActor();
  let next = '/team';
  try { await work(context); } catch (error) { next = withError(next, userMessage(error)); }
  redirect(next);
}
export async function cancelInviteAction(form: FormData) {
  await manage(({ db, actor }) => cancelInvite(db, actor, text(form, 'id')));
}
export async function removeMemberAction(form: FormData) {
  await manage(({ db, actor }) => removeMember(db, actor, text(form, 'id')));
}
export async function acceptInviteAction(form: FormData) {
  const token = text(form, 'token');
  let next = '/';
  try {
    const db = await getDb();
    const userId = await acceptInvite(db, token, Object.fromEntries(form));
    await setSessionCookie(await createSession(db, userId));
  } catch (error) { next = withError(`/invite/${encodeURIComponent(token)}`, userMessage(error)); }
  redirect(next);
}
