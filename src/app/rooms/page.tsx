import { requireActor } from '../../lib/web';
import { listRoomTypes } from '../../modules/setup/service';
import { formatCents } from '../../lib/money';
import { addRoomsAction, addRoomTypeAction } from '../actions';
import { Field, Shell } from '../ui';

export default async function Rooms({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { db, actor } = await requireActor();
  const types = await listRoomTypes(db, actor);
  return (
    <Shell title="Rooms" eyebrow="categories and inventory" user={actor.userName} error={(await searchParams).error}>
      <div className="grid gap-4 md:grid-cols-2">
        {types.map((t) => (
          <section key={t.id} className="card">
            <p className="eyebrow">{t.code} · sleeps {t.max_occupancy}</p>
            <h2 className="text-2xl">{t.name}</h2>
            <p className="text-sm text-muted">{formatCents(t.rate_cents)} a night before taxes · {t.rooms.length} rooms</p>
            <p className="mt-3 flex flex-wrap gap-1">
              {t.rooms.map((n) => <span key={n} className="rounded border border-line px-2 py-0.5 font-mono text-xs">{n}</span>)}
            </p>
            <form action={addRoomsAction} className="mt-4 flex items-end gap-2">
              <input type="hidden" name="roomTypeId" value={t.id} />
              <div className="flex-1"><Field label="Add rooms" name="numbers" placeholder="101-110" required /></div>
              <button className="button">Add</button>
            </form>
          </section>
        ))}
      </div>
      <h2 className="mt-12 mb-4 text-2xl">New room type</h2>
      <form action={addRoomTypeAction} className="card grid gap-4 md:grid-cols-4">
        <Field label="Code" name="code" placeholder="SK" maxLength={6} required />
        <Field label="Name" name="name" placeholder="Standard King" required />
        <Field label="Sleeps" name="maxOccupancy" type="number" min={1} max={12} defaultValue={2} required />
        <Field label="Nightly rate ($)" name="rate" placeholder="89.00" inputMode="decimal" required />
        <div className="md:col-span-4"><button className="button">Add room type</button></div>
      </form>
    </Shell>
  );
}
