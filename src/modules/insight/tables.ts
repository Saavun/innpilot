// Turns an uploaded CSV or Excel file into records. Pure: no database.
import readXlsx from 'read-excel-file/node';

export type Kind = 'room_stats' | 'expenses';
export interface Table { headers: string[]; rows: string[][] }
export type Mapping = Record<string, number>;
export interface RoomRecord { date: string; sold: number; revenueCents: number }
export interface ExpenseRecord { month: string; category: string; amountCents: number }

export const MAX_BYTES = 4_000_000;
const MAX_ROWS = 5000;

export const FIELDS: Record<Kind, { key: string; label: string; guesses: RegExp }[]> = {
  room_stats: [
    { key: 'date', label: 'Business date', guesses: /date|day/i },
    { key: 'sold', label: 'Rooms sold', guesses: /sold|occupied|occ.*rooms|rooms.*occ/i },
    { key: 'revenue', label: 'Room revenue', guesses: /room.*rev|revenue|room.*charge/i },
  ],
  expenses: [
    { key: 'date', label: 'Date or month', guesses: /date|month|period/i },
    { key: 'category', label: 'Category', guesses: /categor|account|department|type/i },
    { key: 'amount', label: 'Amount', guesses: /amount|total|cost|expense/i },
  ],
};

/** RFC 4180 CSV: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const cellText = (value: unknown) =>
  value === null || value === undefined ? '' : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();

export async function readTable(fileName: string, bytes: Buffer): Promise<Table> {
  if (!bytes.length) throw new Error('The file is empty.');
  if (bytes.length > MAX_BYTES) throw new Error('Use a file under 4 MB.');
  let grid: unknown[][];
  if (/\.xlsx$/i.test(fileName)) {
    try {
      const result: any = await readXlsx(bytes);
      grid = Array.isArray(result[0]) ? result : result[0].data; // first sheet only
    } catch {
      throw new Error('That Excel file could not be read. Save it as .xlsx or CSV and try again.');
    }
  } else if (/\.csv$/i.test(fileName)) grid = parseCsv(bytes.toString('utf8'));
  else throw new Error('Upload a .csv or .xlsx file.');
  const [headers, ...rows] = grid.map((r) => r.map(cellText)).filter((r) => r.some(Boolean));
  if (!headers || !rows.length) throw new Error('The file needs a header row and at least one row of data.');
  if (rows.length > MAX_ROWS) throw new Error(`Use at most ${MAX_ROWS} rows per file.`);
  return { headers, rows };
}

export function suggestMapping(kind: Kind, headers: string[]): Mapping {
  const taken = new Set<number>();
  return Object.fromEntries(FIELDS[kind].map((field) => {
    const i = headers.findIndex((h, n) => !taken.has(n) && field.guesses.test(h));
    if (i >= 0) taken.add(i);
    return [field.key, i];
  }));
}

/** Accepts 2027-03-09 or the US form 3/9/2027. Months may be 2027-03. */
export function toDate(value: string, allowMonth = false): string | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value), y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value))) [y, mo, d] = [+m[3], +m[1], +m[2]];
  else if (allowMonth && (m = /^(\d{4})-(\d{1,2})$/.exec(value))) [y, mo, d] = [+m[1], +m[2], 1];
  else return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && y <= 2100 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** "$1,234.50" and "(12.00)" (a credit) become integer cents. */
export function toCents(value: string): number | null {
  const credit = /^\(.*\)$/.test(value) || value.startsWith('-');
  const digits = value.replace(/^[-(]|\)$/g, '').replace(/^\$/, '');
  if (!/^(\d{1,3}(,\d{3}){0,3}|\d{1,10})(\.\d+)?$/.test(digits)) return null;
  const [whole, fraction = ''] = digits.replace(/,/g, '').split('.');
  if (/[1-9]/.test(fraction.slice(2))) {
    // Excel stores 0.1 + 0.2 style noise; accept it only when it rounds cleanly.
    const scaled = Number(`0.${fraction}`) * 100;
    if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return null;
    return (credit ? -1 : 1) * (Number(whole) * 100 + Math.round(scaled));
  }
  const cents = Number(whole) * 100 + Number(fraction.slice(0, 2).padEnd(2, '0'));
  return credit && cents ? -cents : cents;
}

export function normalize(kind: Kind, table: Table, mapping: Mapping) {
  const rooms: RoomRecord[] = [], expenses: ExpenseRecord[] = [], errors: string[] = [];
  const columns = FIELDS[kind].map((f) => mapping[f.key]);
  if (columns.some((c) => !Number.isInteger(c) || c < 0 || c >= table.headers.length) || new Set(columns).size !== columns.length) {
    return { rooms, expenses, errors: ['Choose a different column for each field.'] };
  }
  const seen = new Set<string>();
  table.rows.forEach((row, i) => {
    const at = (key: string) => row[mapping[key]] ?? '';
    const fail = (why: string) => errors.push(`Row ${i + 2}: ${why}`);
    const date = toDate(at('date'), kind === 'expenses');
    if (!date) return fail(`"${at('date').slice(0, 30)}" is not a date.`);
    if (kind === 'room_stats') {
      const sold = at('sold'), revenueCents = toCents(at('revenue'));
      if (!/^\d{1,5}$/.test(sold)) return fail('rooms sold must be a whole number.');
      if (revenueCents === null || revenueCents < 0) return fail('room revenue must be an amount of zero or more.');
      if (seen.has(date)) return fail(`${date} appears twice.`);
      seen.add(date);
      rooms.push({ date, sold: Number(sold), revenueCents });
    } else {
      const category = at('category').replace(/\s+/g, ' ').slice(0, 60), amountCents = toCents(at('amount'));
      if (!category) return fail('category is empty.');
      if (amountCents === null) return fail('amount is not a number.');
      expenses.push({ month: `${date.slice(0, 7)}-01`, category, amountCents });
    }
  });
  return { rooms, expenses, errors };
}
