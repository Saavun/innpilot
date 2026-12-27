'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { hotelConfig } from '../../modules/insight/config';
import { userMessage, withError } from '../../lib/web';
import { CONFIG_COOKIE, loadInsight } from './load';

export async function saveHotelAction(form: FormData) {
  await loadInsight();
  let next = '/insight/settings?saved=1';
  try {
    const config = hotelConfig.parse(Object.fromEntries(form));
    (await cookies()).set(CONFIG_COOKIE, JSON.stringify(config), { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 31_536_000 });
  } catch (error) {
    next = withError('/insight/settings', userMessage(error));
  }
  redirect(next);
}
