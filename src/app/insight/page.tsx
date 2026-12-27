import Link from 'next/link';
import { alerts } from '../../modules/insight/metrics';
import { loadInsight } from './load';
import { ExpenseBreakdown, Head, KpiCards, monthName, RevenueChart } from './parts';

export default async function Overview() {
  const { config, periods, current, previous } = await loadInsight();
  const found = alerts(config, previous, current);
  return (
    <>
      <Head title="Overview" note={`${config.name} · ${monthName(current.month, true)} · ${config.rooms} rooms, ${config.unavailable} unavailable`} />
      <KpiCards config={config} current={current} previous={previous} />
      <div className="grid2 lead">
        <section className="panel"><h2>Room revenue, last 12 months</h2><RevenueChart periods={periods} /></section>
        <section className="panel"><h2>Expense breakdown, {monthName(current.month)}</h2><ExpenseBreakdown period={current} /></section>
        <section className="panel">
          <h2>Performance alerts</h2>
          {found.map((a) => <div key={a.title} className="alert"><strong>{a.title}</strong><br />{a.detail}</div>)}
          {!found.length && <p className="muted">No rule was triggered this month.</p>}
          <p className="muted">Alerts are fixed rules applied to the figures shown. They are not AI.</p>
        </section>
        <section className="panel">
          <h2>Recent imports</h2>
          <p className="muted">Nothing imported yet. InnSight is not connected to any property management system.</p>
          <p style={{ marginTop: '1rem' }}><Link className="i-button" href="/insight/imports">Check a CSV file</Link></p>
        </section>
      </div>
    </>
  );
}
