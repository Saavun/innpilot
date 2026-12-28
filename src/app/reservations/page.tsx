import Link from 'next/link';
import { requireActor } from '../../lib/web';
import { listStays } from '../../modules/reservations/service';
import { shortDate } from '../../lib/dates';
import { formatCents } from '../../lib/money';
import { cancelReservationAction } from '../actions';
import { Shell } from '../ui';

export default async function Reservations({ searchParams }: { searchParams: Promise<{ q?: string; booked?: string; error?: string }> }) {
  const { db, actor } = await requireActor();
  const { q = '', booked, error } = await searchParams;
  const stays = await listStays(db, actor, { search: q });
  return (
    <Shell title="Reservations" eyebrow="search by name, phone, email, room or confirmation" user={actor.userName} error={error}>
      {booked && <p role="status" className="mb-6 rounded-lg border border-pine/30 bg-pine/10 px-4 py-3 text-sm">Booked. Confirmation number <strong>{booked}</strong>.</p>}
      <form className="mb-6 flex gap-2">
        <input className="input" name="q" defaultValue={q} aria-label="Search reservations" placeholder="Search" />
        <button className="button">Search</button>
      </form>
      <div className="card overflow-x-auto p-2">
        <table className="w-full">
          <thead><tr>{['Guest', 'Stay', 'Room', 'Total before tax', 'Status', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>
            {stays.map((s) => (
              <tr key={s.id}>
                <td className="td"><Link className="font-medium underline-offset-4 hover:underline" href={`/stays/${s.id}`}>{s.guest}</Link><br /><span className="font-mono text-xs text-muted">{s.confirmation}</span></td>
                <td className="td">{shortDate(s.arrival)} to {shortDate(s.departure)}</td>
                <td className="td">{s.room ?? 'Unassigned'} <span className="text-muted">{s.type_code}</span></td>
                <td className="td">{formatCents(s.total_cents)}</td>
                <td className="td capitalize">{s.status.replace('_', ' ')}</td>
                <td className="td">
                  {(s.status === 'confirmed' || s.status === 'tentative') && (
                    <details>
                      <summary className="cursor-pointer text-muted">Cancel</summary>
                      <form action={cancelReservationAction}><input type="hidden" name="id" value={s.id} /><button className="mt-1 cursor-pointer text-red-700 underline">Yes, cancel it</button></form>
                    </details>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!stays.length && <p className="p-4 text-muted">No reservations found.</p>}
      </div>
    </Shell>
  );
}
