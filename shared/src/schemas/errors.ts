import { z } from 'zod';
import { ERROR_CODES } from '../constants.js';

export const errorCodeSchema = z.enum(ERROR_CODES);

/** Every error reply from the API has this shape. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
