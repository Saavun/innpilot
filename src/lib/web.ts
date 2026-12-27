// Glue between Next.js requests and the services.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ZodError } from 'zod';
import { getDb } from './db';
import { AppError } from './context';
import { actorForToken } from '../modules/auth/service';

export const SESSION_COOKIE = 'innpilot_session';

export async function requireActor() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const db = await getDb();
  const actor = token ? await actorForToken(db, token) : null;
  if (!actor) redirect('/login');
  return { db, actor };
}

export async function setSessionCookie(session: { token: string; expires: Date }) {
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true, sameSite: 'lax', path: '/', expires: session.expires,
    secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== '1',
  });
}

/** A message safe to show a person. Unknown errors are rethrown so they are logged, not leaked. */
export function userMessage(error: unknown): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof ZodError) return error.issues[0]?.message ?? 'Check the form and try again.';
  throw error;
}

export const withError = (path: string, message: string) =>
  `${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`;
