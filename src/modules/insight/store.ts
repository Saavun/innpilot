import { createHash } from 'node:crypto';
import type { Db, Tx } from '../../lib/db';
import { AppError, asActor, type Actor } from '../../lib/context';
import { hotelConfig } from './config';
import { daysInMonth, type HotelConfig, type Period } from './metrics';
import { DEFAULT_CONFIG, samplePeriods } from './sample';
import { normalize, readTable, suggestMapping, type Kind, type Mapping, type Table } from './tables';

const audit = (tx: Tx, a: Actor, action: string, type: string, id: string) =>
  tx.query(`INSERT INTO audit_logs (organization_id, property_id, user_id, action, entity_type, entity_id) VALUES ($1,$2,$3,$4,$5,$6)`,
    [a.organizationId, a.propertyId, a.userId, action, type, id]);

interface Capacity { from: string; rooms: number; unavailable: number }
const capacities = (tx: Tx, a: Actor) => tx.query<Capacity & Record<string, any>>(
  `SELECT effective_from::text AS "from", rooms, unavailable FROM room_capacity WHERE property_id = $1 ORDER BY effective_from`, [a.propertyId]);
const capacityOn = (list: Capacity[], date: string) => [...list].reverse().find((c) => c.from <= date) ?? list[0];

// The newest approved batch wins: per date for room figures, per category and month for expenses.
const ACTIVE_ROOMS = `
  SELECT DISTINCT ON (s.business_date) s.business_date::text AS date, s.rooms_sold AS sold, s.room_revenue_cents::float8 AS revenue
    FROM daily_room_stats s JOIN import_batches b ON b.id = s.batch_id AND b.status = 'approved'
   WHERE s.property_id = $1 ORDER BY s.business_date, b.approval_order DESC`;
const ACTIVE_EXPENSES = `
  SELECT c.name AS category, to_char(e.period_month, 'YYYY-MM') AS month, sum(e.amount_cents)::float8 AS cents
    FROM expense_entries e
    JOIN import_batches b ON b.id = e.batch_id AND b.status = 'approved'
    JOIN expense_categories c ON c.id = e.category_id
   WHERE e.property_id = $1 AND b.approval_order = (
         SELECT max(b2.approval_order) FROM expense_entries e2 JOIN import_batches b2 ON b2.id = e2.batch_id AND b2.status = 'approved'
          WHERE e2.property_id = e.property_id AND e2.category_id = e.category_id AND e2.period_month = e.period_month)
   GROUP BY c.name, e.period_month`;

export interface Dashboard { config: HotelConfig; source: 'sample' | 'imported'; periods: Period[] }

/** Imported data when any batch is approved, otherwise the labelled sample. The two are never mixed. */
export function loadDashboard(db: Db, actor: Actor): Promise<Dashboard> {
  return asActor(db, actor, 'reports.financial', async (tx) => {
    const [property] = await tx.query<{ name: string }>(`SELECT name FROM properties WHERE id = $1`, [actor.propertyId]);
    const list = await capacities(tx, actor);
    const rooms = await tx.query<{ date: string; sold: number; revenue: number }>(ACTIVE_ROOMS, [actor.propertyId]);
    const costs = await tx.query<{ category: string; month: string; cents: number }>(ACTIVE_EXPENSES, [actor.propertyId]);
    const latest = list.at(-1) ?? DEFAULT_CONFIG;
    const config = { name: property.name, rooms: latest.rooms, unavailable: latest.unavailable };
    if (!rooms.length && !costs.length) return { config, source: 'sample', periods: samplePeriods(config) };

    const months = new Map<string, Period>();
    const period = (month: string) => {
      let p = months.get(month);
      if (!p) months.set(month, (p = { month, days: 0, daysInMonth: daysInMonth(month), availableRoomNights: 0, occupiedRoomNights: 0, roomRevenueCents: 0, expensesCents: {} }));
      return p;
    };
    for (const r of rooms) {
      const p = period(r.date.slice(0, 7)), c = capacityOn(list, r.date) ?? DEFAULT_CONFIG;
      p.days += 1;
      p.availableRoomNights += c.rooms - c.unavailable;
      p.occupiedRoomNights += r.sold;
      p.roomRevenueCents += r.revenue;
    }
    for (const e of costs) period(e.month).expensesCents[e.category] = e.cents;
    return { config, source: 'imported', periods: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)) };
  });
}

/** Room counts apply from a date, so changing them does not rewrite earlier months. */
export function saveHotel(db: Db, actor: Actor, input: unknown) {
  const data = hotelConfig.parse(input);
  return asActor(db, actor, 'property.configure', async (tx) => {
    const list = await capacities(tx, actor);
    const from = !list.length ? '2000-01-01' : data.appliesFrom || list.at(-1)!.from;
    await tx.query(`UPDATE properties SET name = $2 WHERE id = $1`, [actor.propertyId, data.name]);
    await tx.query(
      `INSERT INTO room_capacity (organization_id, property_id, effective_from, rooms, unavailable) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (property_id, effective_from) DO UPDATE SET rooms = excluded.rooms, unavailable = excluded.unavailable`,
      [actor.organizationId, actor.propertyId, from, data.rooms, data.unavailable]);
    await audit(tx, actor, 'insight.hotel.save', 'property', actor.propertyId);
  });
}

