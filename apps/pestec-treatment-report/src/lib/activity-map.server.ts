import { zite } from '../../../rat-complaint-reports/src/lib/db.server';
import { jsonList, stringList } from '../../../rat-complaint-reports/src/lib/activity-map.server';
import { findRepeatBasins, REPEAT_DAYS, repeatCounts } from '../../../rat-complaint-reports/src/lib/repeat-basins';
import { pestecAddresses } from '../../../rat-complaint-reports/src/lib/reports.server';
import { wasSentBefore } from '../../../rat-complaint-reports/src/lib/pestec-timing';
import { stagesFound } from '../../../rat-complaint-reports/src/lib/treatment-failures';
import { loadTreatmentFailures } from '../../../rat-complaint-reports/src/lib/treatment-failures.server';
import { MAP_DAYS, type BaitingSite, type BaitingStatus, type MapSites, type MosquitoSite } from './activity-map';
import { addDays, areaInstruction, placedSource, RESPONSE_TARGET_DAYS, sfDate, sfToday, structureLabel, structuresToTreat } from './pestec-form';
import { MAP_LINK_LABEL, verifyMapSignature } from '../../../rat-complaint-reports/src/lib/pestec-link.server';
import { isRatActivity } from './rat-activity';
import { signLabels } from './sign-levels';

// Everything on Pestec's shared map goes through this file. Each record is rebuilt from named fields,
// so complaints, residents, staff names, notes, close reasons and photos can't slip in.

const LIMIT = 2000;

/** Checks the signature before reading anything, then that this version is the one that's on. */
export async function checkMapLink(link: { v: number; sig: string }): Promise<'ok' | 'invalid' | 'off'> {
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  if (!secret || secret.length < 32) {
    console.error('ZITE_PESTEC_LINK_SECRET is missing or shorter than 32 characters; the Pestec map link cannot be checked.');
    return 'invalid';
  }
  if (!(await verifyMapSignature(secret, link))) return 'invalid';
  const { records } = await zite.pestecOptions.findAll({ filters: { label: MAP_LINK_LABEL }, limit: 50 });
  // The highest version is the one Settings shows and turns off, so an older row left on never opens the map.
  const rows = records.filter(row => row.list !== 'Bait product');
  const latest = Math.max(0, ...rows.map(row => Number(row.sortOrder ?? 0)));
  return link.v === latest && rows.some(row => row.active && Number(row.sortOrder) === latest) ? 'ok' : 'off';
}

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());
const number = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));
const addressOf = (row: { location: unknown; crossStreet: unknown; zipCode: unknown }) =>
  [text(row.location), text(row.crossStreet) && `near ${text(row.crossStreet)}`, text(row.zipCode)].filter(Boolean).join(', ');

const PRACTICE_RE = /^\s*(demo|test)\b/i;
const isPractice = (item: { location: string; noticeNumber: string }) =>
  PRACTICE_RE.test(item.location) || PRACTICE_RE.test(item.noticeNumber);

function loadMosquitoSites(today: string, isTestSend: boolean, failures: Awaited<ReturnType<typeof loadTreatmentFailures>>): MosquitoSite[] {
  // Pestec sees only notices a supervisor sent that still show larvae or pupae, and practice records stay off once emails are live.
  const eligible = failures
    .filter(item => (item.status === 'Sent' || item.status === 'Resolved') && item.stillFailure !== false && (isTestSend || !isPractice(item)))
    .map(({ photos: _photos, photoSkipped: _skipped, technicianName: _name, resolutionNote: _note, ...sighting }) => sighting);
  const times = repeatCounts(findRepeatBasins(eligible, today));
  const since = addDays(today, -MAP_DAYS);
  return eligible.filter(item => item.dateObserved >= since).map(item => ({
    id: item.activityId,
    kind: 'mosquito',
    address: addressOf(item),
    exactSpot: item.exactSpot.trim(),
    latitude: item.latitude,
    longitude: item.longitude,
    day: item.dateObserved,
    found: `Mosquito ${stagesFound(item)}`,
    level: item.level,
    times: times.get(item.activityId) ?? 0,
  }));
}

const STATUSES: Record<string, BaitingStatus> = { Treated: 'Treated', 'Could not treat': 'Could not treat' };

