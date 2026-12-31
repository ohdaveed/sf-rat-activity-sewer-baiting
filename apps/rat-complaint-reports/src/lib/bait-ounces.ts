/** What Pestec's invoice says one order used: how many pieces, and what they weigh. */
export type InvoiceBait = { each: number | null | undefined; ounces: number | null | undefined };

/** The undiluted ounces in some pieces of bait, at the invoice's own weight for each piece. Null when the invoice doesn't give one. */
export function ouncesFor(placed: number | null, { each, ounces }: InvoiceBait): number | null {
  if (placed === null || !each || !ounces) return null;
  // Four decimals, as on the invoice.
  return Number(((placed * ounces) / each).toFixed(4));
}
