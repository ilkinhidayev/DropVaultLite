import { z } from 'zod';
import { DEFAULT_HOLD_MINUTES } from '@dropvault/shared';

const envSchema = z.object({
  DATABASE_URL: z.string().default('postgres://dropvault:dropvault@localhost:5433/dropvault'),
  /** How long a reservation holds its units. */
  HOLD_MINUTES: z.coerce.number().positive().default(DEFAULT_HOLD_MINUTES),
  PAYMENTS_URL: z.string().default('http://localhost:4000'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Where the payment provider sends its webhook (an address the provider can reach). */
  WEBHOOK_URL: z.string().optional(),
  /** The web app. The pay page sends the player back here. */
  WEB_URL: z.string().default('http://localhost:5173'),
  /** Maximum database connections. Extra requests wait in line inside the app. */
  DB_POOL_SIZE: z.coerce.number().int().positive().default(20),
});

export interface Config {
  databaseUrl: string;
  holdMinutes: number;
  paymentsUrl: string;
  port: number;
  webhookUrl: string;
  webUrl: string;
  dbPoolSize: number;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.parse(env);
  return {
    databaseUrl: parsed.DATABASE_URL,
    holdMinutes: parsed.HOLD_MINUTES,
    paymentsUrl: parsed.PAYMENTS_URL,
    port: parsed.PORT,
    webhookUrl: parsed.WEBHOOK_URL ?? `http://localhost:${parsed.PORT}/api/webhooks/payments`,
    webUrl: parsed.WEB_URL,
    dbPoolSize: parsed.DB_POOL_SIZE,
  };
}
