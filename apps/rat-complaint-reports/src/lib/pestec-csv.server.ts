import { zite, type SewerBaitingRequestsRecordType } from 'zitejs/db';
import { requireSupervisor } from './access.server';
import { loadPestecStatus } from './pestec-status.server';
import { sfDayOf } from './pestec-timing';
import { loadRequestedPoints } from './reports.server';
import {
  normalizeRequestNumber,
  type NormalizedPestecVisitImport,
} from './pestec-csv';

// Supervisor-only server importer for Pestec treatment CSV/XLSX rows.
// Never reads or writes complainant PII.

export type PestecCsvImportContext = {
  knownRequestNumbers: string[];
  existingSubmissionKeys: string[];
};

export type PestecImportBatchResult = {
  visitsCreated: number;
  locationsCreated: number;
  skippedDuplicates: number;
  notesCreated: number;
  failed: Array<{ requestNumber: string; dateResponded: string; error: string }>;
};

const FORM_VERSION = 2;

/** The same test as importFinished below, for every visit at once. */
export const FINISHED_VISIT_KEYS = `
  SELECT TRIM(v."submissionKey") AS "submissionKey"
  FROM "PestecTreatmentVisits" v
  WHERE TRIM(COALESCE(v."submissionKey", '')) <> ''
    AND EXISTS (SELECT 1 FROM "PestecTreatmentLocationsPestecTreatmentVisits" lv WHERE lv."pestecTreatmentVisitsId" = v.id)
    AND (
      NOT EXISTS (
        SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" vr
        JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = vr."sewerBaitingRequestsId"
        WHERE vr."pestecTreatmentVisitsId" = v.id
      )
      OR EXISTS (SELECT 1 FROM "ComplaintNotes" n WHERE n."submissionKey" = 'pestec-' || TRIM(v."submissionKey"))
    )
  ORDER BY v.created_at DESC
  LIMIT 2000
`;

export async function loadPestecCsvImportContext(user: {
  id: string;
  email: string;
}): Promise<PestecCsvImportContext> {
  await requireSupervisor(user, 'import Pestec treatment data');

  const [requestsRes, visitsRes] = await Promise.all([
    zite.sql({
      query: `
        SELECT TRIM("requestNumber") AS "requestNumber"
        FROM "SewerBaitingRequests"
        WHERE TRIM(COALESCE("requestNumber", '')) <> ''
        ORDER BY created_at DESC
        LIMIT 2000
      `,
    }),
    // Only visits whose import finished: the locations are saved and, for a request with a complaint, so is its note.
    // A visit that stopped part way is left out, so the same file can be imported again to finish it.
    zite.sql({ query: FINISHED_VISIT_KEYS }),
  ]);

  const knownRequestNumbers = [
    ...new Set(
      requestsRes.rows
        .map(row => normalizeRequestNumber(String(row.requestNumber ?? '')))
        .filter(Boolean),
    ),
  ];

  const existingSubmissionKeys = [
    ...new Set(
      visitsRes.rows
        .map(row => String(row.submissionKey ?? '').trim())
        .filter(Boolean),
    ),
  ];

  return { knownRequestNumbers, existingSubmissionKeys };
}

async function findRequestByNumber(
  requestNumber: string,
): Promise<SewerBaitingRequestsRecordType | null> {
  const normalized = normalizeRequestNumber(requestNumber);
  if (!normalized) return null;
  const { rows } = await zite.sql({
    query: `
      SELECT id::text AS id
      FROM "SewerBaitingRequests"
      WHERE UPPER(REPLACE(TRIM(COALESCE("requestNumber", '')), ' ', '')) = $1
      ORDER BY created_at DESC
      LIMIT 1
    `,
    params: [normalized],
  });
  const matchId = rows[0]?.id ? String(rows[0].id) : '';
  if (!matchId) return null;
  return (await zite.sewerBaitingRequests.findOne({ id: matchId })) ?? null;
}

/** The last steps of an import are the visit's locations and, when the request has a complaint, its note. */
async function importFinished(visitId: string, visit: NormalizedPestecVisitImport, complaintId: string | undefined) {
  const [locations, note] = await Promise.all([
    zite.pestecTreatmentLocations.findAll({ filters: { visit: visitId }, limit: 100 }),
    complaintId ? zite.complaintNotes.findOne({ filters: { submissionKey: `pestec-${visit.submissionKey}` } }) : Promise.resolve(true),
  ]);
  return locations.records.length >= visit.locations.length && Boolean(note);
}

