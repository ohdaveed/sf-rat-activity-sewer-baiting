/** "Droppings (High)", or just "Droppings" on requests saved before signs had their own level. */
export function signLabels(signs: readonly string[], raw: string | null | undefined): string[] {
  let levels: unknown = null;
  try { levels = JSON.parse(raw || 'null'); } catch { /* unreadable text: show the signs without levels */ }
  return signs.map(sign => {
    const level = levels && typeof levels === 'object' && Object.hasOwn(levels, sign) ? (levels as Record<string, unknown>)[sign] : null;
    return level === 'Low' || level === 'Moderate' || level === 'High' ? `${sign} (${level})` : sign;
  });
}
