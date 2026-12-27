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
      <div>
        <p className="eyebrow">// {note}</p>
        <h1>{title}</h1>
      </div>
      {sample && <span className="badge">Sample data, not real hotel results</span>}
    </header>
  );
}

export function metricsFor(config: HotelConfig, p: Period) {
  return kpis(p.occupiedRoomNights, p.roomRevenueCents, availableRoomNights(config, p.days));
}

export function KpiCards({ config, current, previous }: { config: HotelConfig; current: Period; previous: Period }) {
  const now = metricsFor(config, current), before = metricsFor(config, previous);
  const cards: [string, string, number | null, number | null][] = [
    ['Room revenue', whole(current.roomRevenueCents), current.roomRevenueCents, previous.roomRevenueCents],
    ['Occupancy', percent(now.occupancy), now.occupancy, before.occupancy],
    ['ADR', money(now.adrCents), now.adrCents, before.adrCents],
    ['RevPAR', money(now.revparCents), now.revparCents, before.revparCents],
  ];
  return (
    <dl className="kpis">
      {cards.map(([label, value, a, b]) => {
        const moved = a === null || b === null ? null : change(a, b);
        return (
          <div key={label} className="kpi">
            <dt>{label}</dt>
            <dd>{value}</dd>
            {moved !== null && <small><span className={moved < 0 ? 'down' : 'up'}>{signed(moved)}</span> vs {monthName(previous.month)}</small>}
          </div>
        );
      })}
    </dl>
  );
}

export function RevenueChart({ periods }: { periods: Period[] }) {
  const max = Math.ceil(Math.max(...periods.map((p) => p.roomRevenueCents)) / 5_000_000) * 5_000_000;
  const x = (i: number) => 52 + i * (530 / (periods.length - 1));
  const y = (cents: number) => 262 - (cents / max) * 242;
  const points = periods.map((p, i) => `${x(i)},${y(p.roomRevenueCents)}`).join(' ');
  const last = periods.length - 1;
  return (
    <svg className="chart" viewBox="0 0 600 290" width="100%" role="img"
      aria-label={`Monthly room revenue, ${periods.map((p) => `${monthName(p.month, true)} ${whole(p.roomRevenueCents)}`).join(', ')}`}>
      <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2f5d50" stopOpacity=".18" /><stop offset="1" stopColor="#2f5d50" stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((f) => (
        <g key={f}><line x1="44" x2="590" y1={y(max * f)} y2={y(max * f)} /><text x="0" y={y(max * f) + 4}>${Math.round((max * f) / 100_000)}k</text></g>
      ))}
      <polygon points={`${x(0)},262 ${points} ${x(last)},262`} fill="url(#fill)" />
      <polyline points={points} />
      <circle cx={x(last)} cy={y(periods[last].roomRevenueCents)} r="4.5" />
      {periods.map((p, i) => <text key={p.month} x={x(i)} y="284" textAnchor="middle">{monthName(p.month)}</text>)}
    </svg>
  );
}

const SHADES = ['#2f5d50', '#5c8676', '#8a6f4d', '#bda580', '#cfd8d3'];

export function ExpenseBreakdown({ period }: { period: Period }) {
  const total = totalExpenses(period);
  const items = Object.entries(period.expensesCents);
  return (
    <>
      <p className="figure">{whole(total)}</p>
      <div className="stack" aria-hidden="true">{items.map(([name, cents], i) => <i key={name} style={{ flexGrow: cents, background: SHADES[i % SHADES.length] }} />)}</div>
      <ul className="legend">
        {items.map(([name, cents], i) => (
          <li key={name}><span><b style={{ background: SHADES[i % SHADES.length] }} />{name}</span><span>{whole(cents)}</span><em>{percent((cents / total) * 100)}</em></li>
        ))}
      </ul>
      <p className="muted">Selected expenses only. This is not total operating cost or profit.</p>
    </>
  );
}
