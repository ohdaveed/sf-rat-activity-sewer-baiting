import { zite } from './db.server';
import { isInPur, readCorrections, readPurHistory } from './pesticide';
import { staffPurApplication } from './pesticide-applications.server';

const PAGE_SIZE = 50;
const SCAN_SIZE = 200;

type TransferRecord = {
  id: string;
  activityId: string;
  product: string;
  registration: string;
  amount: number | null;
  unit: string;
  appliedAt: string;
  mistake: false;
  canCorrect: false;
  corrections: ReturnType<typeof readCorrections>;
  purHistory: ReturnType<typeof readPurHistory>;
  applicator: string;
  location: string;
  locationComments: string;
};

function mapRecord(row: Record<string, unknown>): TransferRecord {
  return {
    id: String(row.id), activityId: String(row.activityId ?? ''), product: String(row.product ?? ''),
    registration: String(row.registration ?? ''), amount: row.amount == null ? null : Number(row.amount),
    unit: String(row.unit ?? ''), appliedAt: String(row.appliedAt ?? ''), mistake: false, canCorrect: false,
    corrections: readCorrections(row.corrections), purHistory: readPurHistory(row.purHistory),
    applicator: String(row.applicator ?? 'Not recorded'), location: String(row.location ?? ''),
    locationComments: String(row.locationComments ?? ''),
  };
}

async function readRows(offset: number, limit: number) {
  const { rows } = await zite.sql({
    query: `SELECT p.id::text AS id, ap."activityAreasId"::text AS "activityId", p.product,
        p."registrationNumber" AS registration, p.amount::float8 AS amount, p.unit, p."appliedAt" AS "appliedAt",
        COALESCE(NULLIF(u.name, ''), NULLIF(p."externalApplicatorName", ''), 'Not recorded') AS applicator,
        p.location, a."exactSpot" AS "locationComments", p.corrections, p."purHistory" AS "purHistory"
      FROM "PesticideApplications" p
      LEFT JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id
      LEFT JOIN "ActivityAreas" a ON a.id = ap."activityAreasId"
      LEFT JOIN "ziteUsers" u ON u.id = p."appliedBy"->>0
      WHERE lower(btrim(COALESCE(p.product, ''))) IN ('cocobear oil', 'fourstar briquet')
        -- The same applications the monthly summary counts, so a practice record is never copied into the state portal.
        AND ${staffPurApplication('p')}
      ORDER BY p."appliedAt" DESC NULLS LAST, p.id DESC
      LIMIT ${limit} OFFSET $1::int`,
    params: [offset],
  });
  return rows.map(mapRecord);
}

/** Pages only the two products used by the transfer helper. Cursor is over matching application rows. */
export async function loadPortalTransfers(input: { cursor: number; all: boolean }) {
  if (input.all) {
    const records = await readRows(input.cursor, PAGE_SIZE + 1);
    const hasMore = records.length > PAGE_SIZE;
    return { records: records.slice(0, PAGE_SIZE), hasMore, nextCursor: hasMore ? input.cursor + PAGE_SIZE : null };
  }

  let offset = input.cursor;
  const matches: Array<{ record: TransferRecord; after: number }> = [];
  let reachedEnd = false;
  while (matches.length <= PAGE_SIZE && !reachedEnd) {
    const rows = await readRows(offset, SCAN_SIZE);
    for (const record of rows) {
      offset += 1;
      if (!isInPur(record)) matches.push({ record, after: offset });
      if (matches.length > PAGE_SIZE) break;
    }
    if (rows.length < SCAN_SIZE) reachedEnd = true;
  }
  const hasMore = matches.length > PAGE_SIZE;
  return {
    records: matches.slice(0, PAGE_SIZE).map(item => item.record),
    hasMore,
    nextCursor: hasMore ? matches[PAGE_SIZE - 1]!.after : null,
  };
}