async function loadBaitingSites(today: string, isTestSend: Promise<boolean>): Promise<{ sites: BaitingSite[]; capped: boolean }> {
  const [requests, places, includeTestSends] = await Promise.all([
    zite.sql({
      query: `
        SELECT r.id::text AS id, r."requestNumber" AS "requestNumber", r."locationOfSewer" AS "locationOfSewer", r."crossStreet" AS "crossStreet", r."zipCode" AS "zipCode",
          r.latitude AS latitude, r.longitude AS longitude, r."exactSpot" AS "exactSpot", r."sourceType" AS "sourceType", r."areaFeet" AS "areaFeet",
          r."pestsObserved" AS "pestsObserved", r."observedRodentActivity" AS "observedRodentActivity", r."signLevels" AS "signLevels", r."otherActivity" AS "otherActivity", r."activityLevel" AS "activityLevel",
          r."pestecStatus" AS "pestecStatus", to_char(r."dateActivityObserved", 'YYYY-MM-DD') AS "dateObserved", r."sentToPestecAt" AS "sentToPestecAt", r."demoSentAt" AS "demoSentAt"
        FROM "SewerBaitingRequests" r
        WHERE (r."sentToPestecAt" IS NOT NULL OR r."demoSentAt" IS NOT NULL)
          AND (COALESCE(r."pestecStatus", '') NOT IN ('Treated', 'Could not treat', 'Closed') OR r."dateActivityObserved" >= $1::date)
        ORDER BY (COALESCE(r."pestecStatus", '') IN ('Treated', 'Could not treat', 'Closed')), r.created_at DESC
        LIMIT ${LIMIT}`,
      params: [addDays(today, -MAP_DAYS)],
    }),
    zite.sql({
      query: `
        SELECT ar."sewerBaitingRequestsId"::text AS "requestId", a.location AS location, a."crossStreet" AS "crossStreet", a."zipCode" AS "zipCode", a."exactSpot" AS "exactSpot",
          a.latitude AS latitude, a.longitude AS longitude, a."treatmentPoint" AS "treatmentPoint", a."pestsObserved" AS "pestsObserved", a."signsObserved" AS "signsObserved", a."otherActivity" AS "otherActivity",
          q.created_at AS "madeAt",
          (SELECT json_agg(json_build_object('sentToPestecAt', e."sentToPestecAt", 'pestecLinkExpiresAt', e."pestecLinkExpiresAt"))
            FROM "ActivityAreasSewerBaitingRequests" o JOIN "SewerBaitingRequests" e ON e.id = o."sewerBaitingRequestsId"
            WHERE o."activityAreasId" = a.id AND e.id <> q.id AND COALESCE(q."previousRequestId", '') = '') AS "otherRequests"
        FROM "ActivityAreasSewerBaitingRequests" ar
        JOIN "ActivityAreas" a ON a.id = ar."activityAreasId"
        JOIN "SewerBaitingRequests" q ON q.id = ar."sewerBaitingRequestsId"
        WHERE q."sentToPestecAt" IS NOT NULL OR q."demoSentAt" IS NOT NULL
        ORDER BY q.created_at DESC
        LIMIT ${LIMIT * 5}`,
      params: [],
    }),
    isTestSend,
  ]);
  const placesFor = new Map<string, typeof places.rows>();
  for (const row of places.rows) placesFor.set(text(row.requestId), [...(placesFor.get(text(row.requestId)) ?? []), row]);

  const sites = requests.rows.flatMap((row): BaitingSite[] => {
    // A test send counts only while every email is a test send, so none of them show after go-live.
    const sentAt = row.sentToPestecAt || (includeTestSends ? row.demoSentAt : null);
    if (!sentAt || row.pestecStatus === 'Closed') return [];
    // Sending refuses these now, but older requests were made for larvae alone.
    if (!isRatActivity({ pestsObserved: stringList(row.pestsObserved), signsObserved: stringList(row.observedRodentActivity), otherActivity: text(row.otherActivity) })) return [];
    const source = {
      sourceType: text(row.sourceType), areaFeet: number(row.areaFeet), locationOfSewer: text(row.locationOfSewer), crossStreet: text(row.crossStreet), zipCode: text(row.zipCode),
      latitude: number(row.latitude), longitude: number(row.longitude), exactSpot: text(row.exactSpot),
    };
    const placed = placedSource(source);
    const logged = (placesFor.get(text(row.id)) ?? [])
      .filter(area => isRatActivity({ pestsObserved: stringList(area.pestsObserved), signsObserved: stringList(area.signsObserved), otherActivity: text(area.otherActivity) }))
      .map(area => ({ treat: text(area.treatmentPoint), sentBefore: wasSentBefore(jsonList(area.otherRequests), area.madeAt), address: addressOf({ location: area.location, crossStreet: area.crossStreet, zipCode: area.zipCode }), exactSpot: text(area.exactSpot), latitude: number(area.latitude), longitude: number(area.longitude) }));
    const status = STATUSES[text(row.pestecStatus)] ?? 'Waiting';
    const sentDay = sfDate(new Date(sentAt as string | Date).toISOString());
    return [{
      id: text(row.id),
      kind: 'baiting',
      requestNumber: text(row.requestNumber) || 'DPH baiting request',
      address: addressOf({ location: row.locationOfSewer, crossStreet: row.crossStreet, zipCode: row.zipCode }),
      exactSpot: source.exactSpot,
      latitude: source.latitude,
      longitude: source.longitude,
      status,
      started: row.pestecStatus === 'Responded',
      day: text(row.dateObserved) || sentDay,
      found: [...stringList(row.pestsObserved), ...signLabels(stringList(row.observedRodentActivity), text(row.signLevels))].join(', '),
      level: text(row.activityLevel),
      sentDay,
      dueBy: status === 'Waiting' ? addDays(sentDay, RESPONSE_TARGET_DAYS) : '',
      instruction: areaInstruction(source).split('. Add a card')[0] ?? '',
      places: structuresToTreat([...(placed ? [placed] : []), ...logged]).map(item => ({ treat: structureLabel(item.structureType), address: item.location, exactSpot: item.exactSpot, latitude: item.latitude, longitude: item.longitude })),
    }];
  });
  return { sites, capped: requests.rows.length >= LIMIT };
}

export async function loadMapSites(): Promise<MapSites> {
  const today = sfToday();
  const addresses = pestecAddresses();
  const [settings, failures, baiting] = await Promise.all([
    addresses,
    loadTreatmentFailures({ since: addDays(today, -REPEAT_DAYS - 1) }),
    loadBaitingSites(today, addresses.then(({ isTestSend }) => isTestSend)),
  ]);
  const mosquito = loadMosquitoSites(today, settings.isTestSend, failures);
  return { today, mosquito, baiting: baiting.sites, capped: baiting.capped };
}
