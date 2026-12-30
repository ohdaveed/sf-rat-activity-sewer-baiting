import { zite } from './db.server';
import { loadQueuePestecSummaries } from './queue-pestec.server';
import { sfToday } from './complaint-status.server';
import type { QueueMapComplaint } from './queue-map';
import {
  complaintNeedsPin,
  queueDateCutoff,
  resolveEffectiveInspectorId,
  resolveQueueSort,
  shouldPinOwnComplaintsFirst,
  type QueueDateRange,
  type QueueLegacySort,
  type QueueSortDir,
  type QueueSortField,
} from './queue-triage';

// The complaint queue is searched, filtered, sorted and paged in the database, so every
// complaint is reachable however many there are (the browser used to filter only what it had loaded).

export const PAGE_SIZE = 25;
export const ROW_STATUSES = ['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed'] as const;
export const QUEUE_STATUS_OPTIONS = ['Active', 'Needs attention', ...ROW_STATUSES, 'Active and closed', 'Archived'] as const;
export type QueueStatus = (typeof QUEUE_STATUS_OPTIONS)[number];

export type QueueQuery = {
  userId: string;
  who: 'mine' | 'all';
  q: string;
  status: QueueStatus;
  sort?: QueueLegacySort;
  sortBy?: QueueSortField;
  sortDir?: QueueSortDir;
  inspectorId?: string;
  dateRange?: QueueDateRange;
  needsPinOnly?: boolean;
  page: number;
};

/** Makes typed text a literal ILIKE pattern: % and _ match themselves. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, match => `\\${match}`)}%`;

const MATCH_SQL = `
  (CASE WHEN $1::boolean THEN COALESCE(c."archived", false) ELSE NOT COALESCE(c."archived", false) END)
  AND ($2::text IS NULL OR c."status" = $2::text)
  AND ($3::text IS NULL OR c."assignedInspector" @> jsonb_build_array($3::text))
  AND ($4::text IS NULL OR concat_ws(' ', c."complaintId", c."_311CaseNumber", c."address", c."crossStreet", c."zipCode", c."facilityName") ILIKE $4::text)
  AND ($5::date IS NULL OR c."dateReceived" >= $5::date)
  AND (NOT $6::boolean OR c."latitude" IS NULL OR c."longitude" IS NULL OR (c."latitude" = 0 AND c."longitude" = 0) OR c."geocodeStatus" = 'Needs Pin')
  AND (NOT $7::boolean OR c."status" IS DISTINCT FROM 'Closed')`;

const ORDER_BY_MAP: Record<QueueSortField, Record<QueueSortDir, string>> = {
  dateReceived: {
    asc: 'c."dateReceived" ASC NULLS LAST, c.created_at ASC',
    desc: 'c."dateReceived" DESC NULLS LAST, c.created_at DESC',
  },
  complaintId: {
    asc: `LOWER(COALESCE(c."complaintId", '')) ASC, c.created_at DESC`,
    desc: `LOWER(COALESCE(c."complaintId", '')) DESC, c.created_at DESC`,
  },
  address: {
    asc: `LOWER(NULLIF(TRIM(COALESCE(c."address", '')), '')) ASC NULLS LAST, c.created_at DESC`,
    desc: `LOWER(NULLIF(TRIM(COALESCE(c."address", '')), '')) DESC NULLS LAST, c.created_at DESC`,
  },
  status: {
    asc: `LOWER(COALESCE(c."status", '')) ASC, c."dateReceived" DESC NULLS LAST, c.created_at DESC`,
    desc: `LOWER(COALESCE(c."status", '')) DESC, c."dateReceived" DESC NULLS LAST, c.created_at DESC`,
  },
};

function buildQueueSqlContext(query: Omit<QueueQuery, 'page'>) {
  const term = query.q.trim();
  const rowStatus = (ROW_STATUSES as readonly string[]).includes(query.status) ? query.status : null;
  const effectiveInspectorId = resolveEffectiveInspectorId({
    who: query.who,
    userId: query.userId,
    inspectorId: query.inspectorId,
  });
  const dateCutoff = queueDateCutoff(sfToday(), query.dateRange);
  const resolvedSort = resolveQueueSort({
    sort: query.sort,
    sortBy: query.sortBy,
    sortDir: query.sortDir,
  });
  const pinUserId = shouldPinOwnComplaintsFirst({
    inspectorId: query.inspectorId,
    sortBy: query.sortBy,
  })
    ? query.userId
    : null;

  const matchParams: unknown[] = [
    query.status === 'Archived',
    rowStatus,
    effectiveInspectorId,
    term ? likePattern(term) : null,
    dateCutoff,
    Boolean(query.needsPinOnly),
    query.status === 'Active',
  ];

  const orderBySql = ORDER_BY_MAP[resolvedSort.sortBy][resolvedSort.sortDir];
  return { matchParams, pinUserId, orderBySql };
}

/** Complaint ids that need attention (Pestec overdue, not confirmed or not finished, a request to send again, or reports to review), within the other filters. */
async function needsAttentionIds(params: unknown[]) {
  const { rows } = await zite.sql({
    query: `SELECT DISTINCT c.id::text AS id FROM "Complaints" c
      JOIN "ComplaintsSewerBaitingRequests" l ON l."complaintsId" = c.id
      WHERE ${MATCH_SQL}`,
    params,
  });
  const ids = rows.map(row => String(row.id));
  const summaries = await loadQueuePestecSummaries(ids);
  return ids.filter(id => summaries.get(id)?.needsAttention);
}

