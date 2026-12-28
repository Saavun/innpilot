'use server';
import { redirect } from 'next/navigation';
import { requireActor, userMessage, withError } from '../lib/web';
import { addCharge, addPayment, addTaxRule, checkIn, checkOut, endTaxRule, markClean, refund, reverseEntry } from '../modules/frontdesk/service';

type Context = Awaited<ReturnType<typeof requireActor>>;
const text = (form: FormData, key: string) => String(form.get(key) ?? '');

async function attempt(back: string, work: (c: Context) => Promise<unknown>) {
  const context = await requireActor();
  let next = back;
  try { await work(context); } catch (error) { next = withError(back, userMessage(error)); }
  redirect(next);
}
const stayPath = (form: FormData) => `/stays/${encodeURIComponent(text(form, 'id'))}`;

export async function checkInAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => checkIn(db, actor, text(form, 'id'), text(form, 'roomId'), form.get('override') === 'on'));
}
export async function chargeAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => addCharge(db, actor, text(form, 'id'), text(form, 'code'), text(form, 'amount'), text(form, 'key')));
}
export async function paymentAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => addPayment(db, actor, text(form, 'id'), text(form, 'method'), text(form, 'amount'), text(form, 'key')));
}
export async function refundAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => refund(db, actor, text(form, 'id'), text(form, 'amount'), text(form, 'reason'), text(form, 'key')));
}
export async function reverseAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => reverseEntry(db, actor, text(form, 'id'), text(form, 'entryId'), text(form, 'reason')));
}
export async function checkOutAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => checkOut(db, actor, text(form, 'id'), text(form, 'reason')));
}
export async function markCleanAction(form: FormData) {
  await attempt('/front-desk', ({ db, actor }) => markClean(db, actor, text(form, 'roomId')));
}
export async function addTaxAction(form: FormData) {
  await attempt('/rooms', ({ db, actor }) => addTaxRule(db, actor, Object.fromEntries(form)));
}
export async function endTaxAction(form: FormData) {
  await attempt('/rooms', ({ db, actor }) => endTaxRule(db, actor, text(form, 'id')));
}
