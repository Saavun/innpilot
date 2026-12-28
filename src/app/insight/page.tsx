import Link from 'next/link';
import { listBatches } from '../../modules/insight/store';
import { alerts } from '../../modules/insight/metrics';
import { loadInsight } from './load';
import { ExpenseBreakdown, Head, KpiCards, monthName, Partial, RevenueChart } from './parts';

export default async function Overview() {
  const { db, actor, config, source, roomPeriods, costPeriods, current, previous, lastYear, partial } = await loadInsight();
  const found = alerts(previous, current);
  const costs = costPeriods.at(-1);
  const imports = (await listBatches(db, actor, 4)).filter((b) => b.status !== 'draft');
  return (
    <>
      <Head title="Overview" source={source} note={`${config.name} · ${monthName(current.month, true)} · ${config.rooms} rooms, ${config.unavailable} unavailable`} />
      <KpiCards current={current} previous={previous} lastYear={lastYear} />
      {partial && <Partial period={current} />}
      <div className="grid2 lead">
        <section className="panel"><h2>Room revenue by month</h2><RevenueChart periods={roomPeriods.slice(-12)} /></section>
        <section className="panel">
          <h2>Expense breakdown{costs ? `, ${monthName(costs.month)}` : ''}</h2>
          {costs ? <ExpenseBreakdown period={costs} /> : <p className="muted">No expenses imported yet.</p>}
        </section>
        <section className="panel">
          <h2>Performance alerts</h2>
          {found.map((a) => <div key={a.title} className="alert"><strong>{a.title}</strong><br />{a.detail}</div>)}
          {!found.length && <p className="muted">{previous ? 'No rule was triggered this month.' : 'Alerts need the month before this one.'}</p>}
          <p className="muted">Alerts are fixed rules applied to the figures shown. They are not AI.</p>
        </section>
        <section className="panel">
          <h2>Recent imports</h2>
          {imports.map((b) => <p key={b.id} className="row"><span>{b.file_name}</span><span className="muted">{b.records} records · {b.status} · {b.created}</span></p>)}
          {!imports.length && <p className="muted">Nothing imported yet. InnSight is not connected to any property management system.</p>}
          <p style={{ marginTop: '1rem' }}><Link className="i-button" href="/insight/imports">Import a file</Link></p>
        </section>
      </div>
    </>
  );
}
