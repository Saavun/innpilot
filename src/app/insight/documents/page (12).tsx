import { loadInsight } from '../load';
import { Head } from '../parts';

export default async function Documents() {
  await loadInsight();
  return (
    <>
      <Head title="Financial Documents" note="Utility bills, invoices and commission statements" sample={false} />
      <section className="panel">
        <h2>No documents</h2>
        <p className="muted">Uploading is not built yet. It needs private file storage and access rules, which come after the data model is agreed.</p>
      </section>
    </>
  );
}
