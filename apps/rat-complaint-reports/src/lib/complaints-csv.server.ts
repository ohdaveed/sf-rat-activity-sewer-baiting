import { zite } from './db.server';
import { APP_ID } from './app-id';
import { autoLinkComplaint } from './locations.server';
import { ZiteError } from 'zitejs/start';
import { complaintAccess, isSupervisor, requireSupervisor } from './access.server';
import { findAllQueueIds, type QueueQuery } from './complaint-list.server';
import { sfToday, statusChange } from './complaint-status.server';
import { buildComplaintsExportCsv } from './complaints-csv';
import { dedupeComplaintIds, planBulkClose } from './queue-triage';
import type { ExistingComplaintMatch } from './batch-pdf-intake';
import type {
  ComplaintExportRow,
  CsvImportContext,
  GeocodeBatchItem,
  GeocodeBatchResult,
  ImportBatchResult,
  NormalizedComplaintImportRow,
  StaffMemberOption,
} from './complaints-csv.types';
import { isInSf } from './sf-bounds';
import { resolveSfLocation, type SfLocation } from './sf-location.server';
import { duplicate311CaseNumberMessage, find311CaseNumberConflict } from './complaint-case-number.server';


const SAFE_EXPORT_FIELDS = [
  'complaintId',
  '_311CaseNumber',
  'locationId',
  'dateReceived',
  'dateAssigned',
  'dateClosed',
  'locationType',
  'address',
  'crossStreet',
  'unitNumber',
  'blockLot',
  'zipCode',
  'latitude',
  'longitude',
  'complaintType',
  'methodReceived',
  'facilityName',
  'facilityOwnership',
  'assignedInspector',
  'complaintDetails',
  'status',
  'geocodeStatus',
  'archived',
] as const;

export async function loadTeamDirectory(): Promise<StaffMemberOption[]> {
  const { records } = await zite.auth.findAllUsers({
    appIds: [APP_ID],
    limit: 200,
    sort: [{ field: 'name', direction: 'asc' }],
  });
  return records.map(user => ({
    id: user.id,
    name: user.name ?? '',
    email: user.email ?? '',
  }));
}

/**
 * Every Complaint ID in the app, a page at a time. Archived ones are for supervisors only: a technician's row with an archived ID
 * is still skipped when the import runs.
 */
async function loadExistingComplaintIds(withArchived: boolean): Promise<string[]> {
  const ids: string[] = [];
  const chunk = 1_500;
  for (let offset = 0; offset < 15_000; offset += chunk) {
    const { rows } = await zite.sql({
      query: `SELECT TRIM("complaintId") AS cid FROM "Complaints" WHERE TRIM(COALESCE("complaintId", '')) <> '' AND ($2::boolean OR NOT COALESCE("archived", false)) ORDER BY id LIMIT ${chunk} OFFSET $1::int`,
      params: [offset, withArchived],
    });
    for (const row of rows) {
      const cid = String(row.cid ?? '').trim();
      if (cid) ids.push(cid);
    }
    if (rows.length < chunk) break;
  }
  return ids;
}

export async function loadCsvImportContext(user: { id: string; name?: string | null; email: string }): Promise<CsvImportContext> {
  const supervisor = await isSupervisor(user.email);
  const [staff, existingComplaintIds] = await Promise.all([loadTeamDirectory(), loadExistingComplaintIds(supervisor)]);
  return {
    currentUserId: user.id,
    currentUserName: user.name?.trim() || user.email,
    currentUserEmail: user.email,
    isSupervisor: supervisor,
    staff,
    existingComplaintIds,
  };
}

/**
 * Which of these IDs are taken, archived complaints included. A technician can't open an archived complaint, so its record ID is
 * left out and the queue shows no link to it.
 */
export async function findExistingComplaintIds(user: { email: string }, complaintIds: readonly string[]): Promise<Record<string, ExistingComplaintMatch>> {
  const wanted = [...new Set(complaintIds.map(id => id.trim().toUpperCase()).filter(Boolean))];
  if (!wanted.length) return {};
  const [supervisor, { rows }] = await Promise.all([
    isSupervisor(user.email),
    zite.sql({
      query: `
        SELECT c.id::text AS id, TRIM(c."complaintId") AS "complaintId", COALESCE(c."archived", false) AS archived
        FROM "Complaints" c
        WHERE UPPER(TRIM(COALESCE(c."complaintId", ''))) IN (
          SELECT jsonb_array_elements_text($1::jsonb)
        )
        ORDER BY c.created_at ASC, c.id ASC
      `,
      params: [JSON.stringify(wanted)],
    }),
  ]);
  const existing: Record<string, ExistingComplaintMatch> = {};
  for (const row of rows) {
    const complaintId = String(row.complaintId ?? '').trim();
    const key = complaintId.toUpperCase();
    if (!wanted.includes(key) || existing[key]) continue;
    existing[key] = { recordId: row.archived && !supervisor ? '' : String(row.id), complaintId };
  }
  return existing;
}

