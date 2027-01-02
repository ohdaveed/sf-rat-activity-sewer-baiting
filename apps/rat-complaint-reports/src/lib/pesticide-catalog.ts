/** A catalog link is an identity association, never approval of a pesticide or its use. */
export type ProductCatalogRow = {
  id: string;
  productName?: string | null;
  recordedRegistrationNumber?: string | null;
  recordedUnit?: string | null;
  productCategory?: string | null;
  catalogStatus?: string | null;
};
const key = (value: string | null | undefined) => value?.trim() ?? '';
const active = (row: ProductCatalogRow) => row.catalogStatus === 'Verified' || row.catalogStatus === 'Needs verification';

/** Staff records have their own registration and unit snapshots. Require all three to match. */
export function staffProductLink(catalog: readonly ProductCatalogRow[], product: string, registration: string, unit: string): string | undefined {
  if (!key(product) || !key(registration) || !key(unit)) return undefined;
  const matches = catalog.filter(row => active(row) && key(row.productName) === key(product)
    && key(row.recordedRegistrationNumber) === key(registration) && key(row.recordedUnit) === key(unit));
  return matches.length === 1 ? matches[0]?.id : undefined;
}
