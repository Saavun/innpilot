import Link from 'next/link';
import { requireActor } from '../../lib/web';
import { frontDesk } from '../../modules/frontdesk/service';
import { shortDate } from '../../lib/dates';
import { markCleanAction } from '../desk-actions';
import { Shell } from '../ui';

export default async function FrontDesk({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { db, actor } = await requireActor();
  const { today, arrivals, inHouse, dirty } = await frontDesk(db, actor);
  const list = (stays: typeof arrivals, action: string, empty: string) => (
    <ul className="card divide-y divide-line py-2">
      {stays.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span>
            <span className="font-medium">{s.guest}</span>
            <span className="block text-sm text-muted">{s.room ? `Room ${s.room}` : s.type} · {shortDate(s.arrival)} to {shortDate(s.departure)}
              {s.status === 'checked_in' && s.departure <= today ? ' · due out' : ''}</span>
          </span>
          <Link className="button" href={`/stays/${s.id}`}>{action}</Link>
        </li>
      ))}
      {!stays.length && <li className="py-3 text-muted">{empty}</li>}
    </ul>
  );
  return (
    <Shell title="Front desk" eyebrow={`business date ${shortDate(today)}`} user={actor.userName} error={(await searchParams).error}>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <section><h2 className="mb-3 text-2xl">Arrivals</h2>{list(arrivals, 'Check in', 'Nobody left to check in today.')}</section>
        <section><h2 className="mb-3 text-2xl">In house</h2>{list(inHouse, 'Open folio', 'No guests checked in.')}</section>
      </div>
      <h2 className="mt-10 mb-3 text-2xl">Rooms to clean</h2>
      <div className="card flex flex-wrap gap-3">
        {dirty.map((r) => (
          <form key={r.id} action={markCleanAction}>
            <input type="hidden" name="roomId" value={r.id} />
            <button className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm hover:border-pine">Room {r.number} · mark clean</button>
          </form>
        ))}
        {!dirty.length && <p className="text-muted">Every room is clean.</p>}
      </div>
    </Shell>
  );
}