async function complaintsWithId(complaintId: string): Promise<string[]> {
  const { rows } = await zite.sql({
    query: `SELECT id FROM "Complaints" WHERE UPPER(TRIM("complaintId")) = UPPER($1) ORDER BY created_at, id`,
    params: [complaintId.trim()],
  });
  return rows.map(row => String(row.id));
}

/**
 * Link any existing unlinked Baiting Requests whose complaintIdEntered matches
 * this newly imported complaint (trimmed, case-insensitive). The complaint's status is left alone.
 */
async function linkOrphanedBaitingRequestsForImport(
  complaintNumber: string,
  complaintRecordId: string,
): Promise<{ linked: number; missed: number }> {
  const trimmed = complaintNumber.trim();
  if (!trimmed) return { linked: 0, missed: 0 };

  const { rows } = await zite.sql({
    query: `SELECT r.id::text AS id
      FROM "SewerBaitingRequests" r
      LEFT JOIN "ComplaintsSewerBaitingRequests" l ON l."sewerBaitingRequestsId" = r.id
      WHERE l."complaintsId" IS NULL
        AND UPPER(TRIM(COALESCE(r."complaintIdEntered", ''))) = UPPER($1)
      LIMIT 100`,
    params: [trimmed],
  });
  let linked = 0;
  for (const row of rows) {
    const reqId = String(row.id);
    try {
      await zite.sewerBaitingRequests.update({
        id: reqId,
        record: { complaint: [complaintRecordId] },
      });
      linked += 1;
    } catch (error) {
      console.warn('Could not link orphaned baiting request during CSV import.', reqId, error);
    }
  }

  return { linked, missed: rows.length - linked };
}

/** Takes back a complaint this import just made. Left behind without its notes, it would block importing the row again. */
async function undoImportedComplaint(id: string) {
  const { records } = await zite.complaintNotes.findAll({ filters: { complaint: id }, limit: 200 });
  for (const note of records) await zite.complaintNotes.delete({ id: note.id });
  await zite.complaints.delete({ id });
}

/** Saves the notes read from a complaint's PDF, all or none. If they can't be saved, the new complaint is taken back too. */
export async function saveInitialNotes(complaintId: string, records: Array<{ noteDate: string; note: string; author: string[] }>) {
  if (!records.length) return;
  try {
    await zite.complaintNotes.bulkCreate({ records: records.map(record => ({ ...record, complaint: [complaintId], noteType: 'Field Note' as const })) });
  } catch (error) {
    console.error('Could not save the notes of a new complaint.', complaintId, error);
    const undone = await undoImportedComplaint(complaintId).then(() => true, undoError => {
      console.error('Could not undo a complaint saved without its notes.', complaintId, undoError);
      return false;
    });
    throw new ZiteError('INTERNAL_ERROR', undone
      ? 'This complaint was not saved, because its notes could not be saved. Try again.'
      : 'The complaint is saved, but some of its notes may be missing. Open it from Complaints and add them by hand.');
  }
}

