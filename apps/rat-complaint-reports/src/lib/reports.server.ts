import { ZiteError } from 'zitejs/start';
import { APP_ID, PESTEC_APP_URL } from './app-id';
import { isEmailTestMode, sendOutgoingEmail } from './outgoing-email.server';
import { activityRow, placeAddress } from './activity-row';
import { parseSignLevels, signLabels } from './sign-levels';
import { recordSerial, zite, type ComplaintsRecordType, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType, type ComplaintNotesRecordType } from './db.server';
import type { ComplaintSummary } from './reports.types';
import { buildPestecLinkUrl, signPestecLink } from './pestec-link.server';
import { PESTEC_LINK_DAYS, PESTEC_RESPONSE_TARGET_DAYS, sfDayOf, wasSentBefore } from './pestec-timing';
import { isTestRecipient } from './pestec-recipients';
import { isTestSending } from './test-sends.server';
import { sfToday } from './complaint-status.server';
import { isTestSendOnly, needsResend, parseCatchBasinNotes, pestecMayHave } from './baiting-logic';
import { formatFullDay } from './dates';
import { requestSentEmail } from './request-sent-email';
import { technicianEmails, uniqueEmails } from './staff-recipients.server';
import { baitingRequestEmail, requestRows, treatBy, type RequestSpot } from './baiting-request-email';
import { emailMapImage } from './email-map-image.server';
import { cleanAttachments } from './attachments';
import { groupByDate, isOldPoint, needsTreatment, OLD_POINT_PROBLEM, treatmentPointLabel, treatmentPointText } from './locations';
import { loadSupport } from './request-support.server';
import { areaInstruction, supportSummary } from './source-request';
import { staffPestDetails } from './baiting-logic';
import { isOtherPestsOnly } from './pest-details';
import { readCorrections } from './pesticide';
import { requestedPlaces, type Place } from './request-again';

export function toComplaintSummary(record: ComplaintsRecordType): ComplaintSummary {
  return {
    id: record.id,
    complaintId: record.complaintId ?? '',
    caseNumber: record._311CaseNumber ?? '',
    locationId: record.locationId ?? '',
    locationRecordId: [record.locationRecord ?? []].flat()[0] ?? '',
    dateReceived: record.dateReceived ?? '',
    locationType: record.locationType ?? '',
    address: record.address ?? '',
    crossStreet: record.crossStreet ?? '',
    unitNumber: record.unitNumber ?? '',
    blockLot: record.blockLot ?? '',
    censusTract: record.censusTract ?? '',
    zipCode: record.zipCode ?? '',
    latitude: record.latitude ?? null,
    longitude: record.longitude ?? null,
    complaintType: record.complaintType ?? '',
    methodReceived: record.methodReceived ?? '',
    facilityName: record.facilityName ?? '',
    facilityWebsite: record.facilityWebsite ?? '',
    facilityOwnership: record.facilityOwnership ?? '',
    facilityContactName: record.facilityContactName ?? '',
    facilityContactPhone: record.facilityContactPhone ?? '',
    facilityContactEmail: record.facilityContactEmail ?? '',
    assignedProgram: record.assignedProgram ?? '',
    assignedInspector: [record.assignedInspector ?? []].flat().filter(Boolean) as string[],
    dateAssigned: record.dateAssigned ?? '',
    complaintDetails: record.complaintDetails ?? '',
    status: record.status ?? 'Open',
    dateClosed: record.dateClosed ?? '',
    geocodeStatus: record.geocodeStatus ?? '',
    sourceDocuments: cleanAttachments(record.sourceDocuments ?? []),
    archived: Boolean(record.archived),
    createdAt: record.createdAt ?? '',
  };
}

export function toNoteView(note: ComplaintNotesRecordType) {
  return { id: note.id, noteDate: note.noteDate ?? '', note: note.note ?? '', noteType: note.noteType ?? 'Field Note', createdAt: note.createdAt ?? '' };
}

