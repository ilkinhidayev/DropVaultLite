import { z } from 'zod';
import { idSchema } from './common.js';

export const loginBodySchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const playerSchema = z.object({
  id: idSchema,
  username: z.string(),
  displayName: z.string(),
});
export type Player = z.infer<typeof playerSchema>;

export const loginResponseSchema = z.object({
  token: z.string(),
  player: playerSchema,
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;
