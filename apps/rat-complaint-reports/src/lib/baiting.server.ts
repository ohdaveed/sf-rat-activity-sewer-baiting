import { ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { isSupervisor } from './access.server';
import { APP_ID, APP_URL } from './app-id';
import { formatFullDay } from './dates';
import { banner, emailButton, emailPage, escapeEmail, html, infoGrid, levelPill, placeCells, small, strong } from './email-layout';
import { spotInWords } from './email-map';
import { parseSignLevels, type SignLevelMap } from './sign-levels';
import { signLevelFields } from './sign-levels.server';
import { isEmailTestMode, sendOutgoingEmail } from './outgoing-email.server';
import { isTreatmentFailure } from './pesticide';
import { pesticideLines } from './pesticide.server';
import { loadPestecResponses } from './pestec-staff.server';
import { ensureRequestNumber, loadRequestAreas, loadRequestLocation, toPestecSpot } from './reports.server';
import { deleteRequestWithSupport, loadSupport } from './request-support.server';
import { canCover, supportSummary } from './source-request';
import { sfToday } from './complaint-status.server';
import { waitsForReview } from './activity-groups';
import { staffPestDetails } from './baiting-logic';
import type { PestDetails } from './pest-details';
import { activityRow } from './activity-row';
import { sfDayOf, addDays } from './pestec-timing';
import {
  BAITING_PAGE_SIZE,
  DUPLICATE_WINDOW_DAYS,
  baitingRequestsToCsv,
  encodeCatchBasinNotes,
  filterAndSortBaitingRows,
  findDuplicateBaitingMatches,
  isDeletableRequest,
  normalizePestsWithCatchBasin,
  parseCatchBasinNotes,
  type DuplicateCandidate,
  type ExistingBaitingSummary,
} from './baiting-logic';
import type {
  BaitingLevel,
  BaitingListFilters,
  BaitingPest,
  BaitingRequestDetail,
  BaitingRequestListRow,
  BaitingSign,
} from './baiting.types';

const LIST_LIMIT = 2000;
const MOSQUITO_ALERT_FALLBACK = 'david.arrizon@sfdph.org';

type AuthUser = { id: string; email: string; name?: string | null };

const text = (value: unknown) =>
  value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);

const maybeNum = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const stringList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return [value.trim()];
    }
  }
  return [];
};

const firstId = (value: unknown) => stringList(value)[0] ?? '';

