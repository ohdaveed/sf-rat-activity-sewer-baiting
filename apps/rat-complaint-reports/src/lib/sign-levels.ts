// Each observed sign carries its own level. The overall activity level is the highest one in the list.

export const SIGN_LEVELS = ['Low', 'Moderate', 'High'] as const;
export type SignLevel = (typeof SIGN_LEVELS)[number];
export type SignLevelMap = Record<string, SignLevel>;

const isLevel = (value: unknown): value is SignLevel => (SIGN_LEVELS as readonly unknown[]).includes(value);
const own = (levels: SignLevelMap, sign: string): SignLevel | undefined => (Object.hasOwn(levels, sign) ? levels[sign] : undefined);

/** Reads the stored JSON text (or a draft's object). Anything unreadable is left out. */
export function parseSignLevels(raw: unknown): SignLevelMap {
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { return {}; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, SignLevel] => isLevel(entry[1])));
}

/** Keeps only the levels that belong to a sign in the list. */
export function pickSignLevels(signs: readonly string[], levels: SignLevelMap): SignLevelMap {
  return Object.fromEntries(signs.flatMap(sign => {
    const level = own(levels, sign);
    return level ? [[sign, level]] : [];
  }));
}

export const signsMissingLevel = (signs: readonly string[], levels: SignLevelMap): string[] => signs.filter(sign => !own(levels, sign));

export function highestSignLevel(signs: readonly string[], levels: SignLevelMap): SignLevel | null {
  return [...SIGN_LEVELS].reverse().find(level => signs.some(sign => own(levels, sign) === level)) ?? null;
}

/** "Droppings (High)", or just "Droppings" on records saved before signs had levels. */
export const signLabels = (signs: readonly string[], levels: SignLevelMap): string[] => signs.map(sign => {
  const level = own(levels, sign);
  return level ? `${sign} (${level})` : sign;
});

/**
 * Decides what to save. `signLevels` is undefined on reports queued offline by an older version:
 * those keep the overall level they were sent with.
 */
export function resolveSignLevels(input: {
  signs: readonly string[];
  signLevels?: SignLevelMap | null;
  activityLevel?: SignLevel | null;
}): { activityLevel: SignLevel | null; signLevels: string | null; missing: string[] } {
  if (!input.signs.length || !input.signLevels) {
    return { activityLevel: input.activityLevel ?? null, signLevels: null, missing: [] };
  }
  return {
    activityLevel: highestSignLevel(input.signs, input.signLevels),
    signLevels: JSON.stringify(pickSignLevels(input.signs, input.signLevels)),
    missing: signsMissingLevel(input.signs, input.signLevels),
  };
}
