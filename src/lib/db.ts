// One small database interface over two drivers: PostgreSQL when DATABASE_URL is
// set, otherwise PGlite (PostgreSQL in-process) so the app runs with no server.
import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export type Row = Record<string, any>;
export interface Tx {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Tx {
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

type Script = (sql: string) => Promise<unknown>;

async function migrate(db: Db, run: (fn: (tx: Tx, script: Script) => Promise<void>) => Promise<void>) {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = path.join(process.cwd(), 'db', 'migrations');
  const applied = new Set((await db.query(`SELECT name FROM schema_migrations`)).map((r) => r.name));
  for (const name of (await readdir(dir)).sort()) {
    if (applied.has(name)) continue;
    const sql = await readFile(path.join(dir, name), 'utf8');
    await run(async (tx, script) => {
      await script(sql);
      await tx.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [name]);
    });
  }
}

async function openPglite(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { btree_gist } = await import('@electric-sql/pglite/contrib/btree_gist');
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const pg = new PGlite({ dataDir, extensions: { btree_gist } });
  const wrap = (q: any): Tx => ({ query: async (sql, params) => (await q.query(sql, params)).rows });
  const db: Db = { ...wrap(pg), transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))) as Promise<any> };
  await migrate(db, (fn) => pg.transaction((tx) => fn(wrap(tx), (sql) => tx.exec(sql))) as Promise<void>);
  return db;
}

async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url });
  const wrap = (q: any): Tx => ({ query: async (sql, params) => (await q.query(sql, params)).rows });
  const transaction = async <T>(fn: (tx: Tx, script: Script) => Promise<T>): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(wrap(client), (sql) => client.query(sql));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const db: Db = { ...wrap(pool), transaction: (fn) => transaction((tx) => fn(tx)) };
  await migrate(db, transaction);
  return db;
}

export function openDb(options: { url?: string; dataDir?: string } = {}): Promise<Db> {
  return options.url ? openPostgres(options.url) : openPglite(options.dataDir);
}

const globalForDb = globalThis as unknown as { innpilotDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  globalForDb.innpilotDb ??= openDb({ url: process.env.DATABASE_URL, dataDir: path.join(process.cwd(), '.data', 'db') });
  return globalForDb.innpilotDb;
}
