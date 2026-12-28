import { capacityHistory } from '../../../modules/insight/store';
import { loadInsight } from '../load';
import { saveHotelAction } from '../actions';
import { Head } from '../parts';

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { db, actor, config } = await loadInsight();
  const history = await capacityHistory(db, actor);
  const { saved, error } = await searchParams;
  return (
    <>
      <Head title="Settings" note="Hotel configuration used by the calculations" />
      {saved && <p role="status" className="muted">Saved.</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <form action={saveHotelAction} className="panel" style={{ maxWidth: '26rem' }}>
        <label>Hotel name<input className="i-input" name="name" defaultValue={config.name} required maxLength={80} /></label>
        <label>Number of rooms<input className="i-input" name="rooms" type="number" min={1} max={2000} defaultValue={config.rooms} required /></label>
        <label>Rooms unavailable for sale<input className="i-input" name="unavailable" type="number" min={0} defaultValue={config.unavailable} required /></label>
        {history.length > 0 && <label>New room counts apply from (leave empty to correct the current entry)<input className="i-input" name="appliesFrom" type="date" /></label>}
        <button className="i-button">Save</button>
        <p className="muted" style={{ marginTop: '.8rem' }}>
          {history.length ? 'Earlier months keep the room counts that applied then.' : '110 rooms is an editable sample. Save your real count before importing room figures.'}
        </p>
        {history.length > 1 && history.map((c) => <p key={c.from} className="muted">From {c.from === '2000-01-01' ? 'the start' : c.from}: {c.rooms} rooms, {c.unavailable} unavailable</p>)}
      </form>
    </>
  );
}
