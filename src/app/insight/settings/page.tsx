import { loadInsight } from '../load';
import { saveHotelAction } from '../actions';
import { Head } from '../parts';

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { config } = await loadInsight();
  const { saved, error } = await searchParams;
  return (
    <>
      <Head title="Settings" note="Hotel configuration used by the calculations" sample={false} />
      {saved && <p role="status" className="muted">Saved.</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <form action={saveHotelAction} className="panel" style={{ maxWidth: '26rem' }}>
        <label>Hotel name<input className="i-input" name="name" defaultValue={config.name} required maxLength={80} /></label>
        <label>Number of rooms<input className="i-input" name="rooms" type="number" min={1} max={2000} defaultValue={config.rooms} required /></label>
        <label>Rooms unavailable for sale<input className="i-input" name="unavailable" type="number" min={0} defaultValue={config.unavailable} required /></label>
        <button className="i-button">Save</button>
        <p className="muted" style={{ marginTop: '.8rem' }}>The starting values are editable samples. They are saved in this browser only for now. Changing them rescales the sample figures.</p>
      </form>
    </>
  );
}
