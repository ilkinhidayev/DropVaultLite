import type { DbClient, Pool } from './pool.js';

/**
 * Runs `fn` in one transaction at the default isolation level (READ COMMITTED).
 * Commits when `fn` returns, rolls back when it throws.
 */
export async function withTx<T>(pool: Pool, fn: (client: DbClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // The original error matters more than a failed rollback.
    }
    throw error;
  } finally {
    client.release();
  }
}