export const capacityHistory = (db: Db, actor: Actor) => asActor(db, actor, 'reports.financial', (tx) => capacities(tx, actor));

/** Step 1: read the file and keep it as a draft. Nothing reaches the dashboard yet. */
export async function createDraft(db: Db, actor: Actor, kind: Kind, fileName: string, bytes: Buffer) {
  if (kind !== 'room_stats' && kind !== 'expenses') throw new AppError('Choose what the file contains.');
  let table: Table;
  try { table = await readTable(fileName, bytes); } catch (e) { throw new AppError((e as Error).message); }
  const hash = createHash('sha256').update(bytes).digest('hex');
  return asActor(db, actor, 'insight.import', async (tx) => {
    const same = await tx.query(`SELECT 1 FROM import_batches WHERE property_id = $1 AND kind = $2 AND file_hash = $3 AND status = 'approved'`, [actor.propertyId, kind, hash]);
    if (same.length) throw new AppError('This exact file is already imported.');
    const [row] = await tx.query<{ id: string }>(
      `INSERT INTO import_batches (organization_id, property_id, kind, file_name, file_hash, table_data, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [actor.organizationId, actor.propertyId, kind, fileName.slice(0, 200), hash, JSON.stringify(table), actor.userId]);
    return row.id;
  });
}

const uuid = (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AppError('That import was not found.');
  return id;
};

async function draft(tx: Tx, actor: Actor, id: string) {
  const [batch] = await tx.query<{ id: string; kind: Kind; file_name: string; table_data: Table; status: string }>(
    `SELECT id, kind, file_name, table_data, status FROM import_batches WHERE id = $1 AND property_id = $2 FOR UPDATE`, [uuid(id), actor.propertyId]);
  if (!batch || batch.status !== 'draft') throw new AppError('That import is no longer waiting for review.');
  return batch;
}

async function check(tx: Tx, actor: Actor, batch: { kind: Kind; table_data: Table }, mapping: Mapping) {
  const result = normalize(batch.kind, batch.table_data, mapping);
  let replaces = 0;
  if (batch.kind === 'room_stats') {
    const list = await capacities(tx, actor);
    if (!list.length) result.errors.unshift('Save your real room count in Settings first, so occupancy is not worked out from the sample 110 rooms.');
    else for (const r of result.rooms) {
      const c = capacityOn(list, r.date);
      if (r.sold > c.rooms - c.unavailable) result.errors.push(`${r.date}: ${r.sold} rooms sold is more than the ${c.rooms - c.unavailable} available.`);
    }
    const current = new Set((await tx.query<{ date: string }>(ACTIVE_ROOMS, [actor.propertyId])).map((r) => r.date));
    replaces = result.rooms.filter((r) => current.has(r.date)).length;
  } else {
    const current = new Set((await tx.query<{ category: string; month: string }>(ACTIVE_EXPENSES, [actor.propertyId])).map((e) => `${e.category.toLowerCase()}|${e.month}`));
    replaces = new Set(result.expenses.map((e) => `${e.category.toLowerCase()}|${e.month.slice(0, 7)}`).filter((k) => current.has(k))).size;
  }
  return { ...result, replaces };
}

/** Step 2: show what the chosen columns would import, with every problem found. */
export function reviewDraft(db: Db, actor: Actor, id: string, chosen?: Mapping) {
  return asActor(db, actor, 'insight.import', async (tx) => {
    const batch = await draft(tx, actor, id);
    const mapping = chosen ?? suggestMapping(batch.kind, batch.table_data.headers);
    return { id: batch.id, kind: batch.kind, fileName: batch.file_name, headers: batch.table_data.headers, mapping, ...(await check(tx, actor, batch, mapping)) };
  });
}

/** Step 3: write the figures. All rows go in, or none do. */
export function approveDraft(db: Db, actor: Actor, id: string, mapping: Mapping) {
  return asActor(db, actor, 'insight.import', async (tx) => {
    const batch = await draft(tx, actor, id);
    const { rooms, expenses, errors } = await check(tx, actor, batch, mapping);
    if (errors.length) throw new AppError(`Fix the problems first. ${errors[0]}`);
    const keys = [actor.organizationId, actor.propertyId, batch.id];
    if (batch.kind === 'room_stats') {
      await tx.query(
        `INSERT INTO daily_room_stats (organization_id, property_id, batch_id, business_date, rooms_sold, room_revenue_cents)
         SELECT $1, $2, $3, x.date, x.sold, x."revenueCents" FROM jsonb_to_recordset($4::jsonb) AS x(date date, sold int, "revenueCents" bigint)`,
        [...keys, JSON.stringify(rooms)]);
    } else {
      const names = [...new Map([...expenses].reverse().map((e) => [e.category.toLowerCase(), e.category])).values()]; // first spelling wins
      for (const name of names) {
        await tx.query(`INSERT INTO expense_categories (organization_id, property_id, name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [actor.organizationId, actor.propertyId, name]);
      }
      await tx.query(
        `INSERT INTO expense_entries (organization_id, property_id, batch_id, category_id, period_month, amount_cents)
         SELECT $1, $2, $3, c.id, x.month, x."amountCents" FROM jsonb_to_recordset($4::jsonb) AS x(month date, category text, "amountCents" bigint)
           JOIN expense_categories c ON c.property_id = $2 AND lower(c.name) = lower(x.category)`,
        [...keys, JSON.stringify(expenses)]);
    }
    await tx.query(`UPDATE import_batches SET status = 'approved', approved_by = $2, approved_at = now(), approval_order = nextval('import_approval_order'), record_count = $3 WHERE id = $1`,
      [batch.id, actor.userId, rooms.length + expenses.length]);
    await audit(tx, actor, 'insight.import.approve', 'import_batch', batch.id);
    return rooms.length + expenses.length;
  });
}

