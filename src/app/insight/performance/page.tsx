import { availableRoomNights } from '../../../modules/insight/metrics';
import { loadInsight } from '../load';
import { Head, KpiCards, metricsFor, money, monthName, percent } from '../parts';

export default async function Performance() {
  const { config, periods, current, previous } = await loadInsight();
  return (
    <>
      <Head title="Hotel Performance" note="Occupancy, ADR and RevPAR by month" />
      <KpiCards config={config} current={current} previous={previous} />
      <section className="panel wide">
        <table>
          <thead><tr><th>Month</th><th>Available room nights</th><th>Occupied</th><th>Occupancy</th><th>ADR</th><th>RevPAR</th></tr></thead>
          <tbody>
            {[...periods].reverse().map((p) => {
              const m = metricsFor(config, p);
              return (
                <tr key={p.month}><td>{monthName(p.month, true)}</td><td>{availableRoomNights(config, p.days).toLocaleString('en-US')}</td>
                  <td>{p.occupiedRoomNights.toLocaleString('en-US')}</td><td>{percent(m.occupancy)}</td><td>{money(m.adrCents)}</td><td>{money(m.revparCents)}</td></tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="muted wide">Occupancy = occupied room nights / available room nights × 100. ADR = room revenue / occupied room nights. RevPAR = room revenue / available room nights. Available room nights = (rooms − unavailable) × days.</p>
    </>
  );
}
