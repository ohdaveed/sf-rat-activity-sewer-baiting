import { ZiteError } from 'zitejs/start';
import { isEmailTestMode, sendOutgoingEmail } from './outgoing-email.server';
import { activityRow } from './activity-row';
import { parseSignLevels, signLabels } from './sign-levels';
import { zite, type ComplaintsRecordType, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType, type ComplaintNotesRecordType } from 'zitejs/db';
import type { ComplaintSummary } from './reports.types';
import { buildPestecLinkUrl, signPestecLink } from './pestec-link.server';
import { PESTEC_RESPONSE_TARGET_DAYS, sfDayOf } from './pestec-timing';
import { isTestRecipient } from './pestec-recipients';
import { sfToday } from './complaint-status.server';
import { parseCatchBasinNotes } from './baiting-logic';
import { formatFullDay } from './dates';
import { banner, emailButtons, emailPage, escapeEmail, fineNote, infoGrid, levelPill, mapLink, placeCard, placeCells, sectionHeading, small, strong, type Text } from './email-layout';
import { spotInWords } from './email-map';
import { cleanAttachments } from './attachments';
import { groupByDate, needsTreatment, treatmentPointLabel, treatmentPointText } from './locations';
import { loadSupport } from './request-support.server';
import { areaInstruction, supportSummary } from './source-request';
import { staffPestDetails } from './baiting-logic';
import { isOtherPestsOnly } from './pest-details';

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
    needsResend: Boolean(request.needsResend),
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

/** The external Pestec Treatment Report app (8egyt2wsfk). Change this if the app gets a custom domain. */
export const PESTEC_FORM_URL = 'https://8egyt2wsfk.zite.so';
/** How long a Pestec link works after the first send: an initial visit plus pulse visits. */
const PESTEC_LINK_DAYS = 120;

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
    for (const address of [...alwaysCopied.records.map(row => row.email?.trim()), sender]) {
      if (address && !taken.has(address.toLowerCase())) list.set(address.toLowerCase(), address);
    }
    return list.size ? [...list.values()] : undefined;
  };
  return { emails, replyTo, testMode, isTestSend: testMode || testRecipients.length > 0, copy };
}

/** Gives a request its readable number (SBR-year-sequence) the first time it is needed. */
export async function ensureRequestNumber(request: SewerBaitingRequestsRecordType) {
  if (request.requestNumber?.trim()) return request.requestNumber.trim();
  const { rows } = await zite.sql({ query: `SELECT autonumber_id, created_at FROM "SewerBaitingRequests" WHERE id = $1`, params: [request.id] });
  const row = rows[0];
  if (!row) throw new Error('Baiting request not found when numbering it');
  // The year in San Francisco, so a request made on the evening of Dec 31 keeps that year.
  const year = sfDayOf(String(row.created_at ?? new Date().toISOString())).slice(0, 4);
  const number = `SBR-${year}-${String(row.autonumber_id).padStart(5, '0')}`;
  await zite.sewerBaitingRequests.update({ id: request.id, record: { requestNumber: number } });
  return number;
}

/**
 * The signed "Report treatment results" link for a request. Resends reuse the same version and
 * expiry, so the link Pestec already has keeps working; Revoke link bumps the version.
 * Returns null, and the email goes out without the button, until ZITE_PESTEC_LINK_SECRET is set.
 */
async function pestecLinkFor(request: SewerBaitingRequestsRecordType) {
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  if (!secret || secret.length < 32) {
    console.warn('ZITE_PESTEC_LINK_SECRET is not set (or shorter than 32 characters); the Pestec email goes out without the Report treatment results button.');
    return null;
  }
  const version = Number(request.pestecLinkVersion ?? 1) || 1;
  const storedExpiry = request.pestecLinkExpiresAt ? new Date(String(request.pestecLinkExpiresAt)) : null;
  const expiresAt = storedExpiry && storedExpiry.getTime() > Date.now() ? storedExpiry : new Date(Date.now() + PESTEC_LINK_DAYS * 86_400_000);
  const exp = Math.floor(expiresAt.getTime() / 1000);
  const sig = await signPestecLink(secret, request.id, version, exp);
  return { url: buildPestecLinkUrl(PESTEC_FORM_URL, { requestId: request.id, v: version, exp, sig }), version, expiresAt: new Date(exp * 1000).toISOString() };
}

