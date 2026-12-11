import { z } from 'zod';

/** A UTC time as an ISO 8601 string, for example `2026-12-11T12:00:00.000Z`. */
export const isoDateTimeSchema = z.iso.datetime();

/** Money is always whole cents. */
export const centsSchema = z.number().int().positive();

export const idSchema = z.uuid();
