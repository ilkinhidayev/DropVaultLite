import { systemClock } from '../clock.js';
import { loadConfig } from '../config.js';
import { migrate } from './migrate.js';
import { createPool } from './pool.js';
import { resetAndSeed } from './seed.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl, 2);
try {
  await migrate(pool, systemClock);
  await resetAndSeed(pool, systemClock);
  console.log('Database reset and seeded. Two drops open in the next few minutes.');
} finally {
  await pool.end();
}
