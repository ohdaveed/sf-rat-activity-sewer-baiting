import { archiveTablesOn, pucIdSql, undilutedOzSql, zite, type SewerBaitingRequestsRecordType } from './db.server';
import { requireSupervisor } from './access.server';
import { loadProductCatalog } from './pesticide-catalog.server';
import { contractorProductLink } from './pesticide-catalog';
import { contractorSiteCandidate } from './treatment-site';
import { resolveTreatmentSite } from './treatment-site.server';
import { loadPestecStatus } from './pestec-status.server';
import { earliestVisitDay, emptyLocation, mosquitoFound, type Submission } from '../../../pestec-treatment-report/src/lib/pestec-form';
import { panelPin, pestecMosquitoEmail, pestecMosquitoSubject } from '../../../pestec-treatment-report/src/lib/pestec-emails';
import { MOSQUITO_ALERT_FALLBACK } from './baiting.server';
import { emailMapImage } from './email-map-image.server';
import { sendOutgoingEmail } from './outgoing-email.server';
import { addDays, sfDayOf } from './pestec-timing';
import { loadRequestedPoints } from './reports.server';
import {
  changedRowMessage,
  compareWithSaved,
  MAX_VISIT_LOCATIONS,
  MOSQUITO_ALERT_DAYS,
  normalizeRequestNumber,
  rowCode,
  type NormalizedPestecLocationImport,
  type NormalizedPestecVisitImport,
  type SavedPestecVisit,
} from './pestec-csv';
import { isInvoiceKey, type RequestChoice } from './pestec-invoice';

// Supervisor-only server importer for Pestec treatment rows, from a CSV/XLSX file or an invoice.
// Never reads or writes complainant PII.

export type PestecCsvImportContext = {
  knownRequestNumbers: string[];
  savedVisits: SavedPestecVisit[];
  /** Newest first, to match an invoice's order to the request it answers. */
  requests: RequestChoice[];
  /** Days Pestec already reported with its own form, so an invoice doesn't count the same bait twice. */
  formVisits: Array<{ requestNumber: string; dateResponded: string }>;
};

export type PestecImportBatchResult = {
  visitsCreated: number;
  locationsCreated: number;
  skippedDuplicates: number;
  notesCreated: number;
  mosquitoAlertsSent: number;
  failed: Array<{ requestNumber: string; dateResponded: string; error: string }>;
};

const FORM_VERSION = 2;

const SAVED_ROWS_PAGE = 1_500;

/** Request numbers, newest request first, a page at a time. */
const REQUEST_NUMBERS = `
  SELECT TRIM("requestNumber") AS "requestNumber", "locationOfSewer" AS address, created_at AS "createdAt", "sentToPestecAt" AS "sentToPestecAt"
  FROM "SewerBaitingRequests"
  WHERE TRIM(COALESCE("requestNumber", '')) <> ''
  ORDER BY created_at DESC, id
  LIMIT ${SAVED_ROWS_PAGE} OFFSET $1::int
`;

async function loadRequests(): Promise<RequestChoice[]> {
  const requests = new Map<string, RequestChoice>();
  for (let offset = 0; ; offset += SAVED_ROWS_PAGE) {
    const { rows } = await zite.sql({ query: REQUEST_NUMBERS, params: [offset] });
    for (const row of rows) {
      const requestNumber = normalizeRequestNumber(String(row.requestNumber ?? ''));
      if (requestNumber && !requests.has(requestNumber)) requests.set(requestNumber, { requestNumber, address: String(row.address ?? '').trim(), day: earliestVisitDay({ createdAt: row.createdAt as string | null, sentToPestecAt: row.sentToPestecAt as string | null }) });
    }
    if (rows.length < SAVED_ROWS_PAGE) break;
  }
  return [...requests.values()];
}