async function loadStaffDirectory() {
  const { records } = await zite.auth.findAllUsers({
    appIds: [APP_ID],
    limit: 200,
    sort: [{ field: 'name', direction: 'asc' }],
  });
  const staff = records
    .map(user => ({ id: user.id, name: user.name?.trim() || user.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { staff, byId: new Map(staff.map(member => [member.id, member.name])) };
}

async function loadAllBaitingRows() {
  const [res, directory] = await Promise.all([
    zite.sql({
      query: `
        SELECT r.id::text AS id,
          r."requestNumber" AS "requestNumber",
          r."locationOfSewer" AS "locationOfSewer",
          r."crossStreet" AS "crossStreet",
          COALESCE(NULLIF(r."zipCode", ''), MIN(c."zipCode")) AS "zipCode",
          MIN(c.id::text) AS "complaintRecordId",
          MIN(c."complaintId") AS "complaintId",
          r."complaintIdEntered" AS "complaintIdEntered",
          r."observedRodentActivity" AS "observedRodentActivity",
          r."pestsObserved" AS "pestsObserved",
          r."otherActivity" AS "otherActivity",
          r."activityLevel" AS "activityLevel",
          r."treeWellsWithActivity" AS "treeWellsWithActivity",
          r."catchBasinsWithActivity" AS "catchBasinsWithActivity",
          r."requestedBy" AS "requestedBy",
          to_char(r."dateActivityObserved", 'YYYY-MM-DD') AS "dateActivityObserved",
          r.status AS status,
          r."pestecStatus" AS "pestecStatus",
        EXISTS (
          SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" bv
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" bl ON bl."pestecTreatmentVisitsId" = bv."pestecTreatmentVisitsId"
          JOIN "PestecTreatmentLocations" b ON b.id = bl."pestecTreatmentLocationsId"
          WHERE bv."sewerBaitingRequestsId" = r.id AND b.treated = 'Baited'
        ) AS "baited",
          r."sentToPestecAt" AS "sentToPestecAt",
          r."demoSentAt" AS "demoSentAt",
          r."lastEditedAt" AS "lastEditedAt",
          COALESCE(r."needsResend", false) AS "needsResend",
          r.latitude AS latitude,
          r.longitude AS longitude,
          r.created_at AS "createdAt"
        FROM "SewerBaitingRequests" r
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        GROUP BY r.id
        ORDER BY r."dateActivityObserved" DESC NULLS LAST, r.created_at DESC
        LIMIT ${LIST_LIMIT}
      `,
    }),
    loadStaffDirectory(),
  ]);

  const rows: BaitingRequestListRow[] = res.rows.map(raw => {
    const requestedById = firstId(raw.requestedBy);
    const otherActivity = text(raw.otherActivity);
    const catchBasin = parseCatchBasinNotes(otherActivity);
    const createdAt = text(raw.createdAt);
    const dateObserved = text(raw.dateActivityObserved).slice(0, 10) || (createdAt ? sfDayOf(createdAt) : '');
    return {
      id: text(raw.id),
      requestNumber: text(raw.requestNumber),
      locationOfSewer: text(raw.locationOfSewer),
      crossStreet: text(raw.crossStreet),
      zipCode: text(raw.zipCode),
      complaintRecordId: text(raw.complaintRecordId),
      complaintId: text(raw.complaintId),
      complaintIdEntered: text(raw.complaintIdEntered),
      observedRodentActivity: stringList(raw.observedRodentActivity),
      pestsObserved: stringList(raw.pestsObserved),
      otherActivity,
      otherActivityNote: catchBasin.otherActivityNote,
      cockroachesInCatchBasin: catchBasin.cockroachesInCatchBasin,
      mosquitoLarvaeInCatchBasin: catchBasin.mosquitoLarvaeInCatchBasin,
      activityLevel: text(raw.activityLevel),
      treeWellsWithActivity: maybeNum(raw.treeWellsWithActivity),
      catchBasinsWithActivity: maybeNum(raw.catchBasinsWithActivity),
      requestedById,
      requestedByName: directory.byId.get(requestedById) ?? 'Staff member',
      dateActivityObserved: dateObserved,
      status: text(raw.status) || 'Not sent',
      pestecStatus: text(raw.pestecStatus),
      baited: Boolean(raw.baited),
      sentToPestecAt: text(raw.sentToPestecAt),
      demoSentAt: text(raw.demoSentAt),
      lastEditedAt: text(raw.lastEditedAt),
      needsResend: Boolean(raw.needsResend),
      latitude: maybeNum(raw.latitude),
      longitude: maybeNum(raw.longitude),
      createdAt,
    };
  });

  return { rows, staff: directory.staff, truncated: res.truncated };
}

export async function listBaitingRequestsPage(filters: BaitingListFilters, userId: string, now = new Date()) {
  const { rows, staff, truncated } = await loadAllBaitingRows();
  const today = sfDayOf(now);
  const filtered = filterAndSortBaitingRows(rows, filters, userId, today);
  const start = filters.page * BAITING_PAGE_SIZE;
  return {
    records: filtered.slice(start, start + BAITING_PAGE_SIZE),
    total: filtered.length,
    page: filters.page,
    pageSize: BAITING_PAGE_SIZE,
    staff,
    truncated,
  };
}

export async function exportFilteredBaitingCsv(filters: Omit<BaitingListFilters, 'page'>, userId: string, now = new Date()) {
  const { rows } = await loadAllBaitingRows();
  const filtered = filterAndSortBaitingRows(rows, filters, userId, sfDayOf(now));
  return { csv: baitingRequestsToCsv(filtered), count: filtered.length };
}

export async function findDuplicateBaiting(candidate: DuplicateCandidate, now = new Date()) {
  const today = sfDayOf(now);
  const cutoff = addDays(today, -(DUPLICATE_WINDOW_DAYS - 1));
  const [res, directory] = await Promise.all([
    zite.sql({
      query: `
        SELECT r.id::text AS id,
          r."requestNumber" AS "requestNumber",
          r."locationOfSewer" AS "locationOfSewer",
          r."crossStreet" AS "crossStreet",
          MIN(c."complaintId") AS "complaintId",
          r."complaintIdEntered" AS "complaintIdEntered",
          to_char(r."dateActivityObserved", 'YYYY-MM-DD') AS "dateActivityObserved",
          r."requestedBy" AS "requestedBy",
          r.latitude AS latitude,
          r.longitude AS longitude,
          r.created_at AS "createdAt"
        FROM "SewerBaitingRequests" r
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        WHERE (r."dateActivityObserved" >= $1::date OR (r."dateActivityObserved" IS NULL AND r.created_at >= $1::date))
        GROUP BY r.id
        ORDER BY r."dateActivityObserved" DESC NULLS LAST, r.created_at DESC
        LIMIT 1000
      `,
      params: [cutoff],
    }),
    loadStaffDirectory(),
  ]);

  const existing: ExistingBaitingSummary[] = res.rows.map(raw => {
    const requestedById = firstId(raw.requestedBy);
    const createdAt = text(raw.createdAt);
    return {
      id: text(raw.id),
      requestNumber: text(raw.requestNumber),
      locationOfSewer: text(raw.locationOfSewer),
      crossStreet: text(raw.crossStreet),
      complaintId: text(raw.complaintId),
      complaintIdEntered: text(raw.complaintIdEntered),
      dateActivityObserved: text(raw.dateActivityObserved).slice(0, 10) || (createdAt ? sfDayOf(createdAt) : ''),
      requestedByName: directory.byId.get(requestedById) ?? 'Staff member',
      latitude: maybeNum(raw.latitude),
      longitude: maybeNum(raw.longitude),
    };
  });

  return findDuplicateBaitingMatches(candidate, existing, today);
}

async function findMatchingComplaint(complaintIdEntered: string) {
  const cleaned = complaintIdEntered.trim();
  if (!cleaned) return null;
  const { rows } = await zite.sql({
    query: `
      SELECT id::text AS id, "complaintId" AS "complaintId", status
      FROM "Complaints"
      WHERE NOT COALESCE("archived", false) AND UPPER(TRIM("complaintId")) = UPPER($1)
      ORDER BY created_at, id
      LIMIT 1
    `,
    params: [cleaned],
  });
  const row = rows[0];
  if (!row) return null;
  return { id: text(row.id), complaintId: text(row.complaintId), status: text(row.status) };
}

/** Auto-links any orphaned Baiting Requests whose Complaint ID Entered matches a newly created complaint. */
export async function linkOrphanedBaitingRequests(complaintId: string, complaintRecordId: string) {
  const cleaned = complaintId.trim();
  if (!cleaned) return 0;
  const { rows } = await zite.sql({
    query: `
      SELECT r.id::text AS id
      FROM "SewerBaitingRequests" r
      LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
      WHERE cl."sewerBaitingRequestsId" IS NULL
        AND UPPER(TRIM(COALESCE(r."complaintIdEntered", ''))) = UPPER($1)
      LIMIT 100
    `,
    params: [cleaned],
  });
  if (!rows.length) return 0;

  for (const row of rows) {
    await zite.sewerBaitingRequests.update({ id: text(row.id), record: { complaint: [complaintRecordId] } });
  }
  return rows.length;
}

export async function sendTechnicianMosquitoAlert(args: {
  requestId: string;
  requestNumber: string;
  /** What the technician recorded. Left out when only the catch basin switch was used. */
  found?: Omit<PestDetails, 'otherPest' | 'cockroachLocation'>;
  /** Set when larvae or pupae keep coming back to this catch basin. */
  repeats?: string[];
  /** The corner or side of the street, such as "NW corner". */
  exactSpot?: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  dateObserved: string;
  requesterName: string;
  requesterEmail: string;
  photos: Array<{ url: string; filename: string }>;
}) {
  try {
    const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Mosquito alerts' }, limit: 100 });
    const to = records.map(item => item.email?.trim()).filter((email): email is string => Boolean(email));
    const recipients = to.length ? to : [MOSQUITO_ALERT_FALLBACK];
    const stages = args.found?.mosquitoLifeStage ?? [];
    const source = args.found?.standingWaterSource ?? '';
    // Phones with the older form send no life stage, only that a catch basin had larvae.
    const inBasin = !stages.length || source.includes('Catch basin');
    const waits = !stages.length || isTreatmentFailure(source, stages);
    const level = args.found?.mosquitoLevel ?? '';
    const pesticide = args.found?.pesticide ?? '';
    // Not "treated": that is Pestec's work, and a catch basin still needs a supervisor after we apply pesticide.
    const applied = !stages.length ? '' : pesticide ? 'Pesticide applied' : 'No pesticide applied';
    const repeats = args.repeats?.map(line => `Repeat catch basin — ${spotInWords(line)}`) ?? [];
    const kind = args.repeats?.length ? 'Repeat mosquito activity' : 'Mosquito activity';
    const found = new Intl.ListFormat('en-US').format(stages.length ? stages.map(stage => stage.toLowerCase()) : ['larvae']);
    const headline = `${found.charAt(0).toUpperCase()}${found.slice(1)} found${inBasin ? ' in a catch basin' : ''}`;
    const day = formatFullDay(args.dateObserved);
    const reportType = args.found?.mosquitoReportType ?? '';
    const where = [args.location.trim(), spotInWords(args.exactSpot)].filter(Boolean).join(', ');
    const title = `${args.repeats?.length ? 'Repeat ' : ''}Mosquito Activity${inBasin ? ' in Catch Basin' : ''}${where ? ` at ${where}` : ''}`;
    const reporter = [args.requesterName && strong(args.requesterName), args.requesterEmail && small(args.requesterEmail)].filter(Boolean).join('<br>');
    const page = emailPage({
      preview: `${headline}${day ? ` on ${day}` : ''}.${waits ? ' Waiting in Review for a supervisor.' : ''}`,
      title,
      subtitle: `${headline}. ${waits ? 'This report is waiting in Review for a supervisor.' : 'This report is for your information.'}`,
      banner: banner(html(repeats.map(line => `<strong>&#9888; ${escapeEmail(line)}</strong>`).join('<br>')), 'amber'),
      body: infoGrid([
        ...placeCells(args),
        ['Date Seen', day],
        // One product on each line.
        ['Pesticide Applied', html(pesticide ? pesticide.split('; ').map(part => strong(part)).join('<br>') : applied ? strong(applied) : '')],
        ['Life Stages Observed', html([strong(stages.length ? stages.join(', ') : 'Larvae'), levelPill(level)].filter(Boolean).join('<br>'))],
        source ? ['Standing Water In', source] : ['Standing Water', args.found?.mosquitoStandingWater ?? ''],
        ['Report Type', reportType === 'Backdated report' ? html(`${strong(reportType)}<br>${small(`Received ${formatFullDay(sfToday())}`)}`) : reportType],
        ['Reported By', html(reporter)],
        ['Photos', args.photos.length ? `${args.photos.length} attached` : ''],
        ['Request Number', args.requestNumber],
      ])
        // The Mosquito reports page doesn't list records from the older form.
        + emailButton(`${APP_URL}/mosquito-reports${reportType ? `?report=${args.requestId}` : ''}`, reportType ? 'View this report' : 'Open mosquito reports'),
      footer: [to.length ? 'You get this email because your address is on the Mosquito alerts list in Settings.' : ''],
    });

    const result = await sendOutgoingEmail({
      to: recipients,
      subject: `${kind}${level ? ` (${level})` : ''}${args.requestNumber ? ` (${args.requestNumber})` : ''}: ${args.location}${applied ? `, ${applied.toLowerCase()}` : ''}`,
      html: page,
      attachments: args.photos.map(file => ({ filename: file.filename, url: file.url })),
      idempotencyKey: isEmailTestMode()
        ? `tech-mosquito-test-${args.requestId}-${Date.now()}`
        : `tech-mosquito-${args.requestId}`,
    });
    return result.success;
  } catch (error) {
    console.error('Could not send technician mosquito alert.', error);
    return false;
  }
}

export type UpdateBaitingInput = {
  id: string;
  locationOfSewer: string;
  crossStreet?: string;
  zipCode?: string;
  latitude?: number | null;
  longitude?: number | null;
  dateActivityObserved: string;
  complaintIdEntered?: string;
  observedRodentActivity: BaitingSign[];
  signLevels?: SignLevelMap;
  pestsObserved: BaitingPest[];
  otherActivityNote?: string;
  cockroachesInCatchBasin: boolean;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  activityLevel?: BaitingLevel | null;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  additionalInformation?: string;
  photosOrMaps?: Array<{ url: string; filename: string }>;
};

export async function loadBaitingRequestDetail(id: string, user: AuthUser): Promise<BaitingRequestDetail> {
  const [record, supervisor, directory, pestecVisits] = await Promise.all([
    zite.sewerBaitingRequests.findOne({ id }),
    isSupervisor(user.email),
    loadStaffDirectory(),
    loadPestecResponses([id]),
  ]);
  if (!record) throw new ZiteError('NOT_FOUND', 'No such baiting request.');

  const complaintLinkId = [record.complaint ?? []].flat()[0] as string | undefined;
  let linkedComplaint: { id: string; complaintId: string; address: string } | null = null;
  if (complaintLinkId) {
    const found = await zite.complaints.findOne({
      id: complaintLinkId,
      fields: ['complaintId', 'address', 'archived'],
    });
    if (found && (!found.archived || supervisor)) {
      linkedComplaint = {
        id: found.id,
        complaintId: found.complaintId ?? '',
        address: found.address ?? '',
      };
    }
  }

  const batchId = firstId(record.requestBatch);
  const [areas, location, batch, support] = await Promise.all([
    loadRequestAreas(record),
    loadRequestLocation(record),
    batchId ? zite.requestBatches.findOne({ id: batchId }) : undefined,
    loadSupport(id),
  ]);
  const pesticides = await pesticideLines(areas.map(area => area.id));
  const requestedById = firstId(record.requestedBy);
  const catchBasin = parseCatchBasinNotes(record.otherActivity);

  return {
    id: record.id,
    requestNumber: record.requestNumber ?? '',
    locationRecordId: location?.id ?? '',
    locationId: location?.locationId ?? '',
    batchNumber: batch?.batchNumber ?? '',
    locationOfSewer: record.locationOfSewer ?? '',
    crossStreet: record.crossStreet ?? '',
    zipCode: record.zipCode ?? '',
    latitude: record.latitude ?? null,
    longitude: record.longitude ?? null,
    dateActivityObserved: record.dateActivityObserved ?? '',
    complaintRecordId: linkedComplaint?.id ?? '',
    complaintId: linkedComplaint?.complaintId ?? '',
    complaintIdEntered: record.complaintIdEntered ?? '',
    complaintAddress: linkedComplaint?.address ?? '',
    activityAreaId: firstId(record.activityArea),
    observedRodentActivity: record.observedRodentActivity ?? [],
    signLevels: parseSignLevels(record.signLevels),
    pestsObserved: record.pestsObserved ?? [],
    otherActivity: record.otherActivity ?? '',
    otherActivityNote: catchBasin.otherActivityNote,
    cockroachesInCatchBasin: catchBasin.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: catchBasin.mosquitoLarvaeInCatchBasin,
    activityLevel: record.activityLevel ?? '',
    treeWellsWithActivity: record.treeWellsWithActivity ?? null,
    catchBasinsWithActivity: record.catchBasinsWithActivity ?? null,
    foodAndGarbageSources: record.foodAndGarbageSources ?? '',
    harborageSitesObserved: record.harborageSitesObserved ?? '',
    additionalInformation: record.additionalInformation ?? '',
    photosOrMaps: (record.photosOrMaps ?? []).map(file => ({
      url: file.url,
      filename: file.filename || file.originalName || 'attachment',
      mimeType: file.mimeType,
    })),
    requestedById,
    requestedByName: directory.byId.get(requestedById) ?? 'Staff member',
    status: record.status ?? 'Not sent',
    pestecStatus: record.pestecStatus ?? '',
    sentToPestecAt: record.sentToPestecAt ? String(record.sentToPestecAt) : '',
    demoSentAt: record.demoSentAt ? String(record.demoSentAt) : '',
    lastEditedAt: record.lastEditedAt ? String(record.lastEditedAt) : '',
    needsResend: Boolean(record.needsResend),
    resendCount: Number(record.resendCount ?? 0),
    pestecLinkVersion: Number(record.pestecLinkVersion ?? 1),
    pestecLinkExpiresAt: record.pestecLinkExpiresAt ? String(record.pestecLinkExpiresAt) : '',
    firstPestecResponseAt: record.firstPestecResponseAt ? String(record.firstPestecResponseAt) : '',
    lastPestecVisitAt: record.lastPestecVisitAt ? String(record.lastPestecVisitAt) : '',
    emailFirstOpenedAt: record.emailFirstOpenedAt ? String(record.emailFirstOpenedAt) : '',
    acknowledgedAt: record.acknowledgedAt ? String(record.acknowledgedAt) : '',
    closeReason: record.closeReason ?? '',
    createdAt: record.createdAt ?? '',
    pestecVisits,
    canManage: supervisor || requestedById === user.id,
    canSend: supervisor,
    activity: areas.map(area => ({ ...toPestecSpot(area), pestDetails: staffPestDetails({ ...area, pesticide: pesticides.get(area.id) }, area.pestsObserved ?? [], area.otherActivity ?? ''), id: area.id, technicianName: directory.byId.get(firstId(area.addedBy)) ?? 'Staff member', treat: area.treatmentPoint ?? '' })),
    sourceType: record.sourceType ?? '',
    areaFeet: record.areaFeet ?? null,
    exactSpot: record.exactSpot ?? '',
    supportSummary: supportSummary(support),
    supporting: support.map(spot => ({
      ...activityRow(spot), pestDetails: spot.pestDetails, id: spot.id, technicianName: spot.technicianName, treat: spot.treatmentPoint, waiting: waitsForReview(spot), coveredBy: spot.state === 'unsent' ? spot.coveredBy : null,
    })),
    canCover: supervisor && canCover({
      sent: Boolean(record.sentToPestecAt || record.demoSentAt),
      pestecStatus: record.pestecStatus ?? '',
      baited: pestecVisits.some(visit => visit.locations.some(place => place.treated === 'Baited')),
    }),
  };
}

export async function updateBaitingRequestRecord(input: UpdateBaitingInput, user: AuthUser) {
  const [existing, supervisor] = await Promise.all([
    zite.sewerBaitingRequests.findOne({ id: input.id }),
    isSupervisor(user.email),
  ]);
  if (!existing) throw new ZiteError('NOT_FOUND', 'No such baiting request.');
  const ownerId = firstId(existing.requestedBy);
  if (!supervisor && ownerId !== user.id) {
    throw new ZiteError('FORBIDDEN', 'Only the technician who filed this request or a supervisor can edit it.');
  }

  const levelFields = signLevelFields({ signs: input.observedRodentActivity, signLevels: input.signLevels, activityLevel: input.activityLevel });
  // A request can cover activity from several complaints, so its links change only when someone edits the ID.
  const linkedComplaints = await Promise.all([existing.complaint ?? []].flat().map(id => zite.complaints.findOne({ id, fields: ['complaintId'] })));
  const knownIds = [existing.complaintIdEntered, ...linkedComplaints.map(item => item?.complaintId)].map(value => value?.trim() ?? '');
  const complaintIdChanged = !knownIds.includes(input.complaintIdEntered?.trim() ?? '');
  const matchedComplaint = complaintIdChanged ? await findMatchingComplaint(input.complaintIdEntered ?? '') : null;
  // Larvae recorded before they had their own notice stay on file. The email leaves them out.
  const otherActivity = encodeCatchBasinNotes({
    cockroachesInCatchBasin: input.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: parseCatchBasinNotes(existing.otherActivity).mosquitoLarvaeInCatchBasin,
    otherActivityNote: input.otherActivityNote ?? '',
  });
  const pestsObserved = normalizePestsWithCatchBasin(input.pestsObserved, {
    cockroachesInCatchBasin: input.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: false,
  });
  const alreadySent = existing.status === 'Sent to Pestec' || Boolean(existing.sentToPestecAt);

  await zite.sewerBaitingRequests.update({
    id: input.id,
    record: {
      locationOfSewer: input.locationOfSewer.trim(),
      crossStreet: input.crossStreet?.trim() || null,
      zipCode: input.zipCode?.trim() || null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      dateActivityObserved: input.dateActivityObserved,
      ...(complaintIdChanged ? { complaint: matchedComplaint ? [matchedComplaint.id] : null } : {}),
      complaintIdEntered: input.complaintIdEntered?.trim() || null,
      observedRodentActivity: input.observedRodentActivity,
      pestsObserved,
      otherActivity: otherActivity || null,
      treeWellsWithActivity: input.treeWellsWithActivity ?? null,
      catchBasinsWithActivity: input.catchBasinsWithActivity ?? null,
      ...levelFields,
      foodAndGarbageSources: input.foodAndGarbageSources?.trim() || null,
      harborageSitesObserved: input.harborageSitesObserved?.trim() || null,
      additionalInformation: input.additionalInformation?.trim() || null,
      ...(input.photosOrMaps !== undefined ? { photosOrMaps: input.photosOrMaps } : {}),
      lastEditedAt: new Date().toISOString(),
      ...(alreadySent ? { needsResend: true } : {}),
    },
  });

  return { id: input.id, needsResend: alreadySent };
}

export async function deleteBaitingRequestRecord(id: string, user: AuthUser) {
  const [existing, supervisor] = await Promise.all([
    zite.sewerBaitingRequests.findOne({ id }),
    isSupervisor(user.email),
  ]);
  if (!existing) throw new ZiteError('NOT_FOUND', 'No such baiting request.');
  const ownerId = firstId(existing.requestedBy);
  if (!supervisor && ownerId !== user.id) {
    throw new ZiteError('FORBIDDEN', 'Only the technician who filed this request or a supervisor can delete it.');
  }
  if (!isDeletableRequest(existing)) {
    throw new ZiteError('BAD_REQUEST', 'Pestec already has this request, so it can’t be deleted. A supervisor can close it instead.');
  }
  await deleteRequestWithSupport(id);
  return { deleted: true };
}

export async function getMyWorkPhoneRecord(userId: string) {
  const { records } = await zite.technicianProfiles.findAll({ filters: { technician: userId }, limit: 1 });
  return { workPhone: records[0]?.workPhone?.trim() ?? '', profileId: records[0]?.id ?? '' };
}

export async function saveMyWorkPhoneRecord(userId: string, workPhone: string) {
  const cleaned = workPhone.trim();
  const { records } = await zite.technicianProfiles.findAll({ filters: { technician: userId }, limit: 1 });
  if (records[0]) {
    await zite.technicianProfiles.update({ id: records[0].id, record: { workPhone: cleaned || null } });
  } else if (cleaned) {
    await zite.technicianProfiles.create({ record: { technician: [userId], workPhone: cleaned } });
  }
  return { workPhone: cleaned };
}