export async function importComplaintsBatchServer(
  user: { id: string; email: string },
  rows: NormalizedComplaintImportRow[],
): Promise<ImportBatchResult> {
  const [supervisor, staff] = await Promise.all([
    isSupervisor(user.email),
    loadTeamDirectory(),
  ]);
  const validStaffIds = new Set(staff.map(member => member.id));

  const result: ImportBatchResult = {
    created: [],
    skippedDuplicates: [],
    notesCreated: 0,
    linkedBaitingRequests: 0,
    failed: [],
    warnings: [],
  };

  for (const row of rows) {
    let unfinishedId = '';
    try {
      const holders = await complaintsWithId(row.complaintId);
      if (holders.length > 0) {
        result.skippedDuplicates.push(row.complaintId);
        continue;
      }
      const caseNumber = row.caseNumber.trim();
      if (await find311CaseNumberConflict(caseNumber)) {
        result.failed.push({ rowNumber: row.rowNumber, complaintId: row.complaintId, error: duplicate311CaseNumberMessage(caseNumber) });
        continue;
      }

      // Enforce assignment rules on the server: technicians always assign to themselves.
      const inspectorId = supervisor && validStaffIds.has(row.assignedInspectorId)
        ? row.assignedInspectorId
        : user.id;

      const hasCoords = row.latitude !== null && row.longitude !== null;
      const created = await zite.complaints.create({
        record: {
          complaintId: row.complaintId.trim(),
          _311CaseNumber: row.caseNumber.trim() || null,
          locationId: row.locationId.trim() || null,
          dateReceived: row.dateReceived || null,
          dateAssigned: row.dateAssigned || null,
          dateClosed: row.status === 'Closed' ? (row.dateClosed || null) : null,
          locationType: row.locationType,
          address: row.address.trim(),
          crossStreet: row.crossStreet.trim() || null,
          unitNumber: row.unitNumber.trim() || null,
          blockLot: row.blockLot.trim() || null,
          zipCode: row.zipCode.trim() || null,
          latitude: hasCoords ? row.latitude : null,
          longitude: hasCoords ? row.longitude : null,
          complaintType: row.complaintType,
          methodReceived: row.methodReceived || null,
          facilityName: row.facilityName.trim() || null,
          facilityOwnership: row.facilityOwnership.trim() || null,
          facilityContactName: row.facilityContactName.trim() || null,
          facilityContactPhone: row.facilityContactPhone.trim() || null,
          facilityContactEmail: row.facilityContactEmail.trim() || null,
          assignedProgram: 'Healthy Housing and Vector Control',
          assignedInspector: [inspectorId],
          complaintDetails: row.complaintDetails.trim(),
          status: row.status,
          geocodeStatus: hasCoords ? 'Mapped' : 'Needs Pin',
          sourceDocuments: [],
          archived: false,
        },
      });

      unfinishedId = created.id;

      // Catch a matching 311 Case # created after the pre-save check; remove this new duplicate.
      if (caseNumber && await find311CaseNumberConflict(caseNumber, created.id)) {
        await zite.complaints.delete({ id: created.id });
        unfinishedId = '';
        result.failed.push({ rowNumber: row.rowNumber, complaintId: row.complaintId, error: duplicate311CaseNumberMessage(caseNumber) });
        continue;
      }

      // Concurrent duplicate race protection: earliest row keeps the ID.
      const owners = await complaintsWithId(row.complaintId);
      if (owners.length > 1 && owners[0] !== created.id && owners.includes(created.id)) {
        await zite.complaints.delete({ id: created.id });
        result.skippedDuplicates.push(row.complaintId);
        continue;
      }

      // Insert split dated Complaint Notes.
      const notes = row.notes.filter(note => note.note.trim());
      if (notes.length) {
        await zite.complaintNotes.bulkCreate({
          records: notes.map(note => ({
            complaint: [created.id],
            noteDate: note.noteDate || row.dateReceived || null,
            note: note.note.trim(),
            noteType: 'Field Note' as const,
          })),
        });
      }
      unfinishedId = '';
      result.notesCreated += notes.length;

      // The complaint and its notes are safe now, so a missed link is something to report, not a reason to undo them.
      const { linked, missed } = await linkOrphanedBaitingRequestsForImport(row.complaintId, created.id).catch(error => {
        console.warn('Could not look for baiting requests to link during CSV import.', created.id, error);
        return { linked: 0, missed: 1 };
      });
      result.linkedBaitingRequests += linked;
      if (missed) {
        result.warnings.push({ rowNumber: row.rowNumber, complaintId: row.complaintId, error: 'The complaint is saved, but a baiting request with this Complaint ID may not be linked. Open the request and save it with this ID.' });
      }

      await autoLinkComplaint(created);

      result.created.push({
        id: created.id,
        complaintId: row.complaintId,
        address: row.address,
        crossStreet: row.crossStreet,
        zipCode: row.zipCode,
        isIntersection: row.isIntersection,
        // Rows that arrive with a pin still need their cross street and block/lot looked up.
        needsGeocode: !hasCoords || !row.crossStreet.trim() || (!row.isIntersection && !row.blockLot.trim()),
      });
    } catch (error) {
      let message = error instanceof Error ? error.message : 'Could not save complaint row.';
      if (unfinishedId) {
        message = await undoImportedComplaint(unfinishedId).then(
          () => `Not saved (${message}). Import this row again.`,
          undoError => {
            console.error('Could not undo a half-imported complaint.', unfinishedId, undoError);
            return `The complaint is saved, but some of its notes are missing (${message}). Add them by hand.`;
          },
        );
      }
      result.failed.push({ rowNumber: row.rowNumber, complaintId: row.complaintId, error: message });
    }
  }

  return result;
}

