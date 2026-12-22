import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import { complaintAccess, isSupervisor, requireSupervisor } from './access.server';
import { findAllQueueIds, type QueueStatus } from './complaint-list.server';
import { findCrossStreet } from './cross-street.server';
import {
  buildComplaintsExportCsv,
  detectIntersection,
  extractSfZip,
} from './complaints-csv';
import type {
  ComplaintExportRow,
  CsvImportContext,
  GeocodeBatchItem,
  GeocodeBatchResult,
  ImportBatchResult,
  NormalizedComplaintImportRow,
  StaffMemberOption,
} from './complaints-csv.types';

const APP_ID = '4zm1c9duzo';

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

/** Load every existing normalized Complaint ID across all rows (including archived) in paginated chunks. */
export async function loadAllExistingComplaintIds(): Promise<string[]> {
  const ids: string[] = [];
  const chunk = 1_500;
  for (let offset = 0; offset < 15_000; offset += chunk) {
    const { rows } = await zite.sql({
      query: `SELECT TRIM("complaintId") AS cid FROM "Complaints" WHERE TRIM(COALESCE("complaintId", '')) <> '' ORDER BY id LIMIT ${chunk} OFFSET $1::int`,
      params: [offset],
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
  const [supervisor, staff, existingComplaintIds] = await Promise.all([
    isSupervisor(user.email),
    loadTeamDirectory(),
    loadAllExistingComplaintIds(),
  ]);
  return {
    currentUserId: user.id,
    currentUserName: user.name?.trim() || user.email,
    currentUserEmail: user.email,
    isSupervisor: supervisor,
    staff,
    existingComplaintIds,
  };
}

async function complaintsWithId(complaintId: string): Promise<string[]> {
  const { rows } = await zite.sql({
    query: `SELECT id FROM "Complaints" WHERE UPPER(TRIM("complaintId")) = UPPER($1) ORDER BY created_at, id`,
    params: [complaintId.trim()],
  });
  return rows.map(row => String(row.id));
}

/**
 * Link any existing unlinked Sewer Baiting Requests whose complaintIdEntered matches
 * this newly imported complaint (trimmed, case-insensitive). Updates complaint status
 * to Request Sent unless already Closed.
 */
async function linkOrphanedBaitingRequestsForImport(
  complaintNumber: string,
  complaintRecordId: string,
  currentStatus: string,
): Promise<number> {
  const trimmed = complaintNumber.trim();
  if (!trimmed) return 0;

  const { rows } = await zite.sql({
    query: `SELECT r.id::text AS id
      FROM "SewerBaitingRequests" r
      LEFT JOIN "ComplaintsSewerBaitingRequests" l ON l."sewerBaitingRequestsId" = r.id
      WHERE l."complaintsId" IS NULL
        AND UPPER(TRIM(COALESCE(r."complaintIdEntered", ''))) = UPPER($1)
      LIMIT 100`,
    params: [trimmed],
  });
  if (!rows.length) return 0;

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

  if (linked > 0 && currentStatus !== 'Closed' && currentStatus !== 'Request Sent') {
    try {
      await zite.complaints.update({
        id: complaintRecordId,
        record: { status: 'Request Sent' },
      });
    } catch (error) {
      console.warn('Could not update complaint status after linking baiting request.', complaintRecordId, error);
    }
  }

  return linked;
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
  };

  for (const row of rows) {
    try {
      const holders = await complaintsWithId(row.complaintId);
      if (holders.length > 0) {
        result.skippedDuplicates.push(row.complaintId);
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

      // Concurrent duplicate race protection: earliest row keeps the ID.
      const owners = await complaintsWithId(row.complaintId);
      if (owners.length > 1 && owners[0] !== created.id && owners.includes(created.id)) {
        await zite.complaints.delete({ id: created.id });
        result.skippedDuplicates.push(row.complaintId);
        continue;
      }

      // Insert split dated Complaint Notes.
      for (const note of row.notes) {
        const body = note.note.trim();
        if (!body) continue;
        try {
          await zite.complaintNotes.create({
            record: {
              complaint: [created.id],
              noteDate: note.noteDate || row.dateReceived || null,
              note: body,
              noteType: 'Field Note',
            },
          });
          result.notesCreated += 1;
        } catch (noteErr) {
          console.warn('Could not save imported complaint note.', created.id, noteErr);
        }
      }

      const linked = await linkOrphanedBaitingRequestsForImport(row.complaintId, created.id, row.status);
      result.linkedBaitingRequests += linked;

      result.created.push({
        id: created.id,
        complaintId: row.complaintId,
        address: row.address,
        crossStreet: row.crossStreet,
        zipCode: row.zipCode,
        isIntersection: row.isIntersection,
        needsGeocode: !hasCoords,
      });
    } catch (error) {
      result.failed.push({
        rowNumber: row.rowNumber,
        complaintId: row.complaintId,
        error: error instanceof Error ? error.message : 'Could not save complaint row.',
      });
    }
  }

  return result;
}

const STREET_ABBR: Record<string, string> = {
  STREET: 'ST', AVENUE: 'AVE', BOULEVARD: 'BLVD', DRIVE: 'DR', ROAD: 'RD',
  PLACE: 'PL', COURT: 'CT', LANE: 'LN', TERRACE: 'TER', ALLEY: 'ALY',
  HIGHWAY: 'HWY', CIRCLE: 'CIR', PLAZA: 'PLZ', PARKWAY: 'PKWY',
};

function normalizeSfStreetToken(street: string): string {
  return street
    .toUpperCase()
    .replace(/[.,']/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map(tok => STREET_ABBR[tok] ?? tok.replace(/^0+(?=\d)/, ''))
    .join(' ');
}

function escapeSoql(value: string): string {
  return value.replace(/'/g, "''");
}

type EasRow = {
  address?: string;
  zip_code?: string;
  parcel_number?: string;
  latitude?: string;
  longitude?: string;
};

type IntersectionLookupRow = {
  street_name_1?: string;
  street_name_2?: string;
  latitude?: string;
  longitude?: string;
};

/** Free DataSF lookup for SF street addresses (EAS ramy-di5m) and intersections (jfxm-zeee). */
async function geocodeViaDataSf(item: GeocodeBatchItem): Promise<{
  latitude: number;
  longitude: number;
  zipCode?: string;
  blockLot?: string;
  crossStreet?: string;
} | null> {
  const detected = detectIntersection(item.address, item.crossStreet);

  if (item.isIntersection || detected.isIntersection) {
    const s1 = normalizeSfStreetToken(detected.street1);
    const s2 = normalizeSfStreetToken(detected.street2);
    if (!s1 || !s2) return null;
    const base1 = s1.split(' ')[0] ?? s1;
    const base2 = s2.split(' ')[0] ?? s2;

    const url = new URL('https://data.sfgov.org/resource/jfxm-zeee.json');
    url.search = new URLSearchParams({
      $select: 'street_name_1,street_name_2,latitude,longitude',
      $where: `(upper(street_name_1) like '%${escapeSoql(base1)}%' AND upper(street_name_2) like '%${escapeSoql(base2)}%') OR (upper(street_name_1) like '%${escapeSoql(base2)}%' AND upper(street_name_2) like '%${escapeSoql(base1)}%')`,
      $limit: '10',
    }).toString();

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!response.ok) return null;
      const rows = (await response.json()) as IntersectionLookupRow[];
      const exact = rows.find(r => {
        const n1 = normalizeSfStreetToken(r.street_name_1 ?? '');
        const n2 = normalizeSfStreetToken(r.street_name_2 ?? '');
        return (n1 === s1 && n2 === s2) || (n1 === s2 && n2 === s1);
      }) ?? rows[0];
      const lat = Number(exact?.latitude);
      const lng = Number(exact?.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat > 37.6 && lat < 37.9 && lng < -122.3 && lng > -122.6) {
        return { latitude: lat, longitude: lng, crossStreet: detected.street2 };
      }
    } catch {
      return null;
    }
    return null;
  }

  // Street address lookup via DataSF Enterprise Addressing System (EAS).
  const stripped = item.address
    .replace(/,?\s*san\s+francisco\b.*$/i, '')
    .replace(/\s+ca\s*\d{5}(?:-\d{4}|\d{4})?$/i, '')
    .trim();
  const numAndStreet = /^(\d+[A-Za-z]?)\s+(.+)$/.exec(stripped);
  if (!numAndStreet) return null;

  const streetNum = numAndStreet[1] ?? '';
  const streetPart = normalizeSfStreetToken(numAndStreet[2] ?? '');
  const streetQuery = `${streetNum} ${streetPart}`.trim();
  const zipHint = extractSfZip('', item.address);

  const url = new URL('https://data.sfgov.org/resource/ramy-di5m.json');
  const whereParts = [`upper(address) = '${escapeSoql(streetQuery)}'`];
  if (zipHint) whereParts.push(`zip_code = '${escapeSoql(zipHint)}'`);
  url.search = new URLSearchParams({
    $select: 'address,zip_code,parcel_number,latitude,longitude',
    $where: whereParts.join(' AND '),
    $limit: '5',
  }).toString();

  const tryFetchEas = async (targetUrl: URL): Promise<EasRow | null> => {
    try {
      const response = await fetch(targetUrl, { signal: AbortSignal.timeout(4500) });
      if (!response.ok) return null;
      const rows = (await response.json()) as EasRow[];
      return rows[0] ?? null;
    } catch {
      return null;
    }
  };

  let hit = await tryFetchEas(url);
  if (!hit) {
    // Retry with LIKE prefix on street number + first street word (handles "15 Ave" -> "15TH AVE").
    const firstWord = streetPart.split(' ')[0] ?? '';
    const numOnly = streetNum.replace(/[A-Za-z]+$/, '');
    const fuzzyUrl = new URL('https://data.sfgov.org/resource/ramy-di5m.json');
    fuzzyUrl.search = new URLSearchParams({
      $select: 'address,zip_code,parcel_number,latitude,longitude',
      $where: `upper(address) like '${escapeSoql(numOnly)} ${escapeSoql(firstWord)}%'`,
      $limit: '5',
    }).toString();
    hit = await tryFetchEas(fuzzyUrl);
  }

  if (!hit) return null;
  const lat = Number(hit.latitude);
  const lng = Number(hit.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat <= 37.6 || lat >= 37.9 || lng >= -122.3 || lng <= -122.6) {
    return null;
  }

  let crossStreet = item.crossStreet || '';
  if (!crossStreet) {
    const cross = await findCrossStreet(lat, lng, numAndStreet[2]).catch(() => null);
    if (cross?.found) crossStreet = cross.crossStreet;
  }

  return {
    latitude: lat,
    longitude: lng,
    zipCode: hit.zip_code?.trim() || undefined,
    blockLot: hit.parcel_number?.trim() || undefined,
    crossStreet: crossStreet || undefined,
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
      const existing = await zite.complaints.findOne({ id: item.id, fields: ['assignedInspector', 'archived', 'zipCode', 'crossStreet', 'blockLot'] });
      if (!existing) return;
      const { canEdit } = await complaintAccess(user, existing);
      if (!canEdit) return;

      const geocoded = await geocodeViaDataSf(item);
      if (!geocoded) {
        needsPin.push(item);
        return;
      }

      const patch: Record<string, unknown> = {
        latitude: geocoded.latitude,
        longitude: geocoded.longitude,
        geocodeStatus: 'Mapped',
      };
      if (!existing.zipCode && geocoded.zipCode) patch.zipCode = geocoded.zipCode;
      if (!existing.crossStreet && geocoded.crossStreet) patch.crossStreet = geocoded.crossStreet;
      if (!existing.blockLot && geocoded.blockLot) patch.blockLot = geocoded.blockLot;

      await zite.complaints.update({ id: item.id, record: patch });
      mappedIds.push(item.id);
    } catch {
      needsPin.push(item);
    }
  }));

  return { mappedIds, needsPin };
}

export async function saveGeocodedBatchServer(
  user: { id: string; email: string },
  updates: Array<{ id: string; latitude: number; longitude: number; zipCode?: string; crossStreet?: string }>,
): Promise<{ updatedIds: string[] }> {
  const updatedIds: string[] = [];
  for (const item of updates) {
    if (item.latitude < 37.6 || item.latitude > 37.9 || item.longitude < -122.6 || item.longitude > -122.3) {
      continue;
    }
    const existing = await zite.complaints.findOne({ id: item.id, fields: ['assignedInspector', 'archived', 'zipCode', 'crossStreet'] });
    if (!existing) continue;
    const { canEdit } = await complaintAccess(user, existing);
    if (!canEdit) continue;

    const patch: Record<string, unknown> = {
      latitude: item.latitude,
      longitude: item.longitude,
      geocodeStatus: 'Mapped',
    };
    if (!existing.zipCode && item.zipCode?.trim()) patch.zipCode = item.zipCode.trim();
    if (!existing.crossStreet && item.crossStreet?.trim()) patch.crossStreet = item.crossStreet.trim();
    await zite.complaints.update({ id: item.id, record: patch });
    updatedIds.push(item.id);
  }
  return { updatedIds };
}

export async function exportFilteredComplaintsServer(
  user: { id: string; email: string },
  query: { who: 'mine' | 'all'; q: string; status: QueueStatus; sort: 'newest' | 'oldest' },
): Promise<{ csv: string; count: number; truncated: boolean }> {
  if (query.status === 'Archived') {
    await requireSupervisor(user, 'export archived complaints');
  }

  const maxRows = 5_000;
  const [ids, staff] = await Promise.all([
    findAllQueueIds({ ...query, userId: user.id }, maxRows + 1),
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

  if (ordered.length === 0 && exportIds.length > 0) {
    throw new ZiteError('INTERNAL_ERROR', 'Could not load complaints for CSV export.');
  }

  return {
    csv: buildComplaintsExportCsv(ordered),
    count: ordered.length,
    truncated,
  };
}
