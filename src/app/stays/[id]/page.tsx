import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../lib/web';
import { AppError } from '../../../lib/context';
import { CHARGES, getStay, METHODS } from '../../../modules/frontdesk/service';
import { shortDate } from '../../../lib/dates';
import { formatCents } from '../../../lib/money';
import { chargeAction, checkInAction, checkOutAction, paymentAction, refundAction, reverseAction, datesAction, moveAction, reinstateAction } from '../../desk-actions';
import { Field, Shell } from '../../ui';

export default async function Stay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { db, actor } = await requireActor();
  const { id } = await params;
  let stay: Awaited<ReturnType<typeof getStay>>;
  try { stay = await getStay(db, actor, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const open = stay.status === 'checked_in' && stay.folio?.status === 'open';
  const suggested = stay.rooms.find((r) => r.id === stay.room_id) ?? stay.rooms.find((r) => r.occupancy === 'vacant' && r.cleanliness !== 'dirty');
  const hidden = (key?: boolean) => <><input type="hidden" name="id" value={id} />{key && <input type="hidden" name="key" value={randomUUID()} />}</>;

  return (
    <Shell title={stay.guest} eyebrow={`${stay.confirmation} · ${stay.status.replace('_', ' ')}`} user={actor.userName} error={(await searchParams).error}>
      <p className="-mt-4 mb-6 text-muted">{stay.type_name}{stay.room ? `, room ${stay.room}` : ''} · {shortDate(stay.arrival)} to {shortDate(stay.departure)}</p>

      {stay.status === 'confirmed' && (
        <form action={checkInAction} className="card flex flex-wrap items-end gap-4">
          {hidden()}
          <label className="block"><span className="label">Room</span>
            <select name="roomId" className="input" defaultValue={suggested?.id} required>
              {stay.rooms.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.occupancy === 'occupied' ? 'occupied' : r.cleanliness}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="override" />Manager override: room not ready</label>
          <button className="button">Check in</button>
        </form>
      )}

      {stay.status === 'no_show' && (
        <form action={reinstateAction} className="card flex flex-wrap items-center justify-between gap-3">
          {hidden()}
          <p className="text-sm text-muted">Marked as a no-show by the night audit. If the guest turns up, bring the booking back and check them in.</p>
          <button className="button">Bring back booking</button>
        </form>
      )}

      {stay.folio && (
        <>
          <div className="card overflow-x-auto p-2">
            <table className="w-full">
              <thead><tr><th className="th">Date</th><th className="th">Folio line</th><th className="th">Amount</th><th className="th" /></tr></thead>
              <tbody>
                {stay.entries.map((e) => (
                  <tr key={e.id} className={e.reversed ? 'text-muted line-through' : ''}>
                    <td className="td">{e.date}</td><td className="td">{e.description}</td><td className="td tabular-nums">{formatCents(e.cents, stay.currency)}</td>
                    <td className="td">
                      {open && !e.reversed && !e.reverses && (
                        <details><summary className="cursor-pointer text-muted">Reverse</summary>
                          <form action={reverseAction} className="mt-1 flex gap-2">{hidden()}<input type="hidden" name="entryId" value={e.id} />
                            <input className="input" name="reason" placeholder="Reason" aria-label="Reason" required /><button className="link cursor-pointer">Reverse</button></form>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="flex justify-between px-3 py-3 font-serif text-2xl"><span>Balance</span><span>{formatCents(stay.balance, stay.currency)}</span></p>
          </div>
        </>
      )}

      {open && (
        <div className="mt-6 grid items-start gap-4 md:grid-cols-2">
          <form action={paymentAction} className="card space-y-3">{hidden(true)}
            <h2 className="text-xl">Take a payment</h2>
            <label className="block"><span className="label">Method</span><select name="method" className="input">{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <Field label="Amount ($)" name="amount" inputMode="decimal" defaultValue={stay.balance > 0 ? (stay.balance / 100).toFixed(2) : ''} required />
            <p className="text-xs text-muted">Records money taken at your terminal or desk. Never type card numbers here.</p>
            <button className="button">Record payment</button>
          </form>
          <form action={chargeAction} className="card space-y-3">{hidden(true)}
            <h2 className="text-xl">Add a charge</h2>
            <label className="block"><span className="label">Charge</span><select name="code" className="input">{Object.entries(CHARGES).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
            <Field label="Amount before tax ($)" name="amount" inputMode="decimal" required />
            <button className="button">Add charge</button>
          </form>
          <form action={refundAction} className="card space-y-3">{hidden(true)}
            <h2 className="text-xl">Refund</h2>
            <Field label="Amount ($)" name="amount" inputMode="decimal" required />
            <Field label="Reason" name="reason" required />
            <button className="button">Record refund</button>
          </form>
          <form action={checkOutAction} className="card space-y-3">{hidden()}
            <h2 className="text-xl">Check out</h2>
            <p className="text-sm text-muted">Charges every night stayed, closes the folio and marks the room dirty.</p>
            <Field label="Reason, only if leaving a balance" name="reason" />
            <button className="button">Check out</button>
          </form>
        </div>
      )}
      {(stay.status === 'confirmed' || open) && (
        <div className="mt-6 grid items-start gap-4 md:grid-cols-2">
          <form action={datesAction} className="card space-y-3">{hidden()}
            <h2 className="text-xl">Change dates</h2>
            {open
              ? <><input type="hidden" name="arrival" value={stay.arrival} /><p className="text-sm text-muted">Extend or shorten. Booked nights keep their price; added nights use the current rate.</p></>
              : <Field label="Arrival" name="arrival" type="date" defaultValue={stay.arrival} required />}
            <Field label="Departure" name="departure" type="date" defaultValue={stay.departure} required />
            <button className="button">Save dates</button>
          </form>
          <form action={moveAction} className="card space-y-3">{hidden()}
            <h2 className="text-xl">Move room</h2>
            {stay.moveRooms.length ? (
              <>
                <label className="block"><span className="label">New room</span>
                  <select name="roomId" className="input" required>
                    {stay.moveRooms.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.type_name} · {r.occupancy === 'occupied' ? 'occupied' : r.cleanliness}</option>)}
                  </select>
                </label>
                <Field label={open ? 'Reason' : 'Reason (optional)'} name="reason" required={open} />
                {open && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="override" />Manager override: room not ready</label>}
                <p className="text-xs text-muted">The agreed nightly price does not change.</p>
                <button className="button">Move</button>
              </>
            ) : <p className="text-sm text-muted">No other room is free for these dates.</p>}
          </form>
        </div>
      )}
    </Shell>
  );
}
