import { createPool, type Pool } from '../../src/db/pool.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://dropvault:dropvault@localhost:5433/dropvault_test';

/** A pool on the test database. Close it with `pool.end()` when the test file is done. */
export function createTestPool(max = 20): Pool {
  return createPool(TEST_DATABASE_URL, max);
}