export function toActivityView(area: ActivityAreasRecordType, pesticide: string | null | undefined) {
  return {
    id: area.id,
    location: area.location ?? '',
    crossStreet: area.crossStreet ?? '',
    locationType: area.locationType ?? '',
    zipCode: area.zipCode ?? '',
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    details: area.details ?? '',
    treatmentPoint: area.treatmentPoint ?? '',
    exactSpot: area.exactSpot ?? '',
    pests: area.pestsObserved ?? [],
    pestDetails: staffPestDetails({ ...area, pesticide }, area.pestsObserved ?? [], area.otherActivity ?? ''),
    otherPestsOnly: !isRatArea(area),
    signsObserved: area.signsObserved ?? [],
    signLevels: parseSignLevels(area.signLevels),
    activityLevel: area.activityLevel ?? '',
    photos: cleanAttachments(area.photos ?? []),
    createdAt: area.createdAt ?? '',
    loggedAt: area.loggedAt ? String(area.loggedAt) : area.createdAt ?? '',
    noActivityObserved: Boolean(area.noActivityObserved),
    editCount: readCorrections(area.activityEdits).length,
  };
}

/** The logged activity behind a request. */
export async function loadRequestAreas(request: Pick<SewerBaitingRequestsRecordType, 'activityArea'>) {
  const ids = [request.activityArea ?? []].flat();
  const areas = await Promise.all(ids.map(id => zite.activityAreas.findOne({ id })));
  return areas.filter((area): area is ActivityAreasRecordType => Boolean(area));
}

const isRatArea = (area: ActivityAreasRecordType) => !isOtherPestsOnly({ pests: area.pestsObserved ?? [], signs: area.signsObserved ?? [], otherActivity: area.otherActivity ?? '' });

/** What Pestec sees about one logged pin. Notes, photos, technician names and complaints stay out. Mosquitoes have their own notice. */
export function toPestecSpot(area: ActivityAreasRecordType) {
  return activityRow({
    dateObserved: area.dateObserved ? String(area.dateObserved) : '',
    loggedAt: area.loggedAt ? new Date(area.loggedAt).toISOString() : '',
    pests: (area.pestsObserved ?? []).filter(pest => pest !== 'Mosquitoes'),
    signs: area.signsObserved ?? [],
    signLevels: parseSignLevels(area.signLevels),
    activityLevel: area.activityLevel ?? '',
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    location: area.location ?? '',
    crossStreet: area.crossStreet ?? '',
    zipCode: area.zipCode ?? '',
    exactSpot: area.exactSpot ?? '',
  });
}

export function toRequestView(request: SewerBaitingRequestsRecordType) {
  return {
    id: request.id,
    locationOfSewer: request.locationOfSewer ?? '',
    dateActivityObserved: request.dateActivityObserved ?? '',
    observedRodentActivity: request.observedRodentActivity ?? [],
    signLevels: parseSignLevels(request.signLevels),
    pestsObserved: request.pestsObserved ?? [],
    otherActivity: request.otherActivity ?? '',
    treeWellsWithActivity: request.treeWellsWithActivity ?? null,
    catchBasinsWithActivity: request.catchBasinsWithActivity ?? null,
    activityLevel: request.activityLevel ?? '',
    foodAndGarbageSources: request.foodAndGarbageSources ?? '',
    harborageSitesObserved: request.harborageSitesObserved ?? '',
    additionalInformation: request.additionalInformation ?? '',
    photosOrMaps: cleanAttachments(request.photosOrMaps ?? []),
    zipCode: request.zipCode ?? '',
    latitude: request.latitude ?? null,
    longitude: request.longitude ?? null,
    status: request.status ?? 'Not sent',
    sentToPestecAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '',
    demoSentAt: request.demoSentAt ? String(request.demoSentAt) : '',
    needsResend: needsResend(request),
    createdAt: request.createdAt ?? '',
    requestNumber: request.requestNumber ?? '',
    pestecStatus: request.pestecStatus ?? '',
    pestecLinkVersion: Number(request.pestecLinkVersion ?? 1),
    pestecLinkExpiresAt: request.pestecLinkExpiresAt ? String(request.pestecLinkExpiresAt) : '',
    firstPestecResponseAt: request.firstPestecResponseAt ? String(request.firstPestecResponseAt) : '',
    lastPestecVisitAt: request.lastPestecVisitAt ? String(request.lastPestecVisitAt) : '',
    emailFirstOpenedAt: request.emailFirstOpenedAt ? String(request.emailFirstOpenedAt) : '',
    acknowledgedAt: request.acknowledgedAt ? String(request.acknowledgedAt) : '',
    closeReason: request.closeReason ?? '',
  };
}

