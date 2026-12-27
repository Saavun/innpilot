import { totalExpenses } from '../../../modules/insight/metrics';
import { loadInsight } from '../load';
import { ExpenseBreakdown, Head, money, monthName, percent, whole } from '../parts';

export default async function Expenses() {
  const { periods, current } = await loadInsight();
  return (
    <>
      <Head title="Expense Analysis" note="Five selected categories. Not a profit and loss statement." />
      <section className="panel"><h2>{monthName(current.month, true)}</h2><ExpenseBreakdown period={current} /></section>
      <section className="panel wide">
        <table>
          <thead><tr><th>Month</th><th>Selected expenses</th><th>Per occupied room night</th><th>Payroll as % of room revenue</th></tr></thead>
          <tbody>
            {[...periods].reverse().map((p) => (
              <tr key={p.month}><td>{monthName(p.month, true)}</td><td>{whole(totalExpenses(p))}</td>
                <td>{money(Math.round(totalExpenses(p) / p.occupiedRoomNights))}</td><td>{percent((p.expensesCents.Payroll / p.roomRevenueCents) * 100)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
