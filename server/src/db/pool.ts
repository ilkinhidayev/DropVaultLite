import pg from 'pg';

export type Pool = pg.Pool;
export type DbClient = pg.PoolClient;

export function createPool(connectionString: string, max = 20): Pool {
  return new pg.Pool({ connectionString, max });
}