// Pestec replies go to the "Pestec replies" address in Settings (David Arrizon at launch).
// Zite allows one reply-to address, so the requesting technician is copied (Cc) instead.
const PESTEC_REPLY_TO_FALLBACK = 'david.arrizon@sfdph.org';

/** Ends every email to Pestec. */

async function pestecReplyTo() {
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec replies' }, limit: 5 });
  return records.map(record => record.email?.trim()).find((email): email is string => Boolean(email)) ?? PESTEC_REPLY_TO_FALLBACK;
}

/** Who a Pestec email goes to, and whether it is only a test. Every Pestec email uses this, so a test never reaches Pestec. */
export async function pestecAddresses() {
  const [recipients, alwaysCopied, replyTo] = await Promise.all([
    zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec' }, limit: 100 }),
    zite.emailRecipients.findAll({ filters: { recipientType: 'Always copied' }, limit: 100 }),
    pestecReplyTo(),
  ]);
  const saved = recipients.records.map(item => item.email?.trim()).filter((email): email is string => Boolean(email));
  // While a test address is saved, email goes only there.
  const testRecipients = saved.filter(isTestRecipient);
  const emails = testRecipients.length ? testRecipients : saved;
  // A test send (Mailtrap test mode, or a test address) never counts as sent, so it can still be sent for real later.
  const testMode = isEmailTestMode();
  const copy = (sender?: string) => {
    const taken = new Set(emails.map(email => email.toLowerCase()));
    const list = new Map<string, string>();
    // A test goes only to the test address, so nobody else is copied but the person who sent it.
    for (const address of [...(testRecipients.length ? [] : alwaysCopied.records.map(row => row.email?.trim())), sender]) {
      if (address && !taken.has(address.toLowerCase())) list.set(address.toLowerCase(), address);
    }
    return list.size ? [...list.values()] : undefined;
  };
  return { emails, replyTo, testMode, isTestSend: testMode || testRecipients.length > 0, copy };
}

/** Gives a request its readable number (SBR-year-sequence) the first time it is needed. */
export async function ensureRequestNumber(request: SewerBaitingRequestsRecordType) {
  if (request.requestNumber?.trim()) return request.requestNumber.trim();
  const row = await recordSerial('sewerBaitingRequests', request.id);
  if (!row) throw new Error('Baiting request not found when numbering it');
  // The year in San Francisco, so a request made on the evening of Dec 31 keeps that year.
  const year = sfDayOf(row.createdAt ?? new Date().toISOString()).slice(0, 4);
  const number = `SBR-${year}-${String(row.serial).padStart(5, '0')}`;
  await zite.sewerBaitingRequests.update({ id: request.id, record: { requestNumber: number } });
  return number;
}

/**
 * The signed "Report treatment results" link for a request. Resends reuse the same version, and the same
 * expiry unless it is too close, so the link Pestec already has keeps working; Revoke link bumps the version.
 * Returns null, and the email goes out without the button, until ZITE_PESTEC_LINK_SECRET is set.
 *
 * The first real send after a test starts a new version, so the link in the test email stops working.
 */
