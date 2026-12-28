import { zite } from './db.server';
import { needsResend } from './baiting-logic';
import { pestecLateWord, pestecTiming } from './pestec-timing';
import type { QueuePestecState, QueuePestecSummary } from './reports.types';

// Most urgent first: a complaint with several baiting requests shows the most urgent one.
const PRIORITY: QueuePestecState[] = ['Overdue', 'Not confirmed', 'Could not treat', 'Responded', 'Awaiting Pestec', 'Treated', 'Closed', 'Test send'];
// Someone has to act: Pestec is late, or reported without finishing the job.
const UNFINISHED: QueuePestecState[] = ['Overdue', 'Not confirmed', 'Could not treat', 'Responded'];
const REPORTED: QueuePestecState[] = ['Could not treat', 'Responded', 'Treated', 'Closed'];

type RequestRow = {
  complaintId: string; sentToPestecAt: string; demoSentAt: string; acknowledgedAt: string; emailFirstOpenedAt: string;
  pestecStatus: string; firstVisitDay: string; visitCount: number; unreviewed: number; baited: boolean; needsResend: boolean;
};

const text = (value: unknown) => (value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value));

/** The Pestec state of one baiting request, using the same timing rules as the complaint page. */
function requestState(row: RequestRow, now: Date): QueuePestecState | null {
  const reported = (REPORTED as string[]).includes(row.pestecStatus) ? (row.pestecStatus as QueuePestecState) : null;
  if (row.sentToPestecAt) {
    const timing = pestecTiming({
      sentToPestecAt: row.sentToPestecAt, emailFirstOpenedAt: row.emailFirstOpenedAt, acknowledgedAt: row.acknowledgedAt,
      pestecStatus: row.pestecStatus, pestecVisits: row.firstVisitDay ? [{ dateResponded: row.firstVisitDay }] : [],
    }, now);
    const late = pestecLateWord(timing);
    if (late) return late;
    if (reported) return reported;
    return row.visitCount > 0 ? 'Responded' : 'Awaiting Pestec';
  }
  if (row.visitCount > 0) return reported ?? 'Responded';
  if (row.demoSentAt) return 'Test send';
  return null;
}

/** Pestec summaries for a page of complaints, from one read-only query over their baiting requests and visits. */
export async function loadQueuePestecSummaries(complaintIds: string[], now = new Date()) {
  const summaries = new Map<string, QueuePestecSummary>();
  if (!complaintIds.length) return summaries;
  const { rows } = await zite.sql({
    query: `
      SELECT l."complaintsId" AS "complaintId",
        r."pestecStatus" AS "pestecStatus", r."sentToPestecAt" AS "sentToPestecAt", r."demoSentAt" AS "demoSentAt",
        r."acknowledgedAt" AS "acknowledgedAt", r."emailFirstOpenedAt" AS "emailFirstOpenedAt", r."needsResend" AS "needsResend",
        to_char(MIN(v."dateResponded"), 'YYYY-MM-DD') AS "firstVisitDay",
        COUNT(v.id) AS "visitCount",
        COUNT(v.id) FILTER (WHERE v."reviewStatus" IS DISTINCT FROM 'Reviewed') AS "unreviewed",
        EXISTS (
          SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" bv
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" bl ON bl."pestecTreatmentVisitsId" = bv."pestecTreatmentVisitsId"
          JOIN "PestecTreatmentLocations" b ON b.id = bl."pestecTreatmentLocationsId"
          WHERE bv."sewerBaitingRequestsId" = r.id AND b.treated = 'Baited'
        ) AS "baited"
      FROM "ComplaintsSewerBaitingRequests" l
      JOIN "SewerBaitingRequests" r ON r.id = l."sewerBaitingRequestsId"
      LEFT JOIN "PestecTreatmentVisitsSewerBaitingRequests" vl ON vl."sewerBaitingRequestsId" = r.id
      LEFT JOIN "PestecTreatmentVisits" v ON v.id = vl."pestecTreatmentVisitsId"
      WHERE l."complaintsId" = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid))
      GROUP BY l."complaintsId", r.id
    `,
    params: [JSON.stringify(complaintIds)],
  });
  for (const raw of rows) {
    const row: RequestRow = {
      complaintId: text(raw.complaintId), pestecStatus: text(raw.pestecStatus), sentToPestecAt: text(raw.sentToPestecAt),
      demoSentAt: text(raw.demoSentAt), acknowledgedAt: text(raw.acknowledgedAt), emailFirstOpenedAt: text(raw.emailFirstOpenedAt),
      firstVisitDay: text(raw.firstVisitDay), visitCount: Number(raw.visitCount ?? 0), unreviewed: Number(raw.unreviewed ?? 0), baited: Boolean(raw.baited), needsResend: Boolean(raw.needsResend),
    };
    const state = requestState(row, now);
    const current = summaries.get(row.complaintId) ?? { state: null, baited: false, unreviewed: 0, needsAttention: false };
    const first = state !== null && (!current.state || PRIORITY.indexOf(state) < PRIORITY.indexOf(current.state));
    const unreviewed = current.unreviewed + row.unreviewed;
    summaries.set(row.complaintId, {
      state: first ? state : current.state, baited: first ? row.baited : current.baited, unreviewed,
      needsAttention: current.needsAttention || unreviewed > 0 || needsResend(row) || (state !== null && UNFINISHED.includes(state)),
    });
  }
  return summaries;
}
