import Link from 'next/link';
import { requireActor } from '../lib/web';
import { getProperty } from '../modules/setup/service';
import { listStays, searchAvailability, type Stay } from '../modules/reservations/service';
import { addDays, shortDate } from '../lib/dates';
import { Shell } from './ui';

export default async function Overview() {
  const { db, actor } = await requireActor();
  const property = await getProperty(db, actor);
  const today = property.today;
  const stays = (await listStays(db, actor, { from: addDays(today, -1), to: addDays(today, 8) })).filter((s) => s.status !== 'cancelled');
  const free = (await searchAvailability(db, actor, today, addDays(today, 1))).reduce((sum, t) => sum + t.free, 0);
  const arrivals = stays.filter((s) => s.arrival === today);
  const departures = stays.filter((s) => s.departure === today);
  const upcoming = stays.filter((s) => s.arrival >= today);
  const numbers = [['Arrivals today', arrivals.length], ['Departures today', departures.length], ['Booked tonight', stays.filter((s) => s.arrival <= today && s.departure > today).length], ['Free tonight', free]];

  return (
    <Shell title={property.name} eyebrow={`business date ${shortDate(today)}`} user={actor.userName}>
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {numbers.map(([label, value]) => (
          <div key={label} className="card">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-2 font-serif text-4xl">{value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-12 mb-4 text-2xl">Arriving this week</h2>
      {upcoming.length ? <ArrivalList stays={upcoming} /> : (
        <p className="card text-muted">No arrivals yet. <Link className="link" href="/reservations/new">Make a booking</Link>.</p>
      )}
    </Shell>
  );
}

function ArrivalList({ stays }: { stays: Stay[] }) {
  return (
    <ul className="card divide-y divide-line py-2">
      {stays.map((s) => (
        <li key={s.id} className="flex flex-wrap justify-between gap-2 py-3">
          <span className="font-medium">{s.guest}</span>
          <span className="text-sm text-muted">{shortDate(s.arrival)} to {shortDate(s.departure)} · {s.room ? `Room ${s.room}` : `${s.type_code}, unassigned`}</span>
        </li>
      ))}
    </ul>
  );
}