async function pestecLinkFor(request: SewerBaitingRequestsRecordType, isTestSend: boolean) {
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  if (!secret || secret.length < 32) {
    console.warn('ZITE_PESTEC_LINK_SECRET is not set (or shorter than 32 characters); the Pestec email goes out without the Report treatment results button.');
    return null;
  }
  const afterTest = !isTestSend && isTestSendOnly(request);
  const version = linkVersionOf(request) + (afterTest ? 1 : 0);
  const storedExpiry = request.pestecLinkExpiresAt && !afterTest ? new Date(String(request.pestecLinkExpiresAt)) : null;
  const daysLeft = storedExpiry ? (storedExpiry.getTime() - Date.now()) / 86_400_000 : 0;
  // The email gives a new due date, so a link that would stop before then gets more time. `firstSentAt` relies on how much.
  const base = storedExpiry && daysLeft > 0 ? storedExpiry.getTime() : Date.now();
  const expiresAt = new Date(base + (daysLeft > PESTEC_RESPONSE_TARGET_DAYS + 1 ? 0 : PESTEC_LINK_DAYS * 86_400_000));
  const exp = Math.floor(expiresAt.getTime() / 1000);
  const sig = await signPestecLink(secret, request.id, version, exp);
  return { url: buildPestecLinkUrl(PESTEC_APP_URL, { requestId: request.id, v: version, exp, sig }), version, expiresAt: new Date(exp * 1000).toISOString() };
}

/**
 * Pestec's form for a request, opened by a supervisor instead of from the email. Only while Pestec emails are tests.
 * It counts as a test send, so the link stops working and the request stays unsent once emails go out for real.
 */
export async function openTestReportForm(requestId: string): Promise<{ url: string }> {
  if (!(await isTestSending())) throw new ZiteError('CONFLICT', 'The report form can only be opened here while Pestec emails are tests.');
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) throw new ZiteError('NOT_FOUND', 'No such baiting request');
  if (request.pestecStatus === 'Closed') throw new ZiteError('CONFLICT', 'This request is closed.');
  if (pestecMayHave(request)) throw new ZiteError('CONFLICT', 'Pestec may already have this request, so its report has to come from them.');
  await ensureRequestNumber(request);
  const link = await pestecLinkFor(request, true);
  if (!link) throw new ZiteError('BAD_REQUEST', 'Pestec links are not set up yet. Add ZITE_PESTEC_LINK_SECRET in Zite under Secrets.');
  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: { demoSentAt: request.demoSentAt ?? new Date().toISOString(), pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt },
  });
  return { url: link.url };
}

const linkVersionOf = (request: Pick<SewerBaitingRequestsRecordType, 'pestecLinkVersion'>) => Number(request.pestecLinkVersion ?? 1) || 1;
const editedAt = (request: Pick<SewerBaitingRequestsRecordType, 'lastEditedAt'>) => (request.lastEditedAt ? new Date(String(request.lastEditedAt)).getTime() : 0);

async function findRequesterInfo(requestedBy: string | string[] | undefined) {
  const userId = [requestedBy ?? []].flat()[0];
  if (!userId) return { name: '', email: undefined as string | undefined, workPhone: '' };
  try {
    const [usersRes, profilesRes] = await Promise.all([
      zite.auth.findAllUsers({ appIds: [APP_ID], filters: { id: userId }, limit: 1 }),
      zite.technicianProfiles.findAll({ filters: { technician: userId }, limit: 1 }),
    ]);
    const user = usersRes.records[0];
    return {
      name: user?.name?.trim() || '',
      email: user?.email?.trim() || undefined,
      workPhone: profilesRes.records[0]?.workPhone?.trim() || '',
    };
  } catch (error) {
    console.error('Could not look up the requesting technician for the Pestec email.', error);
    return { name: '', email: undefined as string | undefined, workPhone: '' };
  }
}

export const NO_RATS_PROBLEM = 'Baiting requests are for rats and mice, and none were logged here. Mosquito larvae in a catch basin go to Pestec as a treatment failure notice.';

type RequestOutcome = { sent: boolean; reason: 'missing_report' | 'already_sent' | 'no_activity' | 'no_recipient' | 'send_failed' | 'test_inbox' | 'sent_not_saved' | 'sent' };
const nothingSent = (reason: Exclude<RequestOutcome['reason'], 'sent'>): RequestOutcome => ({ sent: false, reason });

