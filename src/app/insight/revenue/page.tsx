import { change, complete, monthBefore, signed, type Period } from '../../../modules/insight/metrics';
import { loadInsight } from '../load';
import { Head, monthName, RevenueChart, whole } from '../parts';

export default async function Revenue() {
  const { source, roomPeriods } = await loadInsight();
  const versus = (p: Period, back: number) => {
    const other = roomPeriods.find((o) => o.month === monthBefore(p.month, back));
    const c = other && complete(p) && complete(other) ? change(p.roomRevenueCents, other.roomRevenueCents) : null;
    return c === null ? '' : signed(c);
  };
  return (
    <>
      <Head title="Revenue Analytics" source={source} note="Room revenue only, before taxes" />
      <section className="panel"><h2>Monthly room revenue</h2><RevenueChart periods={roomPeriods.slice(-12)} /></section>
      <section className="panel wide">
        <table>
          <thead><tr><th>Month</th><th>Room revenue</th><th>vs month before</th><th>vs year before</th></tr></thead>
          <tbody>
            {[...roomPeriods].reverse().map((p) => (
              <tr key={p.month}><td>{monthName(p.month, true)}{complete(p) ? '' : ` (${p.days} days)`}</td><td>{whole(p.roomRevenueCents)}</td><td>{versus(p, 1)}</td><td>{versus(p, 12)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
