import { zite } from 'zitejs/db';
import { loadQueuePestecSummaries } from './queue-pestec.server';

// The complaint queue is searched, filtered, sorted and paged in the database, so every
// complaint is reachable however many there are (the browser used to filter only what it had loaded).

export const PAGE_SIZE = 25;
export const ROW_STATUSES = ['Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed'] as const;
export const QUEUE_STATUS_OPTIONS = ['Active', 'Needs attention', ...ROW_STATUSES, 'Archived'] as const;
export type QueueStatus = (typeof QUEUE_STATUS_OPTIONS)[number];

export type QueueQuery = {
  userId: string; who: 'mine' | 'all'; q: string; status: QueueStatus; sort: 'newest' | 'oldest'; page: number;
};

/** Makes typed text a literal ILIKE pattern: % and _ match themselves. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, match => `\\${match}`)}%`;

const MATCH_SQL = `
  (CASE WHEN $1::boolean THEN COALESCE(c."archived", false) ELSE NOT COALESCE(c."archived", false) END)
  AND ($2::text IS NULL OR c."status" = $2::text)
  AND ($3::text IS NULL OR c."assignedInspector" @> jsonb_build_array($3::text))
  AND ($4::text IS NULL OR concat_ws(' ', c."complaintId", c."_311CaseNumber", c."address", c."crossStreet", c."zipCode", c."facilityName") ILIKE $4::text)`;

/** Complaint ids that need attention (Pestec overdue, not acknowledged, or reports to review), within the other filters. */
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

/** One page of complaint ids in queue order, and how many complaints match in all. */
export async function findQueuePage(query: QueueQuery) {
  const term = query.q.trim();
  const rowStatus = (ROW_STATUSES as readonly string[]).includes(query.status) ? query.status : null;
  const matchParams = [
    query.status === 'Archived',
    rowStatus,
    query.who === 'mine' ? query.userId : null,
    term ? likePattern(term) : null,
  ];
  const onlyIds = query.status === 'Needs attention' ? await needsAttentionIds(matchParams) : null;
  if (onlyIds && !onlyIds.length) return { ids: [] as string[], total: 0 };
  const { rows } = await zite.sql({
    query: `SELECT c.id::text AS id, COUNT(*) OVER () AS total FROM "Complaints" c
      WHERE ${MATCH_SQL}
        AND ($5::jsonb IS NULL OR c.id::text IN (SELECT jsonb_array_elements_text($5::jsonb)))
      ORDER BY
        CASE WHEN c."assignedInspector" @> jsonb_build_array($6::text) THEN 0 ELSE 1 END,
        CASE WHEN $7::text = 'oldest' THEN COALESCE(c."dateReceived", c.created_at) END ASC,
        CASE WHEN $7::text <> 'oldest' THEN COALESCE(c."dateReceived", c.created_at) END DESC,
        c.created_at DESC, c.id
      LIMIT ${PAGE_SIZE} OFFSET $8::int`,
    params: [...matchParams, onlyIds ? JSON.stringify(onlyIds) : null, query.userId, query.sort, query.page * PAGE_SIZE],
  });
  if (!rows.length && query.page > 0) {
    // Past the last page (for example after a filter change): still report the real total.
    const count = await zite.sql({
      query: `SELECT COUNT(*) AS total FROM "Complaints" c WHERE ${MATCH_SQL}
        AND ($5::jsonb IS NULL OR c.id::text IN (SELECT jsonb_array_elements_text($5::jsonb)))`,
      params: [...matchParams, onlyIds ? JSON.stringify(onlyIds) : null],
    });
    return { ids: [] as string[], total: Number(count.rows[0]?.total ?? 0) };
  }
  return { ids: rows.map(row => String(row.id)), total: Number(rows[0]?.total ?? 0) };
}

/**
 * Every matching complaint id in queue order across pages (capped at 5,000 rows),
 * used by privacy-safe CSV export so "Export current view" matches all filtered rows.
 */
export async function findAllQueueIds(query: Omit<QueueQuery, 'page'>, maxRows = 5_000): Promise<string[]> {
  const term = query.q.trim();
  const rowStatus = (ROW_STATUSES as readonly string[]).includes(query.status) ? query.status : null;
  const matchParams = [
    query.status === 'Archived',
    rowStatus,
    query.who === 'mine' ? query.userId : null,
    term ? likePattern(term) : null,
  ];
  const onlyIds = query.status === 'Needs attention' ? await needsAttentionIds(matchParams) : null;
  if (onlyIds && !onlyIds.length) return [];

  const chunkSize = 1_000;
  const allIds: string[] = [];
  for (let offset = 0; offset < maxRows; offset += chunkSize) {
    const limit = Math.min(chunkSize, maxRows - offset);
    const { rows } = await zite.sql({
      query: `SELECT c.id::text AS id FROM "Complaints" c
        WHERE ${MATCH_SQL}
          AND ($5::jsonb IS NULL OR c.id::text IN (SELECT jsonb_array_elements_text($5::jsonb)))
        ORDER BY
          CASE WHEN c."assignedInspector" @> jsonb_build_array($6::text) THEN 0 ELSE 1 END,
          CASE WHEN $7::text = 'oldest' THEN c."dateReceived" END ASC NULLS LAST,
          CASE WHEN $7::text <> 'oldest' THEN c."dateReceived" END DESC NULLS LAST,
          c.created_at DESC, c.id
        LIMIT ${limit} OFFSET $8::int`,
      params: [...matchParams, onlyIds ? JSON.stringify(onlyIds) : null, query.userId, query.sort, offset],
    });
    for (const row of rows) allIds.push(String(row.id));
    if (rows.length < limit) break;
  }
  return allIds;
}
