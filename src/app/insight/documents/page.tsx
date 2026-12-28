import { listDocuments } from '../../../modules/insight/store';
import { loadInsight } from '../load';
import { addDocumentAction, removeDocumentAction } from '../actions';
import { Head } from '../parts';

export default async function Documents({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { db, actor } = await loadInsight();
  const documents = await listDocuments(db, actor);
  const { error } = await searchParams;
  return (
    <>
      <Head title="Financial Documents" note="Utility bills, invoices and commission statements" />
      {error && <p role="alert" className="alert">{error}</p>}
      <form action={addDocumentAction} className="panel">
        <label>PDF, PNG, JPG, CSV or XLSX, up to 5 MB<input className="i-input" type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx" required /></label>
        <button className="i-button">Store document</button>
        <p className="muted" style={{ marginTop: '.8rem' }}>Documents are stored for reference. InnSight does not read figures from them.</p>
      </form>
      <section className="panel wide">
        {!documents.length && <p className="muted">No documents yet.</p>}
        {documents.length > 0 && (
          <table>
            <thead><tr><th>Document</th><th>Size</th><th>Added</th><th></th></tr></thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id}>
                  <td><a className="link" href={`/insight/documents/${d.id}`}>{d.file_name}</a></td>
                  <td>{Math.max(1, Math.round(d.byte_size / 1024))} KB</td>
                  <td>{d.created}</td>
                  <td><details><summary>Remove</summary><form action={removeDocumentAction}><input type="hidden" name="id" value={d.id} /><button className="link">Yes, remove it</button></form></details></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
