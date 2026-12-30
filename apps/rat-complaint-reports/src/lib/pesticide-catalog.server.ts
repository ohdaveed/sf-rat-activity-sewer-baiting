import { archiveTablesOn, zite } from './db.server';
import type { ProductCatalogRow } from './pesticide-catalog';

/** Optional enrichment: failure to look up the catalog must not lose a field report. */
export async function loadProductCatalog(): Promise<ProductCatalogRow[]> {
  // The legacy archive tables do not have the new catalog relationship.
  if (archiveTablesOn()) return [];
  try {
    const { records, hasMore } = await zite.pesticideProducts.findAll({
      fields: ['productName', 'recordedRegistrationNumber', 'recordedUnit', 'productCategory', 'catalogStatus'],
      limit: 2000,
    });
    // A partial list cannot establish that a product has exactly one match.
    return hasMore ? [] : records;
  } catch {
    console.warn('Product catalog unavailable; retaining recorded product details.');
    return [];
  }
}
