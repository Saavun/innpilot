import { formatCents } from '../../lib/money';
import { availableRoomNights, change, kpis, signed, totalExpenses, type HotelConfig, type Period } from '../../modules/insight/metrics';

export const money = (cents: number | null) => (cents === null ? 'n/a' : formatCents(cents));
export const whole = (cents: number) => formatCents(cents).replace(/\.\d\d$/, '');
export const percent = (value: number | null) => (value === null ? 'n/a' : `${value.toFixed(1)}%`);
export const monthName = (month: string, year = false) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

export function Head({ title, note, sample = true }: { title: string; note: string; sample?: boolean }) {
  return (
    <header className="i-head">
      <div><h1>{title}</h1><p>{note}</p></div>
      {sample && <span className="badge">Sample data, not real hotel results</span>}
    </header>
  );
}

export function metricsFor(config: HotelConfig, p: Period) {
  return kpis(p.occupiedRoomNights, p.roomRevenueCents, availableRoomNights(config, p.days));
}

export function KpiCards({ config, current, previous }: { config: HotelConfig; current: Period; previous: Period }) {
  const now = metricsFor(config, current), before = metricsFor(config, previous);
  const delta = (a: number | null, b: number | null) => {
    const c = a === null || b === null ? null : change(a, b);
    return c === null ? '' : `${signed(c)} vs ${monthName(previous.month)}`;
  };
  const cards = [
    ['Room revenue', whole(current.roomRevenueCents), delta(current.roomRevenueCents, previous.roomRevenueCents)],
    ['Occupancy', percent(now.occupancy), delta(now.occupancy, before.occupancy)],
    ['ADR', money(now.adrCents), delta(now.adrCents, before.adrCents)],
    ['RevPAR', money(now.revparCents), delta(now.revparCents, before.revparCents)],
  ];
  return (
    <dl className="grid4">
      {cards.map(([label, value, note]) => (
        <div key={label} className="panel kpi"><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>
      ))}
    </dl>
  );
}

export function RevenueChart({ periods }: { periods: Period[] }) {
  const max = Math.max(...periods.map((p) => p.roomRevenueCents));
  return (
    <svg className="bars" viewBox="0 0 600 230" width="100%" role="img"
      aria-label={`Monthly room revenue, ${periods.map((p) => `${monthName(p.month, true)} ${whole(p.roomRevenueCents)}`).join(', ')}`}>
      {[0.5, 1].map((f) => (
        <g key={f}><line x1="44" x2="600" y1={200 - 180 * f} y2={200 - 180 * f} stroke="#e4e7ec" /><text x="0" y={204 - 180 * f}>${Math.round((max * f) / 100_000)}k</text></g>
      ))}
      {periods.map((p, i) => {
        const height = (p.roomRevenueCents / max) * 180;
        const x = 50 + i * (550 / periods.length);
        return (
          <g key={p.month}>
            <rect className={i === periods.length - 1 ? '' : 'past'} x={x} y={200 - height} width={550 / periods.length - 10} height={height} rx="3" />
            <text x={x + (550 / periods.length - 10) / 2} y="220" textAnchor="middle">{monthName(p.month)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function ExpenseBreakdown({ period }: { period: Period }) {
  const total = totalExpenses(period);
  return (
    <>
      {Object.entries(period.expensesCents).map(([name, cents]) => (
        <div key={name}>
          <p className="row"><span>{name}</span><span>{whole(cents)} · {percent((cents / total) * 100)}</span></p>
          <div className="meter"><i style={{ width: `${(cents / total) * 100}%` }} /></div>
        </div>
      ))}
      <p className="muted">Selected expenses: {whole(total)}. This is not total operating cost or profit.</p>
    </>
  );
}
