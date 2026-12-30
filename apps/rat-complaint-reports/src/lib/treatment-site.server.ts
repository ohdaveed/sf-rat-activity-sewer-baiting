import { archiveTablesOn, zite } from './db.server';
import { chooseSite, type SiteCandidate, type SiteRow } from './treatment-site';

const fields = ['siteReference', 'siteType', 'externalStructureId', 'addressOrDescription', 'latitude', 'longitude', 'identityStatus'] as const;

/** Optional enrichment. Never interrupt a field report or guess an identity when the registry is unavailable. */
export async function resolveTreatmentSite(candidate: SiteCandidate | undefined): Promise<string | undefined> {
  if (!candidate || archiveTablesOn()) return undefined;
  try {
    // Exact identity plus nearby same-type candidates. A distant repeated ID is also a conflict.
    const [byKey, nearby, byId] = await Promise.all([
      zite.treatmentSites.findAll({ filters: { siteReference: candidate.siteReference }, fields: [...fields], limit: 100 }),
      zite.treatmentSites.findAll({ filters: {
        siteType: candidate.siteType,
        latitude: { gte: candidate.latitude - 0.0003, lte: candidate.latitude + 0.0003 },
        longitude: { gte: candidate.longitude - 0.0006, lte: candidate.longitude + 0.0006 },
      }, fields: [...fields], limit: 100 }),
      candidate.externalStructureId ? zite.treatmentSites.findAll({ filters: { siteType: candidate.siteType, externalStructureId: candidate.externalStructureId }, fields: [...fields], limit: 100 }) : { records: [], hasMore: false },
    ]);
    if (byKey.hasMore || nearby.hasMore || byId.hasMore) return undefined;
    const rows = [...new Map([...byKey.records, ...nearby.records, ...byId.records].map(row => [row.id, row as SiteRow])).values()];
    const found = chooseSite(candidate, rows);
    if (found.id || found.review) return found.id;
    // Idempotent creation; do not update a site that was already found or verified.
    const { records } = await zite.treatmentSites.bulkCreate({
      records: [{ ...candidate, identityStatus: 'Provisional', siteNotes: 'Automatically matched to a recorded point. Verify physical identity before marking verified.' }],
      matchOn: ['siteReference'],
    });
    return records[0]?.id;
  } catch (error) {
    console.warn('Treatment site could not be linked; original report retained.', error);
    return undefined;
  }
}
