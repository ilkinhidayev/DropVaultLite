import { systemClock } from '../../src/clock.js';
import { migrate } from '../../src/db/migrate.js';
import { createTestPool } from './db.js';

/** Runs once before all tests: brings the test database up to date. */
export default async function setup(): Promise<void> {
  const pool = createTestPool(2);
  try {
    await migrate(pool, systemClock);
  } finally {
    await pool.end();
  }
}
