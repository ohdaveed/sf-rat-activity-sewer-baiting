import { ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { isSupervisor } from './access.server';
import { parseSignLevels, type SignLevelMap } from './sign-levels';
import { signLevelFields } from './sign-levels.server';
import { isEmailTestMode, sendOutgoingEmail } from './outgoing-email.server';
import { loadPestecResponses } from './pestec-staff.server';
import { ensureRequestNumber, sendInspectionToPestecRecord } from './reports.server';
import { sfDayOf, addDays } from './pestec-timing';
import { statusAfterPestecSend } from './complaint-status.server';
import {
  BAITING_PAGE_SIZE,
  DUPLICATE_WINDOW_DAYS,
  baitingRequestsToCsv,
  encodeCatchBasinNotes,
  filterAndSortBaitingRows,
  findDuplicateBaitingMatches,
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

const APP_ID = '4zm1c9duzo';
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

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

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

/** Auto-links any orphaned Sewer Baiting Requests whose Complaint ID Entered matches a newly created complaint. */
export async function linkOrphanedBaitingRequests(complaintId: string, complaintRecordId: string, complaintStatus: string) {
  const cleaned = complaintId.trim();
  if (!cleaned) return 0;
  const { rows } = await zite.sql({
    query: `
      SELECT r.id::text AS id, r.status AS status
      FROM "SewerBaitingRequests" r
      LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
      WHERE cl."sewerBaitingRequestsId" IS NULL
        AND UPPER(TRIM(COALESCE(r."complaintIdEntered", ''))) = UPPER($1)
      LIMIT 100
    `,
    params: [cleaned],
  });
  if (!rows.length) return 0;

  let anySent = false;
  for (const row of rows) {
    const reqId = text(row.id);
    if (text(row.status) === 'Sent to Pestec') anySent = true;
    await zite.sewerBaitingRequests.update({ id: reqId, record: { complaint: [complaintRecordId] } });
  }
  if (anySent && complaintStatus !== statusAfterPestecSend(complaintStatus)) {
    await zite.complaints.update({ id: complaintRecordId, record: { status: statusAfterPestecSend(complaintStatus) } });
  }
  return rows.length;
}

async function sendTechnicianMosquitoAlert(args: {
  requestId: string;
  requestNumber: string;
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
    const hasPin = args.latitude !== null && args.longitude !== null;
    const mapUrl = hasPin ? `https://www.google.com/maps/search/?api=1&query=${args.latitude},${args.longitude}` : '';
    const locationLine = [args.location, args.crossStreet ? `Cross street: ${args.crossStreet}` : '', args.zipCode]
      .filter(Boolean)
      .join(' · ');
    const rows: Array<[string, string]> = [
      ['Request number', args.requestNumber],
      ['Location', locationLine || args.location],
      ['Date observed', args.dateObserved],
      ['Finding', 'Mosquito larvae observed in catch basin (technician field report)'],
      ['Reported by', [args.requesterName, args.requesterEmail].filter(Boolean).join(' · ')],
      ['GPS', hasPin ? `${args.latitude}, ${args.longitude}` : ''],
    ].filter(([, value]) => Boolean(value.trim())) as Array<[string, string]>;

    const htmlRows = rows
      .map(([label, value]) => {
        const rendered =
          label === 'GPS' && mapUrl
            ? `${escapeHtml(value)}<br><a href="${escapeHtml(mapUrl)}">Open in Google Maps</a>`
            : escapeHtml(value);
        return `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${escapeHtml(label)}</td><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;">${rendered}</td></tr>`;
      })
      .join('');

    const result = await sendOutgoingEmail({
      to: recipients,
      subject: `Mosquito larvae alert (${args.requestNumber}): ${args.location}`,
      html: `<h1 style="margin:0 0 10px;font-size:20px;">Mosquito larvae reported in catch basin</h1><p style="margin:0 0 16px;">An HHVC technician flagged mosquito larvae while filing a sewer baiting request.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${htmlRows}</table><p style="margin:16px 0 0;font-size:13px;">Field location only. Complainant details are never included.</p>`,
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

export type StandaloneBaitingInput = {
  submissionKey: string;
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
  mosquitoLarvaeInCatchBasin: boolean;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  activityLevel: BaitingLevel;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  additionalInformation?: string;
  photosOrMaps?: Array<{ url: string; filename: string }>;
  saveWithoutSending?: boolean;
};

export async function createStandaloneBaitingRequest(input: StandaloneBaitingInput, user: AuthUser) {
  const levelFields = signLevelFields({ signs: input.observedRodentActivity, signLevels: input.signLevels, activityLevel: input.activityLevel });
  const matchedComplaint = await findMatchingComplaint(input.complaintIdEntered ?? '');
  const otherActivity = encodeCatchBasinNotes({
    cockroachesInCatchBasin: input.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: input.mosquitoLarvaeInCatchBasin,
    otherActivityNote: input.otherActivityNote ?? '',
  });
  const pestsObserved = normalizePestsWithCatchBasin(input.pestsObserved, {
    cockroachesInCatchBasin: input.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: input.mosquitoLarvaeInCatchBasin,
  });
  const photos = input.photosOrMaps ?? [];

  const createdRes = await zite.sewerBaitingRequests.bulkCreate({
    records: [
      {
        locationOfSewer: input.locationOfSewer.trim(),
        crossStreet: input.crossStreet?.trim() || null,
        zipCode: input.zipCode?.trim() || null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        dateActivityObserved: input.dateActivityObserved,
        complaint: matchedComplaint ? [matchedComplaint.id] : null,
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
        photosOrMaps: photos,
        requestedBy: [user.id],
        status: 'Not sent',
        needsResend: false,
        resendCount: 0,
        lastEditedAt: new Date().toISOString(),
        submissionKey: input.submissionKey,
      },
    ],
    matchOn: ['submissionKey'],
  });
  const record = createdRes.records[0];
  if (!record) throw new ZiteError('CONFLICT', 'Could not save the baiting request.');

  const requestNumber = await ensureRequestNumber(record);
  const delivery = input.saveWithoutSending
    ? { sent: false as const, reason: 'saved_only' as const }
    : await sendInspectionToPestecRecord(record.id);

  let mosquitoAlertSent = false;
  if (input.mosquitoLarvaeInCatchBasin) {
    mosquitoAlertSent = await sendTechnicianMosquitoAlert({
      requestId: record.id,
      requestNumber,
      location: input.locationOfSewer.trim(),
      crossStreet: input.crossStreet?.trim() || '',
      zipCode: input.zipCode?.trim() || '',
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      dateObserved: input.dateActivityObserved,
      requesterName: user.name?.trim() || '',
      requesterEmail: user.email,
      photos,
    });
  }

  return {
    id: record.id,
    requestNumber,
    linkedComplaintId: matchedComplaint?.id ?? '',
    sent: delivery.sent,
    deliveryReason: delivery.reason,
    mosquitoAlertSent,
  };
}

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

  const requestedById = firstId(record.requestedBy);
  const catchBasin = parseCatchBasinNotes(record.otherActivity);

  return {
    id: record.id,
    requestNumber: record.requestNumber ?? '',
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
    createdAt: record.createdAt ?? '',
    pestecVisits,
    canManage: supervisor || requestedById === user.id,
  };
}

export type UpdateBaitingInput = Omit<StandaloneBaitingInput, 'submissionKey' | 'saveWithoutSending'> & {
  id: string;
};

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
  const matchedComplaint = await findMatchingComplaint(input.complaintIdEntered ?? '');
  const otherActivity = encodeCatchBasinNotes({
    cockroachesInCatchBasin: input.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: input.mosquitoLarvaeInCatchBasin,
    otherActivityNote: input.otherActivityNote ?? '',
  });
  const pestsObserved = normalizePestsWithCatchBasin(input.pestsObserved, {
    cockroachesInCatchBasin: input.cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin: input.mosquitoLarvaeInCatchBasin,
  });
  const alreadySent = existing.status === 'Sent to Pestec' || Boolean(existing.sentToPestecAt);
  const previouslyHadMosquito = parseCatchBasinNotes(existing.otherActivity).mosquitoLarvaeInCatchBasin;

  await zite.sewerBaitingRequests.update({
    id: input.id,
    record: {
      locationOfSewer: input.locationOfSewer.trim(),
      crossStreet: input.crossStreet?.trim() || null,
      zipCode: input.zipCode?.trim() || null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      dateActivityObserved: input.dateActivityObserved,
      complaint: matchedComplaint ? [matchedComplaint.id] : null,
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

  // If mosquito larvae were newly flagged during edit, send a mosquito alert once.
  let mosquitoAlertSent = false;
  if (input.mosquitoLarvaeInCatchBasin && !previouslyHadMosquito) {
    const requestNumber = await ensureRequestNumber(existing);
    mosquitoAlertSent = await sendTechnicianMosquitoAlert({
      requestId: existing.id,
      requestNumber,
      location: input.locationOfSewer.trim(),
      crossStreet: input.crossStreet?.trim() || '',
      zipCode: input.zipCode?.trim() || '',
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      dateObserved: input.dateActivityObserved,
      requesterName: user.name?.trim() || '',
      requesterEmail: user.email,
      photos: input.photosOrMaps ?? [],
    });
  }

  return { id: input.id, needsResend: alreadySent, mosquitoAlertSent };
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
  await zite.sewerBaitingRequests.delete({ id });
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