/**
 * Pins that already went to Pestec on an earlier request. They are listed as history, not as new work.
 * A second request links only the pins to treat again, so on that one nothing is history. The Pestec app
 * has the same rule in `listRequestSpots` and `loadBaitingSites`.
 */
export async function earlierActivityIds(request: SewerBaitingRequestsRecordType, areas: ActivityAreasRecordType[]) {
  if (request.previousRequestId) return new Set<string>();
  const others = [...new Set(areas.flatMap(area => [area.sewerBaitingRequests ?? []].flat()))].filter(id => id !== request.id);
  if (!others.length) return new Set<string>();
  const { records } = await zite.sewerBaitingRequests.findAll({ filters: { id: { in: others } }, fields: ['sentToPestecAt', 'pestecLinkExpiresAt'], limit: 500 });
  const earlier = new Set(records.filter(record => wasSentBefore([record], request.createdAt)).map(record => record.id));
  return new Set(areas.filter(area => [area.sewerBaitingRequests ?? []].flat().some(id => earlier.has(id))).map(area => area.id));
}

/** The location behind a request, with the addresses linked to a street spot. */
export async function loadRequestLocation(request: Pick<SewerBaitingRequestsRecordType, 'locationRecord'>) {
  const id = [request.locationRecord ?? []].flat()[0];
  const location = id ? await zite.locations.findOne({ id }) : undefined;
  if (!location) return null;
  const linked = await Promise.all([location.nearbyLocations ?? []].flat().map(nearby => zite.locations.findOne({ id: nearby })));
  // A location that was archived or merged away since is not an address to send anyone to.
  const nearbyAddresses = [...linked.filter(item => item && !item.archived && !item.mergedIntoId).map(item => item?.address?.trim()), ...(location.otherNearbyAddresses ?? '').split('\n').map(line => line.trim())];
  return { id: location.id, locationId: location.locationId ?? '', nearbyAddresses: [...new Set(nearbyAddresses.filter((value): value is string => Boolean(value)))] };
}

/** How many of each thing there is to treat, such as "1 tree well burrow, 2 sewer manholes". */
const treatmentSummary = (points: readonly string[]) => (['Burrow', 'Catch basin', 'Sewer manhole'] as const)
  .flatMap(point => {
    const count = points.filter(value => value === point).length;
    return count ? [`${count} ${treatmentPointText(point)}${count === 1 ? '' : 's'}`] : [];
  })
  .join(', ');

/** The points this request asks Pestec to treat. Follows the Pestec form's own list, so both reach the same status. */
export async function loadRequestedPoints(request: SewerBaitingRequestsRecordType): Promise<Place[]> {
  const areas = await loadRequestAreas(request);
  const earlier = await earlierActivityIds(request, areas);
  return requestedPlaces(request, areas.map(area => ({ ...area, sentBefore: earlier.has(area.id), isRat: isRatArea(area) })));
}

/** Mosquitoes have their own notice, so they stay out. */
const pestsAndSigns = (pests: readonly string[] | undefined, signs: readonly string[] | undefined, levels: string | undefined) =>
  ({ pests: (pests ?? []).filter(pest => pest !== 'Mosquitoes'), signs: signLabels(signs ?? [], parseSignLevels(levels)) });

