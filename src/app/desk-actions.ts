'use server';
import { redirect } from 'next/navigation';
import { requireActor, userMessage, withError } from '../lib/web';
import { addCharge, addPayment, addTaxRule, checkIn, checkOut, endTaxRule, markClean, refund, reverseEntry } from '../modules/frontdesk/service';
import { changeDates, moveRoom, reinstate } from '../modules/frontdesk/changes';
import { runNightAudit } from '../modules/frontdesk/nightaudit';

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
export async function datesAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => changeDates(db, actor, text(form, 'id'), text(form, 'arrival'), text(form, 'departure')));
}
export async function moveAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => moveRoom(db, actor, text(form, 'id'), text(form, 'roomId'), text(form, 'reason'), form.get('override') === 'on'));
}
export async function reinstateAction(form: FormData) {
  await attempt(stayPath(form), ({ db, actor }) => reinstate(db, actor, text(form, 'id')));
}
export async function nightAuditAction(form: FormData) {
  await attempt('/night-audit', ({ db, actor }) => runNightAudit(db, actor, text(form, 'date')));
}
