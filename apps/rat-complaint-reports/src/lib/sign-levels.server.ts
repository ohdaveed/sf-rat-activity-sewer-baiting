import { z } from 'zod';
import { ZiteError } from 'zitejs/start';
import { SIGN_LEVELS, resolveSignLevels } from './sign-levels';

/** Left out by reports that were queued offline before signs had their own level. */
export const signLevelsInput = z.record(z.string().max(40), z.enum(SIGN_LEVELS)).optional();

/** The two level fields to save, or an error naming the signs that still need a level. */
export function signLevelFields(input: Parameters<typeof resolveSignLevels>[0]) {
  const { missing, ...fields } = resolveSignLevels(input);
  if (missing.length) throw new ZiteError('BAD_REQUEST', `Choose Low, Moderate or High for: ${missing.join(', ')}.`);
  return fields;
}