/** Everything one request adds to the email. */
async function prepareRequest(request: SewerBaitingRequestsRecordType, isTestSend: boolean) {
  // A pin logged without signs still counts as activity. Records without a group predate that rule.
  const logged = (await loadRequestAreas(request)).filter(area => !area.noActivityObserved);
  const activity = logged.filter(isRatArea);
  const noRats = isOtherPestsOnly({ pests: request.pestsObserved ?? [], signs: request.observedRodentActivity ?? [], otherActivity: request.otherActivity ?? '' });
  if (noRats || (logged.length > 0 && !activity.length && !request.sourceType)) {
    throw new ZiteError('BAD_REQUEST', `${request.requestNumber ? `${request.requestNumber}: ` : ''}${NO_RATS_PROBLEM}`);
  }
  if (!(request.pestsObserved?.length || request.observedRodentActivity?.length || request.sourceType || activity.some(area => area.groupKey))) return null;
  const [complaintRecords, requestNumber, link, location, earlier, support, mapImage] = await Promise.all([
    Promise.all([...new Set([request.complaint ?? []].flat())].map(id => zite.complaints.findOne({ id }))),
    ensureRequestNumber(request),
    pestecLinkFor(request, isTestSend),
    loadRequestLocation(request),
    earlierActivityIds(request, activity),
    loadSupport(request.id),
    emailMapImage(request.latitude, request.longitude),
  ]);
  const points = [request.sourceType ?? '', ...activity.filter(area => !earlier.has(area.id)).map(area => area.treatmentPoint ?? '')];
  // Saved before the app knew Pestec doesn't bait catch basins. One Pestec already has, or is asked about again, still goes out.
  if (points.some(isOldPoint) && !request.previousRequestId && !pestecMayHave(request)) {
    throw new ZiteError('BAD_REQUEST', `${requestNumber}: ${OLD_POINT_PROBLEM} Delete this request, ${isOldPoint(request.sourceType ?? '') ? 'then make a new one' : 'change what to treat in Review, then send it from there'}.`);
  }
  const treat = treatmentSummary(points);
  const address = placeAddress(request.locationOfSewer, request.crossStreet, request.zipCode);
  const spots: RequestSpot[] = activity.map(area => ({
    ...toPestecSpot(area), ...pestsAndSigns(area.pestsObserved, area.signsObserved, area.signLevels), treat: earlier.has(area.id) ? 'Sent before' : area.treatmentPoint ?? '',
  }));
  // A source placed on the map is a place to treat too, so the list matches the count.
  if (needsTreatment(request.sourceType ?? '')) {
    spots.unshift({
      date: request.dateActivityObserved ?? '', pests: [], signs: [], severity: request.activityLevel ?? '', treat: request.sourceType!, address,
      exactSpot: request.exactSpot ?? '', latitude: request.latitude ?? null, longitude: request.longitude ?? null,
    });
  }
  const { where, found, details, photos, fileCount } = requestRows(request, { requestNumber, location, supporting: supportSummary(support), mapImage, spots });
  return {
    request,
    requestNumber,
    link,
    treat,
    complaints: complaintRecords.filter(complaint => complaint !== undefined),
    isUpdate: Boolean(request.needsResend && request.sentToPestecAt),
    instruction: treat ? '' : areaInstruction(request),
    different: request.whatSDifferent ?? '',
    address: [request.locationOfSewer, request.zipCode].filter(Boolean).join(', '),
    where,
    found,
    details,
    photos,
    fileCount,
    spots: spots.map(spot => ({ ...spot, address: spot.address === address ? '' : spot.address })),
    hasActivity: activity.length > 0,
    attachments: (request.photosOrMaps ?? []).map(file => ({ filename: file.filename || file.originalName || 'activity-photo', url: file.url, contentType: file.mimeType })),
  };
}
type PreparedRequest = NonNullable<Awaited<ReturnType<typeof prepareRequest>>>;

