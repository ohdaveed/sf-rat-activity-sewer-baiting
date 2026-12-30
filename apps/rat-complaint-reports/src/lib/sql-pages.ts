// Reading whole tables through Zite's SQL, which can cap how many rows one query returns.

export const PAGE_SIZE = 1000;
const FIRST_ID = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Drops anything that isn't a record id, so a bad id finds nothing instead of failing the query. */
export const uuidsOnly = (ids: readonly string[]) => ids.filter(id => UUID.test(id));

/**
 * Reads every row, a page at a time. The query must return up to `pageSize` rows with an id above `afterId`, in
 * id order. Continuing from an id, not a row count, means a change made between pages never skips or repeats
 * another row.
 */
export async function readAllPages<Row extends Record<string, unknown>>(readPage: (afterId: string) => Promise<Row[]>, pageSize = PAGE_SIZE): Promise<Row[]> {
  const all: Row[] = [];
  let afterId = FIRST_ID;
  for (;;) {
    const page = await readPage(afterId);
    all.push(...page);
    if (page.length < pageSize) return all;
    afterId = String(page.at(-1)!.id);
  }
}

/** The record behind MIN(c."complaintId"), so a row with several complaints links to the one it names. */
export const FIRST_COMPLAINT_SQL = `(array_agg(c.id::text ORDER BY c."complaintId", c.id))[1]`;

/** The location an activity is filed under, or nothing while it still needs one. `a` is "ActivityAreas". */
export const ACTIVITY_LOCATION_SQL = `(SELECT il."locationsId"::text FROM "ActivityAreasInspections" ai
  JOIN "InspectionsLocations" il ON il."inspectionsId" = ai."inspectionsId" WHERE ai."activityAreasId" = a.id LIMIT 1)`;