/** An invoice comes within weeks of the work, so the newest reports are enough. */
const FORM_VISITS = `
  SELECT DISTINCT TRIM(r."requestNumber") AS "formRequest", to_char(v."dateResponded", 'YYYY-MM-DD') AS "dateResponded"
  FROM "PestecTreatmentVisits" v
  JOIN "PestecTreatmentVisitsSewerBaitingRequests" vr ON vr."pestecTreatmentVisitsId" = v.id
  JOIN "SewerBaitingRequests" r ON r.id = vr."sewerBaitingRequestsId"
  WHERE v."submissionKey" IS NULL OR (v."submissionKey" NOT LIKE 'csv-%' AND v."submissionKey" NOT LIKE 'inv-%')
  ORDER BY 2 DESC NULLS LAST
  LIMIT ${SAVED_ROWS_PAGE}
`;

/** Every location row an import saved, newest visit first, with what is needed to tell whether its visit is finished. */
export const savedImportRows = () => `
  SELECT TRIM(v."submissionKey") AS "submissionKey", to_char(v."dateResponded", 'YYYY-MM-DD') AS "dateResponded",
    v."mosquitoAlertSentAt" IS NOT NULL AS "alertSent",
    EXISTS (SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" ar WHERE ar."pestecTreatmentVisitsId" = v.id) AS "hasRequest",
    (
      NOT EXISTS (
        SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" vr
        JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = vr."sewerBaitingRequestsId"
        WHERE vr."pestecTreatmentVisitsId" = v.id
      )
      OR EXISTS (SELECT 1 FROM "ComplaintNotes" n WHERE n."submissionKey" = 'pestec-' || TRIM(v."submissionKey"))
    ) AS "noteSaved",
    loc.location AS location, loc."structureType" AS "structureType", loc."structureId" AS "structureId", ${pucIdSql()} AS "pucId", loc.treated AS treated,
    loc."baitProduct" AS "baitProduct", loc."baitPlaced" AS "baitPlaced", loc."baitConsumed" AS "baitConsumed", loc."baitUnit" AS "baitUnit", ${undilutedOzSql()} AS "undilutedOz",
    loc."baitEaten" AS "baitEaten", loc."reasonNotBaited" AS "reasonNotBaited", loc."evidenceOfActivity" AS "evidenceOfActivity", loc.obstructed AS obstructed,
    loc."obstructionTypes" AS "obstructionTypes", loc."obstructionNotes" AS "obstructionNotes", loc."missingHardware" AS "missingHardware",
    loc."hardwareReplaced" AS "hardwareReplaced", loc."standingWater" AS "standingWater", loc."mosquitoesSeen" AS "mosquitoesSeen",
    loc."mosquitoLevel" AS "mosquitoLevel", loc.notes AS notes, loc.latitude AS latitude, loc.longitude AS longitude
  FROM "PestecTreatmentVisits" v
  JOIN "PestecTreatmentLocationsPestecTreatmentVisits" lv ON lv."pestecTreatmentVisitsId" = v.id
  JOIN "PestecTreatmentLocations" loc ON loc.id = lv."pestecTreatmentLocationsId"
  WHERE v."submissionKey" LIKE 'csv-%' OR v."submissionKey" LIKE 'inv-%'
  ORDER BY v.created_at DESC, loc.id
  LIMIT ${SAVED_ROWS_PAGE} OFFSET $1::int
`;

/**
 * When Pestec was there, as a time on that San Francisco day (noon or 1 PM). The file gives only the day.
 * A visit today isn't stamped later than now.
 */
const visitTime = (day: string, now: string) => {
  const time = `${day}T20:00:00.000Z`;
  return time < now ? time : now;
};
const pickTime = (which: 'first' | 'last', saved: string | null | undefined, time: string) =>
  saved && (which === 'first' ? Date.parse(saved) <= Date.parse(time) : Date.parse(saved) >= Date.parse(time)) ? saved : time;

const isRecent = (day: string) => day >= addDays(sfDayOf(new Date()), -MOSQUITO_ALERT_DAYS);

/**
 * A visit whose import stopped part way, or whose mosquito alert didn't send, isn't finished, so the same file can be imported
 * again. Rows this misses, past the last page, are still caught when the import runs.
 */