/** Emails Pestec one saved request. Every request gets its own email, however many are sent at once. */
export async function sendRequestToPestec(requestId: string, senderId: string): Promise<RequestOutcome> {
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) return nothingSent('missing_report');
  // An edit or a revoked link asks for a resend, but closing the request ends that.
  if (request.pestecStatus === 'Closed') throw new ZiteError('CONFLICT', `${request.requestNumber || 'This request'} is closed, so it can’t be sent to Pestec.`);
  if (request.status === 'Sent to Pestec' && !request.needsResend) return nothingSent('already_sent');
  const addresses = await pestecAddresses();
  const [item, requester] = await Promise.all([
    prepareRequest(request, addresses.isTestSend),
    // The contact Pestec sees is the supervisor who sends it, never a technician who filed it.
    findRequesterInfo(senderId),
  ]);
  if (!item) return nothingSent('no_activity');
  const { emails, replyTo, testMode, isTestSend } = addresses;
  if (!emails.length) return nothingSent('no_recipient');
  // The supervisor gets the staff notice instead of a copy, which would hold Pestec's own buttons.
  const cc = addresses.copy();

  const subjectPrefix = `${isTestSend && !testMode ? '[Test] ' : ''}`;
  const { subject, html } = baitingRequestEmail({ ...item, requester });

  const firstSend = !isTestSend && request.status !== 'Sent to Pestec';
  if (firstSend) {
    try {
      await tryAgain(() => markSending(item));
    } catch (error) {
      console.error(`Request ${item.requestNumber} was not emailed, because the app could not save that it was going out.`, error);
      return nothingSent('send_failed');
    }
  }
  const notSent = async () => {
    if (firstSend) await tryAgain(() => unmarkSending(request)).catch(error => console.error(`Request ${item.requestNumber} was not emailed, but it still shows Needs resend.`, error));
    return nothingSent('send_failed');
  };
  // The key names the link in the email, so sending again after a save that failed repeats the same email.
  if (!isTestSend && item.link) item.request = { ...request, pestecLinkVersion: item.link.version };

  try {
    const result = await sendOutgoingEmail({
      to: emails,
      cc,
      replyTo,
      subject: `${subjectPrefix}${subject}`,
      html,
      attachments: item.attachments,
      // Test sends get their own key, so a later real send is never taken for a repeat of one.
      idempotencyKey: isTestSend ? `pestec-test-${testKeyOf(request)}` : `pestec-${sendKeyOf(item.request)}`,
    });
    if (!result.success) {
      console.error('Pestec activity email was not accepted by the sender.', result.warnings ?? []);
      return await notSent();
    }
    if (result.warnings?.length) console.warn('Pestec email warnings:', result.warnings);
  } catch (error) {
    console.error('Failed to send a Pestec inspection email.', error);
    return notSent();
  }
  // The email is out by now, so a record that fails to update is never reported as a failed send.
  const saved = await recordSend(item, isTestSend).then(() => true, error => {
    console.error(`Request ${item.requestNumber} was emailed, but its status was not updated.`, error);
    return false;
  });
  await tellStaff(item, requester, isTestSend).catch(error => console.error(`Request ${item.requestNumber} was sent, but staff were not told.`, error));
  if (isTestSend) return nothingSent('test_inbox');
  return saved ? { sent: true, reason: 'sent' } : nothingSent('sent_not_saved');
}

/**
 * Names one version of a request, so a repeated tap sends one email. A resend, an edit or a revoked link makes a new
 * one. Without the last two, a change made after an email that was never saved as sent would be taken for a repeat.
 */
const sendKeyOf = (request: SewerBaitingRequestsRecordType) => [request.id, request.resendCount ?? 0, linkVersionOf(request), editedAt(request)].join('-');
/** The same for a test, which changes only when it was last test sent. */
const testKeyOf = (request: SewerBaitingRequestsRecordType) => `${sendKeyOf(request)}-${request.demoSentAt ? new Date(String(request.demoSentAt)).getTime() : 0}`;

/** Tells the supervisor who sent the request and the Technician emails list. A test goes only to the sender. */
async function tellStaff(item: PreparedRequest, sender: { name: string; email?: string }, isTestSend: boolean) {
  const to = uniqueEmails([sender.email, ...(isTestSend ? [] : await technicianEmails())]);
  if (!to.length) return;
  const { subject, html } = requestSentEmail({ ...item, requestId: item.request.id, sentBy: sender.name, due: item.link ? treatBy() : '' });
  const result = await sendOutgoingEmail({
    to,
    subject: `${isTestSend ? '[Test] ' : ''}${subject}`,
    html,
    idempotencyKey: isTestSend ? `staff-sent-test-${testKeyOf(item.request)}` : `staff-sent-${sendKeyOf(item.request)}`,
  });
  if (!result.success) throw new Error((result.warnings ?? []).join('; ') || 'The email was not accepted.');
}

