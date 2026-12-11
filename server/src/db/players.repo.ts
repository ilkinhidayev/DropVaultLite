import type { Player } from '@dropvault/shared';
import type { DbClient, Pool } from './pool.js';

type Db = Pool | DbClient;

export interface PlayerWithPassword extends Player {
  passwordHash: string;
}

export async function findPlayerByUsername(db: Db, username: string): Promise<PlayerWithPassword | null> {
  const result = await db.query<{ id: string; username: string; display_name: string; password_hash: string }>(
    'SELECT id, username, display_name, password_hash FROM players WHERE username = $1',
    [username],
  );
  const row = result.rows[0];
  if (!row) return null;
  return { id: row.id, username: row.username, displayName: row.display_name, passwordHash: row.password_hash };
}

export async function insertSession(db: Db, token: string, playerId: string, createdAt: Date): Promise<void> {
  await db.query('INSERT INTO sessions (token, player_id, created_at) VALUES ($1, $2, $3)', [
    token,
    playerId,
    createdAt,
  ]);
}

export async function findPlayerByToken(db: Db, token: string): Promise<Player | null> {
  const result = await db.query<{ id: string; username: string; display_name: string }>(
    `SELECT p.id, p.username, p.display_name
       FROM sessions s JOIN players p ON p.id = s.player_id
      WHERE s.token = $1`,
    [token],
  );
  const row = result.rows[0];
  return row ? { id: row.id, username: row.username, displayName: row.display_name } : null;
}