export function discardDraft(db: Db, actor: Actor, id: string) {
  return asActor(db, actor, 'insight.import', async (tx) => { await draft(tx, actor, id); await tx.query(`DELETE FROM import_batches WHERE id = $1`, [id]); });
}

/** Undo a whole upload. Figures it had replaced come back. */
export function reverseBatch(db: Db, actor: Actor, id: string) {
  return asActor(db, actor, 'insight.import', async (tx) => {
    const rows = await tx.query(`UPDATE import_batches SET status = 'reversed', reversed_at = now() WHERE id = $1 AND property_id = $2 AND status = 'approved' RETURNING id`, [uuid(id), actor.propertyId]);
    if (!rows.length) throw new AppError('Only an approved import can be undone.');
    await audit(tx, actor, 'insight.import.reverse', 'import_batch', id);
  });
}

export interface Batch { id: string; kind: Kind; file_name: string; status: string; records: number; created: string }
export const listBatches = (db: Db, actor: Actor, limit = 30) => asActor(db, actor, 'reports.financial', (tx) =>
  tx.query<Batch & Record<string, any>>(
    `SELECT id, kind, file_name, status, record_count AS records, to_char(created_at, 'YYYY-MM-DD') AS created
       FROM import_batches WHERE property_id = $1 ORDER BY created_at DESC LIMIT $2`, [actor.propertyId, limit]));

const TYPES: Record<string, { mime: string; magic?: number[] }> = {
  pdf: { mime: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  png: { mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  jpeg: { mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  csv: { mime: 'text/csv' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: [0x50, 0x4b] },
};

export function addDocument(db: Db, actor: Actor, fileName: string, bytes: Buffer) {
  const type = TYPES[fileName.split('.').pop()?.toLowerCase() ?? ''];
  if (!type || type.magic?.some((byte, i) => bytes[i] !== byte)) throw new AppError('Upload a PDF, PNG, JPG, CSV or XLSX file whose contents match its name.');
  if (!bytes.length || bytes.length > 5_242_880) throw new AppError('Documents must be between 1 byte and 5 MB.');
  return asActor(db, actor, 'insight.import', async (tx) => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    if ((await tx.query(`SELECT 1 FROM financial_documents WHERE property_id = $1 AND sha256 = $2`, [actor.propertyId, sha])).length) throw new AppError('That document is already stored.');
    const [row] = await tx.query<{ id: string }>(
      `INSERT INTO financial_documents (organization_id, property_id, file_name, mime_type, byte_size, sha256, content, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [actor.organizationId, actor.propertyId, fileName.slice(0, 200), type.mime, bytes.length, sha, bytes, actor.userId]);
    await audit(tx, actor, 'insight.document.add', 'document', row.id);
    return row.id;
  });
}

export const listDocuments = (db: Db, actor: Actor) => asActor(db, actor, 'reports.financial', (tx) =>
  tx.query<{ id: string; file_name: string; byte_size: number; created: string }>(
    `SELECT id, file_name, byte_size, to_char(created_at, 'YYYY-MM-DD') AS created FROM financial_documents WHERE property_id = $1 ORDER BY created_at DESC LIMIT 200`, [actor.propertyId]));

export const getDocument = (db: Db, actor: Actor, id: string) => asActor(db, actor, 'reports.financial', async (tx) => {
  const [doc] = await tx.query<{ file_name: string; mime_type: string; content: Uint8Array }>(
    `SELECT file_name, mime_type, content FROM financial_documents WHERE id = $1 AND property_id = $2`, [uuid(id), actor.propertyId]);
  return doc ?? null;
});

export const removeDocument = (db: Db, actor: Actor, id: string) => asActor(db, actor, 'insight.import', async (tx) => {
  const rows = await tx.query(`DELETE FROM financial_documents WHERE id = $1 AND property_id = $2 RETURNING id`, [uuid(id), actor.propertyId]);
  if (rows.length) await audit(tx, actor, 'insight.document.remove', 'document', id);
});