const LOCATION_FIELDS = ['assignedInspector', 'archived', 'address', 'zipCode', 'crossStreet', 'blockLot', 'latitude', 'longitude'] as const;

type SavedLocation = { zipCode?: string | null; crossStreet?: string | null; blockLot?: string | null };

/** The pin plus whichever location details the complaint does not have yet. */
function locationPatch(existing: SavedLocation, found: SfLocation) {
  return {
    latitude: found.latitude,
    longitude: found.longitude,
    geocodeStatus: 'Mapped' as const,
    ...(!existing.zipCode && found.zipCode ? { zipCode: found.zipCode } : {}),
    ...(!existing.crossStreet && found.crossStreet ? { crossStreet: found.crossStreet } : {}),
    ...(!existing.blockLot && found.blockLot ? { blockLot: found.blockLot } : {}),
  };
}

export async function geocodeComplaintsBatchServer(
  user: { id: string; email: string },
  items: GeocodeBatchItem[],
): Promise<GeocodeBatchResult> {
  const mappedIds: string[] = [];
  const needsPin: GeocodeBatchItem[] = [];

  await Promise.all(items.map(async item => {
    try {
      const existing = await zite.complaints.findOne({ id: item.id, fields: [...LOCATION_FIELDS] });
      if (!existing) return;
      const { canEdit } = await complaintAccess(user, existing);
      if (!canEdit) return;

      const found = await resolveSfLocation({
        address: item.address,
        crossStreet: existing.crossStreet || item.crossStreet,
        isIntersection: item.isIntersection,
        zipCode: existing.zipCode,
        blockLot: existing.blockLot,
        latitude: existing.latitude,
        longitude: existing.longitude,
      });
      if (!found) {
        needsPin.push(item);
        return;
      }

      await zite.complaints.update({ id: item.id, record: locationPatch(existing, found) });
      mappedIds.push(item.id);
    } catch {
      needsPin.push(item);
    }
  }));

  return { mappedIds, needsPin };
}

export async function saveGeocodedBatchServer(
  user: { id: string; email: string },
  updates: Array<{ id: string; latitude: number; longitude: number; zipCode?: string }>,
): Promise<{ updatedIds: string[] }> {
  const updatedIds: string[] = [];
  await Promise.all(updates.map(async item => {
    if (!isInSf(item.latitude, item.longitude)) return;
    const existing = await zite.complaints.findOne({ id: item.id, fields: [...LOCATION_FIELDS] });
    if (!existing) return;
    const { canEdit } = await complaintAccess(user, existing);
    if (!canEdit) return;

    // A pin that is already saved is never moved.
    const pin = {
      latitude: existing.latitude ?? item.latitude,
      longitude: existing.longitude ?? item.longitude,
    };
    const details = await resolveSfLocation({
      ...pin,
      address: existing.address ?? '',
      crossStreet: existing.crossStreet,
      blockLot: existing.blockLot,
    }).catch(() => null);
    // A ZIP from the row wins, but an empty one must not wipe out the ZIP the lookup found.
    const zipCode = item.zipCode?.trim();
    await zite.complaints.update({
      id: item.id,
      record: locationPatch(existing, { ...details, ...pin, ...(zipCode ? { zipCode } : {}) }),
    });
    updatedIds.push(item.id);
  }));
  return { updatedIds };
}

