import { loadInsight } from '../load';
import { Head } from '../parts';
import { CsvCheck } from './csv-check';

export default async function Imports() {
  await loadInsight();
  return (
    <>
      <Head title="Data Imports" note="Check a daily room report before importing is built" sample={false} />
      <CsvCheck />
    </>
  );
}
