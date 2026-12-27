import { requireActor, userMessage } from '../../../lib/web';
import { getProperty } from '../../../modules/setup/service';
import { searchAvailability, type Availability } from '../../../modules/reservations/service';
import { addDays, nightsBetween, shortDate } from '../../../lib/dates';
import { formatCents } from '../../../lib/money';
import { createReservationAction } from '../../actions';
import { Field, Shell } from '../../ui';

export default async function NewBooking({ searchParams }: { searchParams: Promise<{ arrival?: string; departure?: string; error?: string }> }) {
  const { db, actor } = await requireActor();
  const query = await searchParams;
  const { today } = await getProperty(db, actor);
  const arrival = query.arrival || today;
  const departure = query.departure || addDays(arrival > '' ? arrival : today, 1);
  let types: Availability[] = [];
  let error = query.error;
  try { types = await searchAvailability(db, actor, arrival, departure); } catch (e) { error = userMessage(e); }
  const nights = nightsBetween(arrival, departure);
  const firstFree = types.find((t) => t.free > 0);

  return (
    <Shell title="New booking" eyebrow="dates, room, guest" user={actor.userName} error={error}>
      <form className="card flex flex-wrap items-end gap-4">
        <Field label="Arrival" name="arrival" type="date" defaultValue={arrival} required />
        <Field label="Departure" name="departure" type="date" defaultValue={departure} required />
        <button className="button">Check availability</button>
      </form>
      {types.length > 0 && (
        <form action={createReservationAction} className="mt-8 space-y-6">
          <input type="hidden" name="arrival" value={arrival} />
          <input type="hidden" name="departure" value={departure} />
          <fieldset>
            <legend className="mb-3 font-serif text-2xl">{shortDate(arrival)} to {shortDate(departure)}, {nights} {nights === 1 ? 'night' : 'nights'}</legend>
            <div className="grid gap-3 md:grid-cols-2">
              {types.map((t) => (
                <label key={t.id} className="card flex cursor-pointer gap-3 has-checked:border-pine has-checked:ring-2 has-checked:ring-pine/30 has-disabled:opacity-50">
                  <input type="radio" name="roomTypeId" value={t.id} disabled={t.free < 1} defaultChecked={t.id === firstFree?.id} required className="mt-1 accent-pine" />
                  <span>
                    <span className="block font-medium">{t.name}</span>
                    <span className="block text-sm text-muted">{t.free ? `${t.free} free · sleeps ${t.max_occupancy}` : 'Sold out'}</span>
                    <span className="mt-1 block font-serif text-xl">{formatCents(t.rate_cents * nights)}</span>
                    <span className="block text-xs text-muted">before taxes</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="card grid gap-4 md:grid-cols-2">
            <Field label="First name" name="firstName" required />
            <Field label="Last name" name="lastName" required />
            <Field label="Email" name="email" type="email" />
            <Field label="Phone" name="phone" type="tel" />
            <Field label="Adults" name="adults" type="number" min={1} max={12} defaultValue={1} required />
            <Field label="Special requests" name="requests" />
            <div className="md:col-span-2"><button className="button" disabled={!firstFree}>Confirm booking</button></div>
          </div>
        </form>
      )}
      {types.length === 0 && !error && <p className="mt-6 text-muted">Add room types and rooms first.</p>}
    </Shell>
  );
}
