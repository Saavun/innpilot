import { periodKpis } from '../../../modules/insight/metrics';
import { loadInsight } from '../load';
import { Head, KpiCards, money, monthName, Partial, percent } from '../parts';

export default async function Performance() {
  const { source, roomPeriods, current, previous, lastYear, partial } = await loadInsight();
  return (
    <>
      <Head title="Hotel Performance" source={source} note="Occupancy, ADR and RevPAR by month" />
      <KpiCards current={current} previous={previous} lastYear={lastYear} />
      {partial && <Partial period={current} />}
      <p className="wide"><a className="i-button" href="/insight/export" download>Export monthly CSV</a></p>
      <section className="panel wide">
        <table>
          <thead><tr><th>Month</th><th>Days with data</th><th>Available room nights</th><th>Occupied</th><th>Occupancy</th><th>ADR</th><th>RevPAR</th></tr></thead>
          <tbody>
            {[...roomPeriods].reverse().map((p) => {
              const k = periodKpis(p);
              return (
                <tr key={p.month}><td>{monthName(p.month, true)}</td><td>{p.days} of {p.daysInMonth}</td><td>{p.availableRoomNights.toLocaleString('en-US')}</td>
                  <td>{p.occupiedRoomNights.toLocaleString('en-US')}</td><td>{percent(k.occupancy)}</td><td>{money(k.adrCents)}</td><td>{money(k.revparCents)}</td></tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="muted wide">Occupancy = occupied room nights / available room nights × 100. ADR = room revenue / occupied room nights. RevPAR = room revenue / available room nights. Available room nights = rooms for sale on each day that has data.</p>
    </>
  );
}
