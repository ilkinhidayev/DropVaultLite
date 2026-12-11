import { readdir, readFile } from 'node:fs/promises';
import type { Clock } from '../clock.js';
import type { Pool } from './pool.js';
import { withTx } from './tx.js';

const MIGRATIONS_DIR = new URL('./migrations/', import.meta.url);
const MIGRATION_LOCK_ID = 727_001;

/** Applies every `.sql` file in `migrations/` that was not applied yet, in name order. Returns the names applied now. */
export async function migrate(pool: Pool, clock: Clock): Promise<string[]> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name text PRIMARY KEY,
       applied_at timestamptz NOT NULL
     )`,
  );

  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort();
  const applied: string[] = [];

  for (const name of files) {
    const didApply = await withTx(pool, async (client) => {
      // One migration run at a time, even if the server and the tests start together.
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
      const done = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
      if (done.rowCount) return false;
      const sql = await readFile(new URL(name, MIGRATIONS_DIR), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name, applied_at) VALUES ($1, $2)', [name, clock.now()]);
      return true;
    });
    if (didApply) applied.push(name);
  }
  return applied;
}
