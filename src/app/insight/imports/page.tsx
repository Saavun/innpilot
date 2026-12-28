import { listBatches, reviewDraft } from '../../../modules/insight/store';
import { FIELDS } from '../../../modules/insight/tables';
import { userMessage } from '../../../lib/web';
import { formatCents } from '../../../lib/money';
import { loadInsight } from '../load';
import { approveImportAction, discardImportAction, reverseImportAction, uploadImportAction } from '../actions';
import { Head } from '../parts';

const template = (header: string) => 'data:text/csv;charset=utf-8,' + encodeURIComponent(`${header}\n`);
const KINDS = { room_stats: 'Daily room figures', expenses: 'Expenses' };

export default async function Imports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { db, actor } = await loadInsight();
  const query = await searchParams;
  let error = query.error;
  let review: Awaited<ReturnType<typeof reviewDraft>> | undefined;
  if (query.batch) {
    const chosen = Object.fromEntries(['date', 'sold', 'revenue', 'category', 'amount'].filter((k) => query[k] !== undefined).map((k) => [k, Number(query[k])]));
    try { review = await reviewDraft(db, actor, query.batch, Object.keys(chosen).length ? chosen : undefined); } catch (e) { error = userMessage(e); }
  }
  const batches = await listBatches(db, actor);
  const records = review ? review.rooms.length + review.expenses.length : 0;

  return (
    <>
      <Head title="Data Imports" note="Upload, match the columns, check, then approve" />
      {error && <p role="alert" className="alert">{error}</p>}
      {query.imported && <p role="status" className="muted">Imported {Number(query.imported)} records. Every InnSight page now uses them.</p>}

      {!review && (
        <form action={uploadImportAction} className="panel">
          <h2>1. Upload</h2>
          <label>What is in the file?
            <select className="i-input" name="kind">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label>CSV or Excel (.xlsx, first sheet), up to 4 MB<input className="i-input" type="file" name="file" accept=".csv,.xlsx" required /></label>
          <button className="i-button">Upload and review</button>
          <p className="muted" style={{ marginTop: '.8rem' }}>
            Templates: <a className="link" download="innsight-daily-template.csv" href={template('business_date,rooms_sold,room_revenue')}>room figures</a> and{' '}
            <a className="link" download="innsight-expense-template.csv" href={template('month,category,amount')}>expenses</a>. Other column names, such as a PMS export, can be matched in the next step.
          </p>
        </form>
      )}

      {review && (
        <>
          <form className="panel">
            <h2>2. Match the columns in {review.fileName}</h2>
            <input type="hidden" name="batch" value={review.id} />
            <div className="columns">
              {FIELDS[review.kind].map((f) => (
                <label key={f.key}>{f.label}
                  <select className="i-input" name={f.key} defaultValue={String(review!.mapping[f.key])}>
                    <option value="-1">Choose a column</option>
                    {review!.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <button className="i-button">Check again</button>
          </form>

          <section className="panel wide">
            <h2>3. Check: {records} records ready, {review.errors.length} problems</h2>
            {review.errors.slice(0, 10).map((e, i) => <p key={i} className="alert">{e}</p>)}
            {review.replaces > 0 && <p className="alert">{review.replaces} {review.kind === 'room_stats' ? 'dates' : 'category months'} already have figures. Approving replaces them. You can undo it.</p>}
            {records > 0 && (
              <table>
                <thead><tr>{(review.kind === 'room_stats' ? ['Date', 'Rooms sold', 'Room revenue'] : ['Month', 'Category', 'Amount']).map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {review.kind === 'room_stats'
                    ? review.rooms.slice(0, 10).map((r) => <tr key={r.date}><td>{r.date}</td><td>{r.sold}</td><td>{formatCents(r.revenueCents)}</td></tr>)
                    : review.expenses.slice(0, 10).map((r, i) => <tr key={i}><td>{r.month.slice(0, 7)}</td><td>{r.category}</td><td>{formatCents(r.amountCents)}</td></tr>)}
                </tbody>
              </table>
            )}
            {records > 10 && <p className="muted">Showing the first 10.</p>}
          </section>

          <div className="actions">
            <form action={approveImportAction}>
              <input type="hidden" name="id" value={review.id} />
              {Object.entries(review.mapping).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <button className="i-button" disabled={review.errors.length > 0 || records === 0}>Approve import</button>
            </form>
            <form action={discardImportAction}><input type="hidden" name="id" value={review.id} /><button className="link">Discard</button></form>
          </div>
        </>
      )}

      <section className="panel wide">
        <h2>History</h2>
        {!batches.length && <p className="muted">No imports yet.</p>}
        {batches.length > 0 && (
          <table>
            <thead><tr><th>File</th><th>Type</th><th>Records</th><th>Added</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td>{b.file_name}</td><td>{KINDS[b.kind]}</td><td>{b.records}</td><td>{b.created}</td><td>{b.status}</td>
                  <td>
                    {b.status === 'draft' && <a className="link" href={`/insight/imports?batch=${b.id}`}>Review</a>}
                    {b.status === 'approved' && <details><summary>Undo</summary><form action={reverseImportAction}><input type="hidden" name="id" value={b.id} /><button className="link">Yes, undo it</button></form></details>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
