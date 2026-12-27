import { change, signed } from '../../../modules/insight/metrics';
import { loadInsight } from '../load';
import { Head, monthName, RevenueChart, whole } from '../parts';

export default async function Revenue() {
  const { periods } = await loadInsight();
  return (
    <>
      <Head title="Revenue Analytics" note="Room revenue only, before taxes" />
      <section className="panel"><h2>Monthly room revenue</h2><RevenueChart periods={periods} /></section>
      <section className="panel wide">
        <table>
          <thead><tr><th>Month</th><th>Room revenue</th><th>Change</th></tr></thead>
          <tbody>
            {periods.map((p, i) => {
              const c = i ? change(p.roomRevenueCents, periods[i - 1].roomRevenueCents) : null;
              return <tr key={p.month}><td>{monthName(p.month, true)}</td><td>{whole(p.roomRevenueCents)}</td><td>{c === null ? '' : signed(c)}</td></tr>;
            }).reverse()}
          </tbody>
        </table>
      </section>
    </>
  );
}
