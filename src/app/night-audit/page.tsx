import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireActor } from '../../lib/web';
import { AppError } from '../../lib/context';
import { auditStatus } from '../../modules/frontdesk/nightaudit';
import { shortDate } from '../../lib/dates';
import { formatCents } from '../../lib/money';
import { nightAuditAction } from '../desk-actions';
import { Shell } from '../ui';

export default async function NightAudit({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { db, actor } = await requireActor();
  let status: Awaited<ReturnType<typeof auditStatus>>;
  try { status = await auditStatus(db, actor); } catch (e) { if (e instanceof AppError) redirect('/'); throw e; }
  const names = (list: typeof status.overdue) => list.map((s, i) => <span key={s.id}>{i > 0 && ', '}<Link className="link" href={`/stays/${s.id}`}>{s.guest}</Link></span>);
  return (
    <Shell title="Night audit" eyebrow={status.open ? `next to close ${shortDate(status.date)}` : 'all caught up'} user={actor.userName} error={(await searchParams).error}>
      {status.open ? (
        <form action={nightAuditAction} className="card space-y-3">
          <input type="hidden" name="date" value={status.date} />
          <h2 className="text-xl">Close {shortDate(status.date)}</h2>
          <p className="text-sm text-muted">Posts that night&apos;s room and tax charges for {status.inHouse} in-house {status.inHouse === 1 ? 'stay' : 'stays'} and saves the day&apos;s totals.
            {status.date === status.today && ' This is today, so run it after the last arrival.'}</p>
          {status.notArrived.length > 0 && <p className="text-sm">Will be marked no-show (no fee is charged): {names(status.notArrived)}</p>}
          {status.overdue.length > 0 && <p className="text-sm text-red-800">Check out or extend first: {names(status.overdue)}</p>}
          <button className="button" disabled={status.overdue.length > 0}>Close the day</button>
        </form>
      ) : <p className="card text-muted">Every day up to today is closed.</p>}

      <h2 className="mt-10 mb-3 text-2xl">Closed days</h2>
      <div className="card overflow-x-auto p-2">
        <table className="w-full">
          <thead><tr>{['Date', 'In house', 'No-shows', 'Room charges', 'Tax', 'Money taken'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>
            {status.history.map(({ date, summary: s }) => (
              <tr key={date}>
                <td className="td">{date}</td><td className="td tabular-nums">{s.inHouse} of {s.rooms}</td><td className="td tabular-nums">{s.noShows}</td>
                <td className="td tabular-nums">{formatCents(s.roomCents, status.currency)}</td><td className="td tabular-nums">{formatCents(s.taxCents, status.currency)}</td>
                <td className="td tabular-nums">{formatCents(s.paymentCents, status.currency)}</td>
              </tr>
            ))}
            {!status.history.length && <tr><td className="td text-muted" colSpan={6}>No days closed yet.</td></tr>}
          </tbody>
        </table>
        <p className="px-3 py-2 text-xs text-muted">Totals are as they stood when the day was closed.</p>
      </div>
    </Shell>
  );
}
