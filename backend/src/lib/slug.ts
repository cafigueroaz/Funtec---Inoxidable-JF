import { z } from 'zod';

/** Mismo formato que el CHECK de la base: minúsculas, dígitos y guiones sin repetir ni en los extremos. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const SlugSchema = z
  .string()
  .max(120, 'es demasiado largo')
  .regex(SLUG_PATTERN, 'solo minúsculas, números y guiones');
