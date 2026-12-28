import { totalExpenses } from '../../../modules/insight/metrics';
import { loadInsight } from '../load';
import { ExpenseBreakdown, Head, money, monthName, percent, whole } from '../parts';

export default async function Expenses() {
  const { source, costPeriods } = await loadInsight();
  const latest = costPeriods.at(-1);
  return (
    <>
      <Head title="Expense Analysis" source={source} note="Imported categories only. Not a profit and loss statement." />
      {!latest && <section className="panel"><p className="muted">No expenses imported yet. Upload an expense file under Data Imports.</p></section>}
      {latest && (
        <>
          <section className="panel"><h2>{monthName(latest.month, true)}</h2><ExpenseBreakdown period={latest} /></section>
          <section className="panel wide">
            <table>
              <thead><tr><th>Month</th><th>Selected expenses</th><th>Per occupied room night</th><th>Payroll as % of room revenue</th></tr></thead>
              <tbody>
                {[...costPeriods].reverse().map((p) => {
                  // Ratios need a full month of room figures to line up with a month of costs.
                  const whole_ = p.days === p.daysInMonth;
                  const payroll = Object.entries(p.expensesCents).find(([name]) => /^(payroll|wages|salaries)$/i.test(name))?.[1];
                  return (
                    <tr key={p.month}><td>{monthName(p.month, true)}</td><td>{whole(totalExpenses(p))}</td>
                      <td>{money(whole_ && p.occupiedRoomNights ? Math.round(totalExpenses(p) / p.occupiedRoomNights) : null)}</td>
                      <td>{percent(whole_ && payroll !== undefined && p.roomRevenueCents ? (payroll / p.roomRevenueCents) * 100 : null)}</td></tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