/** Pestec has the second request now, so the one they couldn't treat is done. A partly treated one stays Treated. */
async function closeAskedAgain(id: string, requestNumber: string) {
  const previous = await zite.sewerBaitingRequests.findOne({ id, fields: ['pestecStatus'] });
  if (previous?.pestecStatus !== 'Could not treat') return;
  await zite.sewerBaitingRequests.update({ id, record: { pestecStatus: 'Closed', closeReason: `Asked again on ${requestNumber}.` } });
}

/** Three tries in under a second. */
async function tryAgain(save: () => Promise<void>) {
  for (let left = 2; ; left -= 1) {
    try {
      return await save();
    } catch (error) {
      if (!left) throw error;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
}

/**
 * Saves that a first send to Pestec is starting, before the email goes. If the save after it fails, the request then
 * shows Needs resend instead of passing for one Pestec never got, and the link in the email works.
 * An earlier test send is cleared, because the Pestec app refuses the links of a request that was only test sent.
 */
async function markSending({ request, link }: PreparedRequest) {
  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: { needsResend: true, demoSentAt: null, ...(link && { pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt }) },
  });
}

/** The email was refused, so the request goes back to how it was. Not if another send of it got through meanwhile. */
async function unmarkSending(request: SewerBaitingRequestsRecordType) {
  const now = await zite.sewerBaitingRequests.findOne({ id: request.id });
  if (!now || now.status === 'Sent to Pestec') return;
  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: {
      needsResend: Boolean(request.needsResend), demoSentAt: request.demoSentAt ?? null,
      pestecLinkVersion: request.pestecLinkVersion ?? null, pestecLinkExpiresAt: request.pestecLinkExpiresAt ?? null,
    },
  });
}

async function recordSend({ request, requestNumber, link, complaints, isUpdate }: PreparedRequest, isTestSend: boolean) {
  const sentAt = new Date().toISOString();
  await tryAgain(async () => {
    // Sending takes a few seconds. Someone may have closed or edited the request, or revoked its link, since it was read.
    const now = await zite.sewerBaitingRequests.findOne({ id: request.id });
    if (!now) throw new Error('The request was deleted while its email was sending.');
    const revoked = linkVersionOf(now) !== linkVersionOf(request);
    const linkFields = link && !revoked ? { pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt } : {};
    await zite.sewerBaitingRequests.update({
      id: request.id,
      // A test send is not a Pestec referral: no Sent status, no response clock, no complaint note.
      // Record when it went so staff can see it, and keep the link details so the test email's form link works.
      record: isTestSend ? { demoSentAt: sentAt, ...linkFields } : {
        status: 'Sent to Pestec', sentToPestecAt: sentAt, needsResend: revoked || editedAt(now) !== editedAt(request), resendCount: (request.resendCount ?? 0) + 1,
        ...(now.pestecStatus ? {} : { pestecStatus: 'Awaiting Pestec' }),
        ...linkFields,
      },
    });
  });
  if (isTestSend) return;
  if (request.previousRequestId) {
    await closeAskedAgain(request.previousRequestId, requestNumber)
      .catch(error => console.error(`Request ${requestNumber} was sent, but the one before it was not closed.`, error));
  }
  // The complaint's own status stays as it is: it finishes with the inspection, not with this request (spec 4.5).
  const authorId = [request.requestedBy ?? []].flat()[0];
  await Promise.all(complaints.map(async complaint => {
    try {
      await zite.complaintNotes.create({
        record: {
          noteDate: sfToday(),
          note: isUpdate
            ? `Updated baiting request ${requestNumber} resent to Pestec (${request.locationOfSewer || 'location recorded'}).`
            : `Baiting request ${requestNumber} emailed to Pestec (${request.locationOfSewer || 'location recorded'}).`,
          complaint: [complaint.id],
          author: authorId ? [authorId] : null,
          noteType: 'System',
        },
      });
    } catch (error) {
      console.error(`Request ${requestNumber} was sent, but complaint ${complaint.id} did not get its note.`, error);
    }
  }));
}


/**
 * The email's two actions on the same signed link: Confirm receipt now (records Acknowledged At),
 * then Report treatment results after baiting. Opening either one records Email First Opened At.
 */