async function findRequesterInfo(requestedBy: string | string[] | undefined) {
  const userId = [requestedBy ?? []].flat()[0];
  if (!userId) return { name: '', email: undefined as string | undefined, workPhone: '' };
  try {
    const [usersRes, profilesRes] = await Promise.all([
      zite.auth.findAllUsers({ appIds: ['4zm1c9duzo'], filters: { id: userId }, limit: 1 }),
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

type RequestOutcome = { sent: boolean; reason: 'missing_report' | 'already_sent' | 'no_activity' | 'no_recipient' | 'send_failed' | 'test_inbox' | 'sent' };
const nothingSent = (reason: Exclude<RequestOutcome['reason'], 'sent'>): RequestOutcome => ({ sent: false, reason });

/** Pins that already went to Pestec on an earlier request. They are listed as history, not as new work. */
async function earlierActivityIds(request: SewerBaitingRequestsRecordType, areas: ActivityAreasRecordType[]) {
  const others = [...new Set(areas.flatMap(area => [area.sewerBaitingRequests ?? []].flat()))].filter(id => id !== request.id);
  if (!others.length) return new Set<string>();
  const { records } = await zite.sewerBaitingRequests.findAll({ filters: { id: { in: others } }, fields: ['sentToPestecAt'], limit: 500 });
  const madeAt = Date.parse(String(request.createdAt ?? '')) || Date.now();
  const earlier = new Set(records.filter(record => record.sentToPestecAt && Date.parse(String(record.sentToPestecAt)) < madeAt).map(record => record.id));
  return new Set(areas.filter(area => [area.sewerBaitingRequests ?? []].flat().some(id => earlier.has(id))).map(area => area.id));
}

/** The location behind a request, with the addresses linked to a street spot. */
export async function loadRequestLocation(request: Pick<SewerBaitingRequestsRecordType, 'locationRecord'>) {
  const id = [request.locationRecord ?? []].flat()[0];
  const location = id ? await zite.locations.findOne({ id }) : undefined;
  if (!location) return null;
  const linked = await Promise.all([location.nearbyLocations ?? []].flat().map(nearby => zite.locations.findOne({ id: nearby })));
  const nearbyAddresses = [...linked.map(item => item?.address?.trim()), ...(location.otherNearbyAddresses ?? '').split('\n').map(line => line.trim())];
  return { id: location.id, locationId: location.locationId ?? '', nearbyAddresses: [...new Set(nearbyAddresses.filter((value): value is string => Boolean(value)))] };
}

/** How many of each thing there is to treat, such as "1 burrow, 2 catch basins". */
const treatmentSummary = (points: readonly string[]) => (['Burrow', 'Catch basin', 'Sewer manhole'] as const)
  .flatMap(point => {
    const count = points.filter(value => value === point).length;
    return count ? [`${count} ${treatmentPointText(point)}${count === 1 ? '' : 's'}`] : [];
  })
  .join(', ');

/** The points this request asks Pestec to treat. Follows the Pestec form's own list, so both reach the same status. */
export async function loadRequestedPoints(request: SewerBaitingRequestsRecordType) {
  const areas = await loadRequestAreas(request);
  const earlier = await earlierActivityIds(request, areas);
  // An area names no single place, so any one report finishes it.
  const placed = needsTreatment(request.sourceType ?? '')
    ? [{ structureType: request.sourceType ?? '', location: [request.locationOfSewer, request.crossStreet ? `near ${request.crossStreet}` : '', request.zipCode].filter(Boolean).join(', ') }]
    : [];
  return [...placed, ...areas
    .filter(area => isRatArea(area) && !earlier.has(area.id) && needsTreatment(area.treatmentPoint ?? ''))
    .map(area => ({
      structureType: area.treatmentPoint ?? '',
      location: [area.location, area.crossStreet ? `near ${area.crossStreet}` : '', area.zipCode].filter(Boolean).join(', '),
    }))].slice(0, 25);
}

/** Everything one request adds to the email. */
async function prepareRequest(request: SewerBaitingRequestsRecordType) {
  // A pin logged without signs still counts as activity. Records without a group predate that rule.
  const logged = (await loadRequestAreas(request)).filter(area => !area.noActivityObserved);
  const activity = logged.filter(isRatArea);
  const noRats = isOtherPestsOnly({ pests: request.pestsObserved ?? [], signs: request.observedRodentActivity ?? [], otherActivity: request.otherActivity ?? '' });
  if (noRats || (logged.length > 0 && !activity.length && !request.sourceType)) {
    throw new ZiteError('BAD_REQUEST', `${request.requestNumber ? `${request.requestNumber}: ` : ''}${NO_RATS_PROBLEM}`);
  }
  if (!(request.pestsObserved?.length || request.observedRodentActivity?.length || request.sourceType || activity.some(area => area.groupKey))) return null;
  const [complaintRecords, requestNumber, link, location, earlier, support] = await Promise.all([
    Promise.all([...new Set([request.complaint ?? []].flat())].map(id => zite.complaints.findOne({ id }))),
    ensureRequestNumber(request),
    pestecLinkFor(request),
    loadRequestLocation(request),
    earlierActivityIds(request, activity),
    loadSupport(request.id),
  ]);
  const treat = treatmentSummary([request.sourceType ?? '', ...activity.filter(area => !earlier.has(area.id)).map(area => area.treatmentPoint ?? '')]) || areaInstruction(request);
  const catchBasin = parseCatchBasinNotes(request.otherActivity);
  const severity = request.activityLevel ?? '';
  const seen = [(request.pestsObserved ?? []).join(', '), signLabels(request.observedRodentActivity ?? [], parseSignLevels(request.signLevels)).join(', ')].filter(Boolean).join(' · ');
  // Pestec gets the location and its activity. Nothing about complaints belongs in here.
  const found: EmailCells = [
    ['Pests & Signs Observed', seen || severity ? { html: [seen && strong(seen), levelPill(severity, 'severity')].filter(Boolean).join('<br>') } : ''],
    ['Date Observed', formatFullDay(request.dateActivityObserved)],
    ['Supporting Activity', supportSummary(support)],
    ['Catch Basin Observations', catchBasin.cockroachesInCatchBasin ? 'Cockroaches in catch basin' : ''],
    ['Tree Wells With Activity', String(request.treeWellsWithActivity ?? '')],
    ['Catch Basins With Activity', String(request.catchBasinsWithActivity ?? '')],
    ['Food or Garbage Sources', request.foodAndGarbageSources ?? ''],
    ['Harborage Sites', request.harborageSitesObserved ?? ''],
    ['Other Activity', catchBasin.otherActivityNote],
    ['Additional Information', request.additionalInformation ?? ''],
  ];
  // Every fact Pestec is sent is said once, with its own label.
  const about: EmailCells = [
    ...placeCells({ ...request, location: request.locationOfSewer }),
    ['Request Number', requestNumber],
    // Filled in by the sender, who knows who sends it.
    ['Requested By', ''],
    ['Apply Pesticide At', treat],
    ['Photos', request.photosOrMaps?.length ? `${request.photosOrMaps.length} attached` : 'None'],
    ['Location ID', location?.locationId ?? ''],
    ['Nearby Addresses', location?.nearbyAddresses.join('; ') ?? ''],
  ];
  return {
    request,
    requestNumber,
    link,
    treat,
    complaints: complaintRecords.filter(complaint => complaint !== undefined),
    isUpdate: Boolean(request.needsResend && request.sentToPestecAt),
    place: [request.locationOfSewer, request.zipCode].filter(Boolean).join(', '),
    dateObserved: formatFullDay(request.dateActivityObserved),
    found,
    about,
    hasActivity: activity.length > 0,
    activity: activityCards(activity.map(area => ({ ...toPestecSpot(area), treat: earlier.has(area.id) ? 'Sent before' : area.treatmentPoint ?? '' }))),
    attachments: (request.photosOrMaps ?? []).map(file => ({ filename: file.filename || file.originalName || 'activity-photo', url: file.url, contentType: file.mimeType })),
  };
}
type PreparedRequest = NonNullable<Awaited<ReturnType<typeof prepareRequest>>>;

type EmailCells = Array<[string, Text]>;

/** Each place with activity on its own card, newest first, always with the same labels in the same order. */
function activityCards(spots: Array<ReturnType<typeof toPestecSpot> & { treat: string }>) {
  if (!spots.length) return '';
  const ordered = groupByDate(spots).flatMap(({ rows }) => rows);
  return `${sectionHeading(`Activity at this location (${spots.length})`)}${ordered.map((spot, index) => {
    const treat = spot.treat === 'None' ? 'Nothing to treat' : spot.treat === 'Sent before' ? 'Sent before' : treatmentPointLabel(spot.treat);
    const where = spotInWords(spot.exactSpot);
    return placeCard({
      eyebrow: `Place ${index + 1} of ${spots.length} · ${spot.treat === 'None' || spot.treat === 'Sent before' ? treat : 'Treat'}`,
      title: [spot.treat === 'None' || spot.treat === 'Sent before' ? 'Activity' : treat, where].filter(Boolean).join(' — '),
      rows: [
        ['Address', spot.address],
        ['Activity', spot.activity],
        ['Severity', spot.severity],
        ['Observed', [formatFullDay(spot.date), spot.time ?? ''].filter(Boolean).join(', ')],
        ['', { html: mapLink(spot, 'Open spot in Google Maps') }],
      ],
    });
  }).join('')}`;
}

/** Emails Pestec one saved request. Every request gets its own email, however many are sent at once. */
export async function sendRequestToPestec(requestId: string, senderId: string): Promise<RequestOutcome> {
  const request = await zite.sewerBaitingRequests.findOne({ id: requestId });
  if (!request) return nothingSent('missing_report');
  if (request.status === 'Sent to Pestec' && !request.needsResend) return nothingSent('already_sent');
  const item = await prepareRequest(request);
  if (!item) return nothingSent('no_activity');

  const [addresses, requester] = await Promise.all([
    pestecAddresses(),
    // The contact Pestec sees is the supervisor who sends it, never a technician who filed it.
    findRequesterInfo(senderId),
  ]);
  const { emails, replyTo, testMode, isTestSend } = addresses;
  if (!emails.length) return nothingSent('no_recipient');
  const cc = addresses.copy(requester.email);

  const requestedBy = requester.name || requester.email || requester.workPhone
    ? { html: [requester.name && strong(requester.name), [requester.email, requester.workPhone].filter(Boolean).map(value => small(value!)).join(' · ')].filter(Boolean).join('<br>') }
    : '';
  const subjectPrefix = `${isTestSend && !testMode ? '[Demo] ' : ''}`;
  const place = item.place || 'New report';
  const title = item.isUpdate ? 'Updated sewer baiting request' : 'Sewer baiting request';
  // A source placed on the map has no activity cards, so there is no Treat line to point to.
  const askToTreat = item.treat && !item.hasActivity
    ? 'We found rodent activity nearby. Please treat the place described below.'
    : item.treat
    ? 'We found rodent activity at the places below. Please apply pesticide at each burrow, catch basin or PG&E vault listed next to “Treat” below.'
    : 'We found rodent activity during a field investigation.';
  const due = item.link ? treatBy() : '';
  const strip = [
    item.isUpdate ? '<strong>We have updated this request.</strong> Please use the details below in place of the earlier email.' : '',
    due ? `<strong>Treat within ${PESTEC_RESPONSE_TARGET_DAYS} days — due by ${escapeEmail(due)}.</strong>` : '',
    item.treat ? `Apply pesticide at ${strong(item.treat)}${item.place ? ` (${escapeEmail(item.place)})` : ''}.` : '',
  ];
  const html = emailPage({
    preview: `${due ? `Please treat by ${due}. ` : ''}${place}.`,
    title,
    subtitle: `${askToTreat}${due ? ` Please confirm receipt and treat by ${due}.` : ''}`,
    banner: banner({ html: [strip[0], [strip[1], strip[2]].filter(Boolean).join(' ')].filter(Boolean).join('<br>') }, item.isUpdate ? 'amber' : 'blue'),
    body: (item.link ? pestecActions(item.link.url, item.link.expiresAt) : '')
      + infoGrid(item.about.map(([label, value]): [string, Text] => [label, label === 'Requested By' ? requestedBy : value]))
      + sectionHeading('What we found') + infoGrid(item.found)
      + item.activity,
    footer: [
      [`Request ${item.requestNumber}`, item.dateObserved && `Observed ${item.dateObserved}`].filter(Boolean).join(' | '),
      'Questions? Reply to this email.',
    ],
  });

  try {
    const result = await sendOutgoingEmail({
      to: emails,
      cc,
      replyTo,
      subject: `${subjectPrefix}${title} - ${place}`,
      html,
      attachments: item.attachments,
      // Test sends get their own key, so a later real send is never taken for a repeat of one.
      // The resend count lets an updated request go out again while a repeated tap does not.
      idempotencyKey: isTestSend ? `pestec-test-${request.id}-${Date.now()}` : `pestec-${request.id}-${request.resendCount ?? 0}`,
    });
    if (!result.success) {
      console.error('Pestec activity email was not accepted by the sender.', result.warnings ?? []);
      return nothingSent('send_failed');
    }
    if (result.warnings?.length) console.warn('Pestec email warnings:', result.warnings);
  } catch (error) {
    console.error('Failed to send a Pestec inspection email.', error);
    return nothingSent('send_failed');
  }
  // The email is out by now, so a record that fails to update is logged, never reported as a failed send.
  await recordSend(item, isTestSend).catch(error => console.error(`Request ${item.requestNumber} was emailed, but its status was not updated.`, error));
  return isTestSend ? nothingSent('test_inbox') : { sent: true, reason: 'sent' };
}

async function recordSend({ request, requestNumber, link, complaints, isUpdate }: PreparedRequest, isTestSend: boolean) {
  const linkFields = link ? { pestecLinkVersion: link.version, pestecLinkExpiresAt: link.expiresAt } : {};
  if (isTestSend) {
    // A test send is not a Pestec referral: no Sent status, no 14-day clock, no complaint note.
    // Record when it went so staff can see it, and keep the link details so the test email's form link works.
    await zite.sewerBaitingRequests.update({ id: request.id, record: { demoSentAt: new Date().toISOString(), ...linkFields } });
    return;
  }
  await zite.sewerBaitingRequests.update({
    id: request.id,
    record: {
      status: 'Sent to Pestec', sentToPestecAt: new Date().toISOString(), needsResend: false, resendCount: (request.resendCount ?? 0) + 1,
      pestecStatus: request.pestecStatus || 'Awaiting Pestec',
      ...linkFields,
    },
  });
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

const sfDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));

/**
 * The email's two actions on the same signed link: Confirm receipt now (records Acknowledged At),
 * then Report treatment results after baiting. Opening either one records Email First Opened At.
 */
function pestecActions(url: string, expiresAt: string) {
  return emailButtons([{ href: url, label: 'Report treatment results' }, { href: `${url}&confirm=1`, label: 'Confirm receipt', look: 'quiet' }])
    + fineNote({ html: `Please confirm receipt so we know you have this request. After you treat, use <strong>Report treatment results</strong> to tell us the bait used, any obstructions and any mosquito activity. Use it for every visit, including pulse baiting. Both buttons work until ${escapeEmail(sfDay(expiresAt))} and only for this request. No sign-in is needed.` });
}

const treatBy = () => sfDay(new Date(Date.now() + PESTEC_RESPONSE_TARGET_DAYS * 86_400_000).toISOString());