export async function importPestecVisitsBatchServer(
  user: { id: string; email: string },
  visits: NormalizedPestecVisitImport[],
): Promise<PestecImportBatchResult> {
  await requireSupervisor(user, 'import Pestec treatment data');

  const now = new Date().toISOString();
  const today = sfDayOf(now);

  let visitsCreated = 0;
  let locationsCreated = 0;
  let skippedDuplicates = 0;
  let notesCreated = 0;
  const failed: PestecImportBatchResult['failed'] = [];

  for (const visit of visits) {
    try {
      const request = await findRequestByNumber(visit.requestNumber);
      if (!request) {
        failed.push({
          requestNumber: visit.requestNumber,
          dateResponded: visit.dateResponded,
          error: `No baiting request found with Request Number ${visit.requestNumber}.`,
        });
        continue;
      }

      const complaintId = [request.complaint ?? []].flat()[0];
      const existing = await zite.pestecTreatmentVisits.findOne({
        filters: { submissionKey: visit.submissionKey },
      });
      // An earlier import can stop after saving the visit. Only a visit with all its steps done is a duplicate;
      // otherwise the steps below run again on the same visit (each one is keyed, so nothing is saved twice).
      if (existing && await importFinished(existing.id, visit, complaintId)) {
        skippedDuplicates += 1;
        continue;
      }

      const requestNum = request.requestNumber?.trim() || visit.requestNumber;
      const visitResult = existing ? { records: [existing] } : await zite.pestecTreatmentVisits.bulkCreate({
        records: [
          {
            visitLabel: `${requestNum} · ${visit.visitType} · ${visit.dateResponded}`,
            baitingRequest: [request.id],
            visitType: visit.visitType,
            dateResponded: visit.dateResponded,
            pestecTechnician: visit.pestecTechnician,
            overallNotes: visit.overallNotes || null,
            source: 'CSV import',
            reviewStatus: 'New',
            formVersion: FORM_VERSION,
            submissionKey: visit.submissionKey,
            submittedAt: now,
            lastEditedAt: now,
          },
        ],
        matchOn: ['submissionKey'],
      });

      const savedVisit = visitResult.records[0];
      if (!savedVisit) {
        failed.push({
          requestNumber: visit.requestNumber,
          dateResponded: visit.dateResponded,
          error: 'Visit record could not be created.',
        });
        continue;
      }

      const locationRecords = visit.locations.map((loc, index) => ({
        location: loc.location,
        visit: [savedVisit.id],
        baitingRequest: [request.id],
        structureType: loc.structureType,
        structureId: loc.structureId || null,
        latitude: loc.latitude,
        longitude: loc.longitude,
        treated: loc.treated,
        baitProduct: loc.treated === 'Baited' ? loc.baitProduct || null : null,
        baitPlaced: loc.treated === 'Baited' ? loc.baitPlaced : null,
        baitConsumed: loc.treated === 'Baited' ? loc.baitConsumed : null,
        baitUnit: loc.treated === 'Baited' ? loc.baitUnit : null,
        baitEaten: loc.treated === 'Baited' ? loc.baitEaten : null,
        evidenceOfActivity: [],
        obstructed: loc.obstructed,
        obstructionTypes: loc.obstructed ? loc.obstructionTypes : [],
        obstructionNotes: null,
        missingHardware: [],
        hardwareReplaced: false,
        standingWater: loc.standingWater,
        mosquitoesSeen: loc.mosquitoesSeen,
        mosquitoLevel: loc.mosquitoesSeen !== 'None' ? loc.mosquitoLevel : null,
        notes: loc.notes || null,
        sortOrder: index + 1,
        rowKey: `${visit.submissionKey}:${index}`,
      }));

      await zite.pestecTreatmentLocations.bulkCreate({
        records: locationRecords,
        matchOn: ['rowKey'],
      });

      await zite.sewerBaitingRequests.update({
        id: request.id,
        record: {
          pestecStatus: await loadPestecStatus(request, await loadRequestedPoints(request)),
          firstPestecResponseAt: request.firstPestecResponseAt ?? now,
          lastPestecVisitAt: now,
          emailFirstOpenedAt: request.emailFirstOpenedAt ?? now,
          acknowledgedAt: request.acknowledgedAt ?? now,
        },
      });

      if (complaintId) {
        const baitedCount = visit.locations.filter(loc => loc.treated === 'Baited').length;
        const hasMosquitoes = visit.locations.some(
          loc => loc.mosquitoesSeen && loc.mosquitoesSeen !== 'None',
        );
        const noteText = [
          `Pestec ${visit.visitType.toLowerCase()} visit imported (CSV) for ${requestNum} on ${visit.dateResponded}.`,
          `${visit.locations.length} location${visit.locations.length === 1 ? '' : 's'} checked, ${baitedCount} baited.`,
          hasMosquitoes ? 'Mosquito activity reported.' : '',
          `Technician: ${visit.pestecTechnician}.`,
        ]
          .filter(Boolean)
          .join(' ');

        await zite.complaintNotes.bulkCreate({
          records: [
            {
              noteDate: visit.dateResponded || today,
              note: noteText,
              complaint: [complaintId],
              noteType: 'Pestec',
              submissionKey: `pestec-${visit.submissionKey}`,
            },
          ],
          matchOn: ['submissionKey'],
        });
        notesCreated += 1;
      }

      visitsCreated += 1;
      locationsCreated += locationRecords.length;
    } catch (error) {
      failed.push({
        requestNumber: visit.requestNumber,
        dateResponded: visit.dateResponded,
        error: error instanceof Error ? error.message : 'Could not import visit.',
      });
    }
  }

  return {
    visitsCreated,
    locationsCreated,
    skippedDuplicates,
    notesCreated,
    failed,
  };
}