async function loadSavedVisits(): Promise<SavedPestecVisit[]> {
  const visits = new Map<string, SavedPestecVisit>();
  for (let offset = 0; offset < 15_000; offset += SAVED_ROWS_PAGE) {
    const { rows } = await zite.sql({ query: savedImportRows(), params: [offset] });
    for (const row of rows) {
      const submissionKey = String(row.submissionKey ?? '');
      const visit = visits.get(submissionKey) ?? { submissionKey, finished: Boolean(row.noteSaved), rows: [] };
      visit.rows.push(rowCode(row));
      if (mosquitoFound({ mosquitoesSeen: row.mosquitoesSeen ? String(row.mosquitoesSeen) : null }) && row.hasRequest && !row.alertSent && isRecent(String(row.dateResponded ?? ''))) visit.finished = false;
      visits.set(submissionKey, visit);
    }
    if (rows.length < SAVED_ROWS_PAGE) break;
  }
  return [...visits.values()];
}

export async function loadPestecCsvImportContext(user: {
  id: string;
  email: string;
}): Promise<PestecCsvImportContext> {
  await requireSupervisor(user, 'import Pestec treatment data');

  const [requests, savedVisits, formVisits] = await Promise.all([
    loadRequests(),
    loadSavedVisits(),
    zite.sql({ query: FORM_VISITS, params: [] }),
  ]);

  return {
    knownRequestNumbers: requests.map(item => item.requestNumber),
    savedVisits,
    requests,
    formVisits: formVisits.rows.map(row => ({ requestNumber: normalizeRequestNumber(String(row.formRequest ?? '')), dateResponded: String(row.dateResponded ?? '') })),
  };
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

type AlertPlace = Pick<NormalizedPestecLocationImport, 'location' | 'structureType' | 'structureId' | 'pucId' | 'latitude' | 'longitude' | 'standingWater' | 'mosquitoesSeen' | 'mosquitoLevel'>;

/** The email Pestec's own form sends. The time is stamped only once it went out, so importing the file again retries it. */
async function sendMosquitoAlert(request: SewerBaitingRequestsRecordType, requestNumber: string, visitId: string, visit: NormalizedPestecVisitImport, places: AlertPlace[]) {
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Mosquito alerts' }, limit: 100 });
  const to = [...new Set(records.map(item => item.email?.trim().toLowerCase()).filter((email): email is string => Boolean(email)))];
  const submission: Submission = {
    visit: { visitType: visit.visitType, dateResponded: visit.dateResponded, pestecTechnician: visit.pestecTechnician, overallNotes: '', photos: [] },
    locations: places.map(place => alertRow(place)),
  };
  const pin = panelPin(request, submission.locations);
  const result = await sendOutgoingEmail({
    to: to.length ? to : [MOSQUITO_ALERT_FALLBACK],
    subject: pestecMosquitoSubject(request, requestNumber),
    html: pestecMosquitoEmail(request, requestNumber, submission, await emailMapImage(pin.latitude, pin.longitude)),
    // Rows added to the visit later need a key of their own, or the mail service drops the email as a repeat.
    idempotencyKey: `pestec-mosquito-${visitId}-${places.map(place => rowCode(place).all).sort().join('')}`.slice(0, 200),
  });
  if (!result.success) throw new Error(`Mosquito alert not accepted: ${(result.warnings ?? []).join('; ')}`);
  await zite.pestecTreatmentVisits.update({ id: visitId, record: { mosquitoAlertSentAt: new Date().toISOString() } });
}

/** The email prints only where the mosquitoes were and how many, so the bait answers stay blank. */
const alertRow = (place: AlertPlace) => ({
  ...emptyLocation({ location: place.location, structureType: place.structureType, structureId: place.structureId ?? '', pucId: place.pucId ?? '' }),
  latitude: place.latitude ?? null, longitude: place.longitude ?? null,
  standingWater: place.standingWater ?? null, mosquitoesSeen: place.mosquitoesSeen, mosquitoLevel: place.mosquitoLevel ?? null,
}) as Submission['locations'][number];

/** Saves invoice sightings idempotently after their treatment-location rows exist. */
async function saveInvoiceObservations(visit: NormalizedPestecVisitImport, visitId: string) {
  if (!isInvoiceKey(visit.submissionKey) || !visit.locations.some(location => location.observedPests?.length)) return;
  const { records: locations } = await zite.pestecTreatmentLocations.findAll({
    filters: { visit: visitId }, fields: ['rowKey'], limit: MAX_VISIT_LOCATIONS,
  });
  const locationIdByRowKey = new Map(locations.map(location => [location.rowKey ?? '', location.id]));
  const mosquitoes: Parameters<typeof zite.pestecMosquitoObservations.bulkCreate>[0]['records'] = [];
  const cockroaches: Parameters<typeof zite.pestecCockroachObservations.bulkCreate>[0]['records'] = [];
  const copies = new Map<string, number>();

  for (const location of visit.locations) {
    const code = rowCode(location).all;
    const copy = copies.get(code) ?? 0;
    copies.set(code, copy + 1);
    const rowKey = `${visit.submissionKey}:${code}:${copy}`;
    const locationId = locationIdByRowKey.get(rowKey);
    if (!location.observedPests?.length) continue;
    if (!locationId) throw new Error('An invoice sighting could not be linked to its saved treatment location.');
    const base = {
      observedOn: visit.dateResponded,
      pestecTreatmentVisit: [visitId],
      pestecTreatmentLocation: [locationId],
      invoiceEvidence: location.invoiceEvidence ?? '',
    };
    if (location.observedPests.includes('Mosquitoes')) mosquitoes.push({ ...base, observation: 'Mosquitoes observed', sourceKey: `${rowKey}:mosquitoes` });
    if (location.observedPests.includes('Cockroaches')) cockroaches.push({ ...base, observation: 'Cockroaches observed', sourceKey: `${rowKey}:cockroaches` });
  }

  for (let start = 0; start < mosquitoes.length; start += 100) {
    await zite.pestecMosquitoObservations.bulkCreate({ records: mosquitoes.slice(start, start + 100), matchOn: ['sourceKey'] });
  }
  for (let start = 0; start < cockroaches.length; start += 100) {
    await zite.pestecCockroachObservations.bulkCreate({ records: cockroaches.slice(start, start + 100), matchOn: ['sourceKey'] });
  }
}

export async function importPestecVisitsBatchServer(
  user: { id: string; email: string },
  visits: NormalizedPestecVisitImport[],
): Promise<PestecImportBatchResult> {
  await requireSupervisor(user, 'import Pestec treatment data');
  const catalog = await loadProductCatalog();

  const now = new Date().toISOString();
  const today = sfDayOf(now);

  let visitsCreated = 0;
  let locationsCreated = 0;
  let skippedDuplicates = 0;
  let notesCreated = 0;
  let mosquitoAlertsSent = 0;
  const failed: PestecImportBatchResult['failed'] = [];

  for (const visit of visits) {
    try {
      const fromInvoice = isInvoiceKey(visit.submissionKey);
      const request = await findRequestByNumber(visit.requestNumber);
      // Pestec's routine rounds answer no request. Only an invoice can say so.
      if (!request && (visit.requestNumber || !fromInvoice)) {
        failed.push({
          requestNumber: visit.requestNumber,
          dateResponded: visit.dateResponded,
          error: visit.requestNumber ? `No baiting request found with Request Number ${visit.requestNumber}.` : 'This visit has no Request Number.',
        });
        continue;
      }

      // The same rule as Pestec's own form. An invoice comes weeks after the work, when a newer request can be open there.
      const earliest = fromInvoice && request ? earliestVisitDay(request) : '';
      if (earliest && visit.dateResponded < earliest) {
        failed.push({ requestNumber: visit.requestNumber, dateResponded: visit.dateResponded, error: `This work was done before ${visit.requestNumber} was made (${earliest}). Pick another request, or Routine service.` });
        continue;
      }

      const complaintId = [request?.complaint ?? []].flat()[0];
      const existing = await zite.pestecTreatmentVisits.findOne({
        filters: { submissionKey: visit.submissionKey },
      });
      if (fromInvoice && existing && ([existing.baitingRequest ?? []].flat()[0] ?? '') !== (request?.id ?? '')) {
        failed.push({ requestNumber: visit.requestNumber, dateResponded: visit.dateResponded, error: 'This order is already saved with another answer for its baiting request. It was not changed.' });
        continue;
      }
      const [savedRows, note] = await Promise.all([
        existing ? zite.pestecTreatmentLocations.findAll({ filters: { visit: existing.id }, limit: MAX_VISIT_LOCATIONS }).then(res => res.records) : [],
        complaintId ? zite.complaintNotes.findOne({ filters: { submissionKey: `pestec-${visit.submissionKey}` } }) : undefined,
      ]);
      // Rows are matched by what they say, not by their place in the file: a file with only the fixed rows adds just those.
      const savedCodes = savedRows.map(row => rowCode({ ...row, undilutedOz: row.undilutedQtyOz }));
      // An invoice's order is saved whole. A number read or corrected another way the second time is not a new manhole.
      const orderSaved = fromInvoice && savedRows.length >= visit.locations.length;
      const { fresh, changed } = orderSaved ? { fresh: [], changed: [] } : compareWithSaved(visit.locations, savedCodes);
      if (fromInvoice && savedRows.length + fresh.length > visit.locations.length) {
        failed.push({ requestNumber: visit.requestNumber, dateResponded: visit.dateResponded, error: 'Part of this order is already saved with other answers. It was not changed.' });
        continue;
      }
      for (const row of changed) failed.push({ requestNumber: visit.requestNumber, dateResponded: visit.dateResponded, error: changedRowMessage(row) });

      const newMosquitoes = fresh.filter(mosquitoFound);
      const alertPlaces: AlertPlace[] = existing?.mosquitoAlertSentAt ? newMosquitoes : [...savedRows.filter(mosquitoFound) as AlertPlace[], ...newMosquitoes];
      // The alert email is about a request, so routine service doesn't send one.
      const alertDue = Boolean(request) && alertPlaces.length > 0 && isRecent(visit.dateResponded);
      // An earlier import can stop after saving the visit. Only a visit with all its steps done is a duplicate;
      // otherwise the steps left over run on the same visit (each one is keyed, so nothing is saved twice).
      const allSaved = Boolean(existing) && !fresh.length && (!complaintId || Boolean(note));
      const visitedAt = visitTime(visit.dateResponded, now);
      const requestNum = request?.requestNumber?.trim() || visit.requestNumber;
      const visitResult = existing ? { records: [existing] } : await zite.pestecTreatmentVisits.bulkCreate({
        records: [
          {
            visitLabel: `${requestNum || 'Routine service'} · ${visit.visitType} · ${visit.dateResponded}`,
            ...(request ? { baitingRequest: [request.id] } : {}),
            visitType: visit.visitType,
            dateResponded: visit.dateResponded,
            pestecTechnician: visit.pestecTechnician,
            overallNotes: visit.overallNotes || null,
            source: 'CSV import',
            reviewStatus: 'New',
            ...(fromInvoice ? { invoiceBaitTotal: visit.invoiceBaitTotal ?? null } : {}),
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

      const seen = new Map<string, number>();
      for (const code of savedCodes) seen.set(code.all, (seen.get(code.all) ?? 0) + 1);
      const locationRecords: Parameters<typeof zite.pestecTreatmentLocations.bulkCreate>[0]['records'] = [];
      for (const [index, loc] of fresh.entries()) {
        const code = rowCode(loc).all;
        const copy = seen.get(code) ?? 0;
        seen.set(code, copy + 1);
        const productId = loc.treated === 'Baited' ? contractorProductLink(catalog, loc.baitProduct, loc.baitUnit) : undefined;
        const siteId = await resolveTreatmentSite(contractorSiteCandidate(loc));
        locationRecords.push({
          ...(siteId ? { treatmentSite: [siteId] } : {}),
          location: loc.location,
          visit: [savedVisit.id],
          ...(request ? { baitingRequest: [request.id] } : {}),
          structureType: loc.structureType,
          structureId: loc.structureId || null,
          ...(archiveTablesOn() ? {} : { pucId: loc.pucId || null }),
          latitude: loc.latitude,
          longitude: loc.longitude,
          treated: loc.treated,
          baitProduct: loc.treated === 'Baited' ? loc.baitProduct || null : null,
          ...(productId ? { baitProductRecord: [productId] } : {}),
          baitPlaced: loc.treated === 'Baited' ? loc.baitPlaced : null,
          baitConsumed: loc.treated === 'Baited' ? loc.baitConsumed : null,
          baitUnit: loc.treated === 'Baited' ? loc.baitUnit : null,
          ...(archiveTablesOn() ? {} : { undilutedQtyOz: loc.treated === 'Baited' ? loc.undilutedOz ?? null : null }),
          baitEaten: loc.treated === 'Baited' ? loc.baitEaten : null,
          reasonNotBaited: loc.treated === 'Not baited' ? loc.reasonNotBaited ?? null : null,
          evidenceOfActivity: loc.evidenceOfActivity,
          obstructed: loc.obstructed,
          obstructionTypes: loc.obstructed ? loc.obstructionTypes : [],
          obstructionNotes: loc.obstructionNotes || null,
          missingHardware: loc.missingHardware,
          hardwareReplaced: loc.hardwareReplaced,
          standingWater: loc.standingWater,
          mosquitoesSeen: loc.mosquitoesSeen,
          mosquitoLevel: loc.mosquitoesSeen !== 'None' ? loc.mosquitoLevel : null,
          notes: loc.notes || null,
          sortOrder: savedRows.length + index + 1,
          rowKey: `${visit.submissionKey}:${code}:${copy}`,
        });
      }

      // Staff checked the visit without these rows, so it goes back on their list. "Needs follow-up" already is.
      // Clearing the alert time first means a failed email is still owed the next time the file is imported.
      if (savedRows.length && fresh.length) {
        await zite.pestecTreatmentVisits.update({
          id: savedVisit.id,
          record: {
            lastEditedAt: now,
            ...(newMosquitoes.length ? { mosquitoAlertSentAt: null } : {}),
            ...(savedVisit.reviewStatus === 'Reviewed' ? { reviewStatus: 'New' as const, reviewedBy: null, reviewedAt: null } : {}),
          },
        });
      }

      for (let start = 0; start < locationRecords.length; start += 100) {
        await zite.pestecTreatmentLocations.bulkCreate({ records: locationRecords.slice(start, start + 100), matchOn: ['rowKey'] });
      }
      if (fromInvoice) await saveInvoiceObservations(visit, savedVisit.id);
      if (allSaved && !alertDue) {
        if (!changed.length) skippedDuplicates += 1;
        continue;
      }
      if (request && !allSaved) await zite.sewerBaitingRequests.update({
        id: request.id,
        record: {
          pestecStatus: await loadPestecStatus(request, await loadRequestedPoints(request)),
          firstPestecResponseAt: pickTime('first', request.firstPestecResponseAt, visitedAt),
          lastPestecVisitAt: pickTime('last', request.lastPestecVisitAt, visitedAt),
          emailFirstOpenedAt: request.emailFirstOpenedAt ?? visitedAt,
          acknowledgedAt: request.acknowledgedAt ?? visitedAt,
        },
      });

      if (complaintId && !allSaved) {
        const everyRow = [...savedRows, ...fresh];
        const baitedCount = everyRow.filter(loc => loc.treated === 'Baited').length;
        const hasMosquitoes = everyRow.some(mosquitoFound);
        const noteText = [
          `Pestec ${visit.visitType.toLowerCase()} visit imported (${fromInvoice ? 'invoice' : 'CSV'}) for ${requestNum} on ${visit.dateResponded}.`,
          `${everyRow.length} location${everyRow.length === 1 ? '' : 's'} checked, ${baitedCount} baited.`,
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

      if (!allSaved) visitsCreated += 1;
      locationsCreated += locationRecords.length;

      // Last, and never a reason to lose the visit: the data is in, and importing the file again sends only the email.
      if (request && alertDue) {
        try {
          await sendMosquitoAlert(request, requestNum, savedVisit.id, visit, alertPlaces);
          mosquitoAlertsSent += 1;
        } catch (error) {
          console.error('Mosquito alert email failed.', error);
          failed.push({ requestNumber: visit.requestNumber, dateResponded: visit.dateResponded, error: 'The visit is saved, but its mosquito alert email did not send. Import this file again to retry the email.' });
        }
      }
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
    mosquitoAlertsSent,
    failed,
  };
}