/** One page of complaint ids in queue order, how many complaints match in all, and which page it is: the last one when the asked page is past the end. */
export async function findQueuePage(query: QueueQuery): Promise<{ ids: string[]; total: number; page: number }> {
  const { matchParams, pinUserId, orderBySql } = buildQueueSqlContext(query);
  const onlyIds = query.status === 'Needs attention' ? await needsAttentionIds(matchParams) : null;
  if (onlyIds && !onlyIds.length) return { ids: [], total: 0, page: 0 };
  const { rows } = await zite.sql({
    query: `SELECT c.id::text AS id, COUNT(*) OVER () AS total FROM "Complaints" c
      WHERE ${MATCH_SQL}
        AND ($8::jsonb IS NULL OR c.id = ANY(ARRAY(SELECT jsonb_array_elements_text($8::jsonb)::uuid)))
      ORDER BY
        CASE WHEN $9::text IS NOT NULL AND c."assignedInspector" @> jsonb_build_array($9::text) THEN 0 ELSE 1 END,
        ${orderBySql},
        c.id
      LIMIT ${PAGE_SIZE} OFFSET $10::int`,
    params: [...matchParams, onlyIds ? JSON.stringify(onlyIds) : null, pinUserId, query.page * PAGE_SIZE],
  });
  if (!rows.length && query.page > 0) {
    // Past the last page (for example after a filter change): open the last page instead.
    const count = await zite.sql({
      query: `SELECT COUNT(*) AS total FROM "Complaints" c WHERE ${MATCH_SQL}
        AND ($8::jsonb IS NULL OR c.id = ANY(ARRAY(SELECT jsonb_array_elements_text($8::jsonb)::uuid)))`,
      params: [...matchParams, onlyIds ? JSON.stringify(onlyIds) : null],
    });
    const total = Number(count.rows[0]?.total ?? 0);
    const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);
    // Never the same page again, so a list that changes in between can't loop.
    return total && lastPage < query.page ? findQueuePage({ ...query, page: lastPage }) : { ids: [], total, page: lastPage };
  }
  return { ids: rows.map(row => String(row.id)), total: Number(rows[0]?.total ?? 0), page: query.page };
}

/**
 * Every matching complaint id in queue order across pages (capped at 5,000 rows),
 * used by privacy-safe CSV export so "Export current view" matches all filtered rows.
 */
export async function findAllQueueIds(query: Omit<QueueQuery, 'page'>, maxRows = 5_000): Promise<string[]> {
  const { matchParams, pinUserId, orderBySql } = buildQueueSqlContext(query);
  const onlyIds = query.status === 'Needs attention' ? await needsAttentionIds(matchParams) : null;
  if (onlyIds && !onlyIds.length) return [];

  const chunkSize = 1_000;
  const allIds: string[] = [];
  for (let offset = 0; offset < maxRows; offset += chunkSize) {
    const limit = Math.min(chunkSize, maxRows - offset);
    const { rows } = await zite.sql({
      query: `SELECT c.id::text AS id FROM "Complaints" c
        WHERE ${MATCH_SQL}
          AND ($8::jsonb IS NULL OR c.id = ANY(ARRAY(SELECT jsonb_array_elements_text($8::jsonb)::uuid)))
        ORDER BY
          CASE WHEN $9::text IS NOT NULL AND c."assignedInspector" @> jsonb_build_array($9::text) THEN 0 ELSE 1 END,
          ${orderBySql},
          c.id
        LIMIT ${limit} OFFSET $10::int`,
      params: [...matchParams, onlyIds ? JSON.stringify(onlyIds) : null, pinUserId, offset],
    });
    for (const row of rows) allIds.push(String(row.id));
    if (rows.length < limit) break;
  }
  return allIds;
}

const MAP_LIMIT = 1_000;

/** Every matching complaint in queue order, with only what the queue map shows. */
export async function loadQueueMap(query: Omit<QueueQuery, 'page'>): Promise<{ complaints: QueueMapComplaint[]; capped: boolean }> {
  const ids = await findAllQueueIds(query, MAP_LIMIT);
  if (!ids.length) return { complaints: [], capped: false };
  const { rows } = await zite.sql({
    query: `SELECT c.id::text AS id, c."complaintId", c."address", c."crossStreet", c."zipCode", c."status", c."archived",
        c."dateReceived"::date::text AS "dateReceived", c."latitude", c."longitude", c."geocodeStatus"
      FROM "Complaints" c
      WHERE c.id = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid))`,
    params: [JSON.stringify(ids)],
  });
  const text = (value: unknown) => String(value ?? '');
  const number = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  const byId = new Map(rows.map(row => {
    const place = { latitude: number(row.latitude), longitude: number(row.longitude) };
    const noPin = complaintNeedsPin({ ...place, geocodeStatus: text(row.geocodeStatus) });
    return [text(row.id), {
      id: text(row.id), complaintId: text(row.complaintId), address: text(row.address), crossStreet: text(row.crossStreet), zipCode: text(row.zipCode),
      status: text(row.status), archived: row.archived === true, dateReceived: text(row.dateReceived), ...(noPin ? { latitude: null, longitude: null } : place),
    }];
  }));
  return { complaints: ids.flatMap(id => byId.get(id) ?? []), capped: ids.length === MAP_LIMIT };
}