export async function exportFilteredComplaintsServer(
  user: { id: string; email: string },
  query: Omit<QueueQuery, 'userId' | 'page'> & { complaintIds?: readonly string[] },
): Promise<{ csv: string; count: number; truncated: boolean }> {
  const requestedIds = query.complaintIds ? dedupeComplaintIds(query.complaintIds) : null;
  if (!requestedIds && query.status === 'Archived') {
    await requireSupervisor(user, 'export archived complaints');
  }

  const maxRows = 5_000;
  const [canIncludeArchived, ids, staff] = await Promise.all([
    requestedIds ? isSupervisor(user.email) : Promise.resolve(query.status === 'Archived'),
    requestedIds ? Promise.resolve(requestedIds) : findAllQueueIds({ ...query, userId: user.id }, maxRows + 1),
    loadTeamDirectory(),
  ]);
  const truncated = ids.length > maxRows;
  const exportIds = truncated ? ids.slice(0, maxRows) : ids;

  if (!exportIds.length) {
    return { csv: buildComplaintsExportCsv([]), count: 0, truncated: false };
  }

  const staffMap = new Map(staff.map(member => [member.id, member.name || member.email]));
  const byId = new Map<string, ComplaintExportRow>();

  // Fetch non-PII fields only in chunks of 200.
  for (let i = 0; i < exportIds.length; i += 200) {
    const slice = exportIds.slice(i, i + 200);
    const { records } = await zite.complaints.findAll({
      filters: { id: { in: slice } },
      fields: [...SAFE_EXPORT_FIELDS],
      limit: slice.length,
    });
    for (const r of records) {
      if (requestedIds && r.archived && !canIncludeArchived) continue;
      const inspectorId = [r.assignedInspector ?? []].flat()[0] as string | undefined;
      byId.set(r.id, {
        complaintId: r.complaintId ?? '',
        caseNumber: r._311CaseNumber ?? '',
        locationId: r.locationId ?? '',
        address: r.address ?? '',
        crossStreet: r.crossStreet ?? '',
        unitNumber: r.unitNumber ?? '',
        zipCode: r.zipCode ?? '',
        blockLot: r.blockLot ?? '',
        locationType: r.locationType ?? '',
        complaintType: r.complaintType ?? '',
        methodReceived: r.methodReceived ?? '',
        status: r.status ?? 'Open',
        dateReceived: r.dateReceived ?? '',
        dateAssigned: r.dateAssigned ?? '',
        dateClosed: r.dateClosed ?? '',
        assignedInspectorName: inspectorId ? (staffMap.get(inspectorId) ?? '') : '',
        facilityName: r.facilityName ?? '',
        facilityOwnership: r.facilityOwnership ?? '',
        geocodeStatus: r.geocodeStatus ?? '',
        latitude: r.latitude ?? null,
        longitude: r.longitude ?? null,
        complaintDetails: r.complaintDetails ?? '',
        archived: Boolean(r.archived),
      });
    }
  }

  const ordered = exportIds.flatMap(id => {
    const row = byId.get(id);
    return row ? [row] : [];
  });

  if (!requestedIds && ordered.length === 0 && exportIds.length > 0) {
    throw new ZiteError('INTERNAL_ERROR', 'Could not load complaints for CSV export.');
  }

  return {
    csv: buildComplaintsExportCsv(ordered),
    count: ordered.length,
    truncated,
  };
}

export async function bulkCloseComplaintsServer(
  user: { id: string; email: string },
  complaintIds: readonly string[],
): Promise<{
  updatedCount: number;
  skippedArchivedCount: number;
  skippedAlreadyClosedCount: number;
  skippedUnauthorizedCount: number;
}> {
  const uniqueIds = dedupeComplaintIds(complaintIds);
  if (!uniqueIds.length) {
    return {
      updatedCount: 0,
      skippedArchivedCount: 0,
      skippedAlreadyClosedCount: 0,
      skippedUnauthorizedCount: 0,
    };
  }

  const [supervisor, { records }] = await Promise.all([
    isSupervisor(user.email),
    zite.complaints.findAll({
      filters: { id: { in: uniqueIds } },
      fields: ['archived', 'status', 'dateClosed', 'assignedInspector'],
      limit: uniqueIds.length,
    }),
  ]);

  const plan = planBulkClose(uniqueIds, records, { userId: user.id, isSupervisor: supervisor }, sfToday());

  for (let index = 0; index < plan.updates.length; index += 10) {
    const batch = plan.updates.slice(index, index + 10);
    await Promise.all(batch.map(item => zite.complaints.update({ id: item.id, record: statusChange('Closed', item.patch.dateClosed) })));
  }

  return {
    updatedCount: plan.updates.length,
    skippedArchivedCount: plan.skippedArchivedIds.length,
    skippedAlreadyClosedCount: plan.skippedAlreadyClosedIds.length,
    skippedUnauthorizedCount: plan.skippedUnauthorizedIds.length,
  };
}
