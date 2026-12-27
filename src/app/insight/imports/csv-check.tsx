'use client';
import { useState } from 'react';
import { formatCents } from '../../../lib/money';
import { parseDailyCsv } from '../../../modules/insight/metrics';

const TEMPLATE = 'data:text/csv;charset=utf-8,' + encodeURIComponent('business_date,rooms_sold,room_revenue\n');

export function CsvCheck() {
  const [result, setResult] = useState<(ReturnType<typeof parseDailyCsv> & { file: string }) | null>(null);
  async function choose(file?: File) {
    if (!file) return setResult(null);
    if (file.size > 1_000_000) return setResult({ file: file.name, rows: [], errors: ['Use a file under 1 MB.'] });
    setResult({ file: file.name, ...parseDailyCsv(await file.text()) });
  }
  return (
    <>
      <section className="panel">
        <h2>CSV check</h2>
        <p className="muted">Columns: business_date (YYYY-MM-DD), rooms_sold, room_revenue. <a href={TEMPLATE} download="innsight-daily-template.csv" style={{ textDecoration: 'underline' }}>Download the template</a>.</p>
        <p className="muted">This is our own template. Innsoft PMS export columns still need to be mapped from a real export file. Your file is read in the browser and is not uploaded or saved.</p>
        <label style={{ display: 'block', marginTop: '1rem', fontSize: '.85rem' }}>Choose a CSV file
          <input className="i-input" type="file" accept=".csv,text/csv" onChange={(e) => choose(e.target.files?.[0])} />
        </label>
      </section>
      {result && (
        <section className="panel wide" aria-live="polite">
          <h2>{result.file}: {result.rows.length} valid days, {result.errors.length} problems</h2>
          {result.errors.slice(0, 10).map((e) => <p key={e} className="alert">{e}</p>)}
          {result.rows.length > 0 && (
            <>
              <p className="muted">Rooms sold {result.rows.reduce((a, r) => a + r.sold, 0).toLocaleString('en-US')}, room revenue {formatCents(result.rows.reduce((a, r) => a + r.revenueCents, 0))}. Preview only.</p>
              <table>
                <thead><tr><th>Date</th><th>Rooms sold</th><th>Room revenue</th></tr></thead>
                <tbody>{result.rows.slice(0, 10).map((r) => <tr key={r.date}><td>{r.date}</td><td>{r.sold}</td><td>{formatCents(r.revenueCents)}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </section>
      )}
    </>
  );
}
