import { buildApp } from './app.js';
import { systemClock } from './clock.js';
import { loadConfig } from './config.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { seedIfEmpty } from './db/seed.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl, config.dbPoolSize);

// Start-up: bring the schema up to date and seed demo data if the database is empty.
const applied = await migrate(pool, systemClock);
if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);
if (await seedIfEmpty(pool, systemClock)) console.log('Seeded demo data.');

const app = buildApp({ pool, clock: systemClock, config, logger: true });

async function shutdown(): Promise<void> {
  await app.close();
  await pool.end();
}
process.on('SIGTERM', () => void shutdown().then(() => process.exit(0)));
process.on('SIGINT', () => void shutdown().then(() => process.exit(0)));

await app.listen({ port: config.port, host: '0.0.0.0' });
