import Link from 'next/link';
import { requireActor } from '../../lib/web';
import { getProperty, listRoomTypes } from '../../modules/setup/service';
import { listStays, type Stay } from '../../modules/reservations/service';
import { addDays, isDate, shortDate } from '../../lib/dates';
import { Shell } from '../ui';

const DAYS = 14;

export default async function Calendar({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { db, actor } = await requireActor();
  const requested = (await searchParams).from;
  const { today } = await getProperty(db, actor);
  const from = requested && isDate(requested) ? requested : today;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(from, i));
  const [types, all] = [await listRoomTypes(db, actor), await listStays(db, actor, { from, to: addDays(from, DAYS) })];
  const stays = all.filter((s) => s.status !== 'cancelled' && s.status !== 'no_show');
  const columns = { gridTemplateColumns: `7rem repeat(${DAYS}, minmax(3.75rem, 1fr))` };

  // Each stay is drawn once, spanning the visible nights it covers.
  const row = (label: string, key: string, items: Stay[]) => (
    <div key={key} className="grid min-h-11 border-t border-line" style={columns}>
      <span className="self-center px-3 font-mono text-xs">{label}</span>
      {days.map((day, i) => (
        <Link key={day} aria-label={`Book ${label} on ${shortDate(day)}`} href={`/reservations/new?arrival=${day}&departure=${addDays(day, 1)}`}
          className="row-start-1 border-l border-line hover:bg-pine/10" style={{ gridColumnStart: i + 2 }} />
      ))}
      {items.map((s) => {
        const start = Math.max(days.indexOf(s.arrival), 0);
        const end = s.departure >= addDays(from, DAYS) ? DAYS : days.indexOf(s.departure);
        return (
          <span key={s.id} title={`${s.guest}, ${shortDate(s.arrival)} to ${shortDate(s.departure)}`}
            className="z-10 row-start-1 mx-0.5 self-center truncate rounded-md bg-pine px-2 py-1 text-xs text-white"
            style={{ gridColumn: `${start + 2} / ${end + 2}` }}>{s.guest}</span>
        );
      })}
    </div>
  );

  return (
    <Shell title="Calendar" eyebrow={`${shortDate(from)} to ${shortDate(addDays(from, DAYS - 1))}`} user={actor.userName}>
      <nav aria-label="Dates" className="mb-4 flex gap-5 text-sm">
        <Link className="link" href={`/calendar?from=${addDays(from, -7)}`}>Earlier</Link>
        <Link className="link" href="/calendar">Today</Link>
        <Link className="link" href={`/calendar?from=${addDays(from, 7)}`}>Later</Link>
      </nav>
      <div className="card overflow-x-auto p-0">
        <div className="min-w-[60rem]">
          <div className="grid text-center text-xs text-muted" style={columns}>
            <span />
            {days.map((d) => <span key={d} className="py-3">{shortDate(d).split(', ')[0]}<br /><span className="text-ink">{Number(d.slice(8))}</span></span>)}
          </div>
          {types.map((t) => (
            <section key={t.id}>
              <h2 className="border-t border-line bg-paper px-3 py-2 text-sm">{t.name}</h2>
              {t.rooms.map((number) => row(number, number, stays.filter((s) => s.room === number)))}
              {stays.filter((s) => !s.room && s.type_code === t.code).map((s) => row('Unassigned', s.id, [s]))}
            </section>
          ))}
          {!types.length && <p className="p-6 text-muted">No rooms yet. <Link className="link" href="/rooms">Add rooms</Link>.</p>}
        </div>
      </div>
    </Shell>
  );
}
