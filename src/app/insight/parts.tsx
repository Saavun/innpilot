import { formatCents } from '../../lib/money';
import { change, complete, periodKpis, signed, totalExpenses, type Period } from '../../modules/insight/metrics';

export const money = (cents: number | null) => (cents === null ? 'n/a' : formatCents(cents));
export const whole = (cents: number) => formatCents(cents).replace(/\.\d\d$/, '');
export const percent = (value: number | null) => (value === null ? 'n/a' : `${value.toFixed(1)}%`);
export const monthName = (month: string, year = false) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', year: year ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

export function Head({ title, note, source }: { title: string; note: string; source?: 'sample' | 'imported' }) {
  return (
    <header className="i-head">
      <div>
        <p className="eyebrow">// {note}</p>
        <h1>{title}</h1>
      </div>
      {source && <span className="badge">{source === 'sample' ? 'Sample data, not real hotel results' : 'Your imported data'}</span>}
    </header>
  );
}

export function KpiCards({ current, previous, lastYear }: { current: Period; previous?: Period; lastYear?: Period }) {
  const values = (p: Period) => {
    const k = periodKpis(p);
    // A revenue total from part of a month cannot be compared with a whole one.
    return [p.days && complete(p) ? p.roomRevenueCents : null, k.occupancy, k.adrCents, k.revparCents];
  };
  const now = periodKpis(current), mine = values(current);
  const shown = [current.days ? whole(current.roomRevenueCents) : 'n/a', percent(now.occupancy), money(now.adrCents), money(now.revparCents)];
  const compare = (other: Period | undefined, i: number, label: string) => {
    const a = mine[i], b = other ? values(other)[i] : null;
    const moved = a === null || b === null ? null : change(a, b);
    return moved === null ? null : <small><span className={moved < 0 ? 'down' : 'up'}>{signed(moved)}</span> vs {label}</small>;
  };
  return (
    <dl className="kpis">
      {['Room revenue', 'Occupancy', 'ADR', 'RevPAR'].map((label, i) => (
        <div key={label} className="kpi">
          <dt>{label}</dt>
          <dd>{shown[i]}</dd>
          {compare(previous, i, previous ? monthName(previous.month) : '')}
          {compare(lastYear, i, lastYear ? monthName(lastYear.month, true) : '')}
        </div>
      ))}
    </dl>
  );
}

export const Partial = ({ period }: { period: Period }) => (
  <p className="alert" style={{ marginTop: '1rem' }}>
    {monthName(period.month, true)} has room figures for {period.days} of {period.daysInMonth} days. Rates use those days only; revenue totals are not compared.
  </p>
);

export function RevenueChart({ periods }: { periods: Period[] }) {
  if (!periods.length) return <p className="muted">No room figures imported yet.</p>;
  const peak = Math.max(...periods.map((p) => p.roomRevenueCents), 100);
  const step = 10 ** Math.floor(Math.log10(peak));
  const max = Math.ceil(peak / (step / 2)) * (step / 2);
  const x = (i: number) => (periods.length === 1 ? 317 : 52 + i * (530 / (periods.length - 1)));
  const y = (cents: number) => 262 - (cents / max) * 242;
  const points = periods.map((p, i) => `${x(i)},${y(p.roomRevenueCents)}`).join(' ');
  const last = periods.length - 1;
  return (
    <svg className="chart" viewBox="0 0 600 290" width="100%" role="img"
      aria-label={`Monthly room revenue, ${periods.map((p) => `${monthName(p.month, true)} ${whole(p.roomRevenueCents)}`).join(', ')}`}>
      <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2f5d50" stopOpacity=".18" /><stop offset="1" stopColor="#2f5d50" stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((f) => (
        <g key={f}><line x1="44" x2="590" y1={y(max * f)} y2={y(max * f)} /><text x="0" y={y(max * f) + 4}>{max >= 200_000 ? `$${Math.round((max * f) / 100_000)}k` : `$${Math.round((max * f) / 100)}`}</text></g>
      ))}
      <polygon points={`${x(0)},262 ${points} ${x(last)},262`} fill="url(#fill)" />
      <polyline points={points} />
      <circle cx={x(last)} cy={y(periods[last].roomRevenueCents)} r="4.5" />
      {periods.map((p, i) => <text key={p.month} x={x(i)} y="284" textAnchor="middle">{monthName(p.month)}</text>)}
    </svg>
  );
}

const SHADES = ['#2f5d50', '#5c8676', '#8a6f4d', '#bda580', '#cfd8d3', '#3f4f66', '#7d8aa0', '#a9b8ae'];

export function ExpenseBreakdown({ period }: { period: Period }) {
  const total = totalExpenses(period);
  const items = Object.entries(period.expensesCents);
  return (
    <>
      <p className="figure">{whole(total)}</p>
      <div className="stack" aria-hidden="true">{items.map(([name, cents], i) => <i key={name} style={{ flexGrow: Math.max(cents, 0), background: SHADES[i % SHADES.length] }} />)}</div>
      <ul className="legend">
        {items.map(([name, cents], i) => (
          <li key={name}><span><b style={{ background: SHADES[i % SHADES.length] }} />{name}</span><span>{whole(cents)}</span><em>{percent((cents / total) * 100)}</em></li>
        ))}
      </ul>
      <p className="muted">Selected expenses only. This is not total operating cost or profit.</p>
    </>
  );
}
