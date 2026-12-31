import { ZiteError } from 'zitejs/start';
import { maybeNum, text } from './row-values';
import { archiveTablesOn, recordSerial, zite, type ActivityAreasRecordType, type ComplaintsRecordType, type LocationsRecordType, type SewerBaitingRequestsRecordType } from './db.server';
import { complaintAccess } from './access.server';
import { APP_ID } from './app-id';
import { loadReviewSpots } from './activity-spots.server';
import { sfToday } from './complaint-status.server';
import {
  addressKey, appLocationId, autoPlace, cleanLocationId, feetBetween, hasAddress, inspectionKey, isAppLocationId, isDrain, kindFromStored, kindOfType, likelyLocation, matchComplaint, movedAway, nearbyLocations, NEARBY_FEET, offersNewLocation, plainType, pointMarked, propertyType, sameAddress, storedType, streetType, tidyAddress, typeForPin, typeFromStored, visitsByDay,
  type LocationKind, type LocationListItem, type LocationSummary, type LocationType,
} from './locations';
import { loadPestecResponses } from './pestec-staff.server';
import { sfDayOf } from './pestec-timing';
import { ACTIVITY_LOCATION_SQL, PAGE_SIZE, readAllPages } from './sql-pages';
import { waitsForReview } from './activity-groups';
import { streetSpotAt } from './source-request';

// Locations tie complaints, inspections, activity, requests and treatments together. Activity belongs to an
// inspection and an inspection to a location, so moving an inspection moves its activity with it.

type User = { id: string; email: string };
const firstId = (value: string | string[] | null | undefined) => [value ?? []].flat()[0] ?? '';

/** The option name to save for a type, read from what the table's records use now (see storedType). */
const optionToSave = async (type: LocationType) => {
  const { rows } = await zite.sql({ query: 'SELECT kind, COUNT(*) AS count FROM "Locations" GROUP BY kind' });
  return storedType(type, rows);
};

const kindAndType = (type: LocationType) => ({ kind: kindOfType(type), type });

export const toLocationSummary = (record: LocationsRecordType): LocationSummary => ({
  id: record.id,
  locationId: record.locationId ?? '',
  legacyId: record.legacyId ?? '',
  kind: kindFromStored(record.kind),
  type: typeFromStored(record.kind),
  // Older records hold the address in capitals, as the complaint PDF printed it.
  address: tidyAddress(record.address ?? ''),
  crossStreet: record.crossStreet ?? '',
  zipCode: record.zipCode ?? '',
  blockLot: record.blockLot ?? '',
  latitude: record.latitude ?? null,
  longitude: record.longitude ?? null,
});

/** Every location that isn't archived. */
export async function loadLocations(): Promise<LocationSummary[]> {
  const rows = await readAllPages(async afterId => (await zite.sql({
    query: `SELECT id::text AS id, "locationId", "legacyId", kind, address, "crossStreet", "zipCode", "blockLot", latitude, longitude
      FROM "Locations" WHERE id > $1::uuid AND NOT COALESCE(archived, false) ORDER BY id LIMIT ${PAGE_SIZE}`,
    params: [afterId],
  })).rows as Array<Record<string, unknown>>);
  return rows.map(row => ({
    id: text(row.id), locationId: text(row.locationId), legacyId: text(row.legacyId), kind: kindFromStored(row.kind), type: typeFromStored(row.kind), address: tidyAddress(text(row.address)), crossStreet: text(row.crossStreet),
    zipCode: text(row.zipCode), blockLot: text(row.blockLot), latitude: maybeNum(row.latitude), longitude: maybeNum(row.longitude),
  })).sort((a, b) => a.address.localeCompare(b.address) || a.id.localeCompare(b.id));
}

export type { LocationListItem };

/** The Locations list: each location with what has happened there. */
export async function listLocationsWithCounts(): Promise<LocationListItem[]> {
  const [locations, rows, spots] = await Promise.all([
    loadLocations(),
    readAllPages(async afterId => (await zite.sql({
      query: `SELECT l.id::text AS id,
          COUNT(DISTINCT c.id) AS complaints,
          COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'Open') AS "openComplaints",
          COUNT(DISTINCT i.id) AS inspections,
          COUNT(DISTINCT r.id) AS requests,
          to_char(MAX(i."dateObserved"), 'YYYY-MM-DD') AS "lastInspected"
        FROM "Locations" l
        LEFT JOIN "ComplaintsLocations" cl ON cl."locationsId" = l.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c.archived, false)
        LEFT JOIN "InspectionsLocations" il ON il."locationsId" = l.id
        LEFT JOIN "Inspections" i ON i.id = il."inspectionsId"
        LEFT JOIN "LocationsSewerBaitingRequests" lr ON lr."locationsId" = l.id
        LEFT JOIN "SewerBaitingRequests" r ON r.id = lr."sewerBaitingRequestsId"
        WHERE l.id > $1::uuid AND NOT COALESCE(l.archived, false)
        GROUP BY l.id ORDER BY l.id LIMIT ${PAGE_SIZE}`,
      params: [afterId],
    })).rows as Array<Record<string, unknown>>),
    loadReviewSpots(),
  ]);
  const counts = new Map(rows.map(row => [text(row.id), row]));
  const unsent = new Map<string, number>();
  for (const spot of spots) if (waitsForReview(spot)) unsent.set(spot.locationRecordId, (unsent.get(spot.locationRecordId) ?? 0) + 1);
  return locations
    .map(location => {
      const row = counts.get(location.id);
      return {
        ...location, complaints: Number(row?.complaints ?? 0), openComplaints: Number(row?.openComplaints ?? 0), inspections: Number(row?.inspections ?? 0),
        requests: Number(row?.requests ?? 0), unsent: unsent.get(location.id) ?? 0, lastInspected: text(row?.lastInspected),
      };
    })
    .sort((a, b) => Number(b.unsent > 0) - Number(a.unsent > 0) || b.lastInspected.localeCompare(a.lastInspected) || a.address.localeCompare(b.address));
}

/** The location itself, or the one it was merged into. */
export async function resolveLocation(id: string): Promise<LocationsRecordType | null> {
  let record = await zite.locations.findOne({ id });
  for (let hops = 0; record?.mergedIntoId && hops < 10; hops += 1) record = await zite.locations.findOne({ id: record.mergedIntoId });
  return record ?? null;
}

async function requireLocation(id: string) {
  const record = await resolveLocation(id);
  if (!record) throw new ZiteError('NOT_FOUND', 'That location no longer exists. Refresh the page and try again.');
  return record;
}

/** Locations holding this number as their legacy ID or their Location ID, archived and merged ones included, oldest first. */
async function holdersOf(locationId: string) {
  const { rows } = await zite.sql({
    query: `SELECT id::text AS id FROM "Locations" WHERE UPPER(TRIM("legacyId")) = $1 OR UPPER(TRIM("locationId")) = $1 ORDER BY created_at, id LIMIT 5`,
    params: [cleanLocationId(locationId)],
  });
  return rows.map(row => text(row.id));
}

/** The location each activity is filed under, by activity id. Activity that still needs one is left out. */
export async function activityLocations(activityIds: readonly string[]): Promise<Map<string, string>> {
  if (!activityIds.length) return new Map();
  const { rows } = await zite.sql({
    query: `SELECT a.id::text AS id, ${ACTIVITY_LOCATION_SQL} AS "locationRecordId" FROM "ActivityAreas" a WHERE a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid))`,
    params: [JSON.stringify(activityIds)],
  });
  return new Map(rows.filter(row => row.locationRecordId).map(row => [text(row.id), text(row.locationRecordId)]));
}

export type NewLocation = {
  /** Makes a retry return the same location instead of a second one. */
  key: string;
  kind: LocationKind;
  /** Left out by a phone draft from before there were four types. */
  type?: LocationType;
  address: string;
  crossStreet?: string;
  zipCode?: string;
  blockLot?: string;
  latitude?: number | null;
  longitude?: number | null;
};

const idTaken = (locationId: string) => `Location ID ${locationId} is already used. Choose that location instead.`;

/** Creates a location with the next L- number. The Location ID from the complaint PDF, when there is one, is kept as its legacy ID. */
export async function createLocation(input: NewLocation, user: User, pdfId = ''): Promise<LocationsRecordType> {
  const [existing] = (await zite.locations.findAll({ filters: { submissionKey: input.key }, limit: 1 })).records;
  const number = isAppLocationId(pdfId) ? '' : cleanLocationId(pdfId);
  if (!existing && number && (await holdersOf(number)).length) throw new ZiteError('CONFLICT', idTaken(number));
  const type = input.type ?? plainType(input.kind);
  const save = async (as: LocationType) => (await zite.locations.bulkCreate({
    records: [{
      locationId: null,
      legacyId: number || null,
      kind: await optionToSave(as),
      address: tidyAddress(input.address),
      crossStreet: input.crossStreet?.trim() || null,
      zipCode: input.zipCode?.trim() || null,
      blockLot: input.blockLot?.trim() || null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      archived: false,
      addedBy: [user.id],
      submissionKey: input.key,
    }],
    matchOn: ['submissionKey'],
  })).records[0];
  const created = existing ?? await save(type).catch(error => {
    // Zite refuses an option name it doesn't have. The names are edited by hand, and until a record uses "Treewell"
    // or "City Owned Property" the app can't see a new name for it. Save the plain type instead, so a pin is never lost.
    if (type === plainType(kindOfType(type))) throw error;
    console.error(`A location could not be saved as ${type}, so it is saved as ${plainType(kindOfType(type))}.`, error);
    return save(plainType(kindOfType(type)));
  });
  if (!created) throw new ZiteError('CONFLICT', 'The location could not be saved. Try again.');
  if (existing?.mergedIntoId) return requireLocation(existing.id);

  // Zite can't enforce unique IDs, so two saves can both pass the check above. The earliest one keeps the legacy ID.
  const [owner] = number && created.legacyId?.trim() ? await holdersOf(number) : [];
  const lostLegacyId = Boolean(owner && owner !== created.id);
  const numbered = Boolean(created.locationId?.trim());
  if (numbered && !lostLegacyId) return created;
  let locationId = created.locationId ?? '';
  if (!numbered) {
    const counted = await recordSerial('locations', created.id);
    if (!counted) throw new Error('Location not found when numbering it');
    locationId = appLocationId(counted.serial);
  }
  await zite.locations.update({ id: created.id, record: lostLegacyId ? { locationId, legacyId: null } : { locationId } });
  return { ...created, locationId, legacyId: lostLegacyId ? undefined : created.legacyId };
}

/** The inspection for pins sent together at one location on one day. Made once, then reused. */
async function ensureInspection(input: { groupKey: string; location: LocationsRecordType; day: string; at: string; technicianId: string }) {
  const submissionKey = inspectionKey(input.groupKey, input.location.id, input.day);
  const found = await zite.inspections.findOne({ filters: { submissionKey } });
  if (found) return found.id;
  const { records } = await zite.inspections.bulkCreate({
    records: [{
      inspectionLabel: `${input.location.locationId ?? 'Location'} · ${input.day}`,
      locationRecord: [input.location.id],
      inspectedAt: input.at,
      dateObserved: input.day,
      technician: input.technicianId ? [input.technicianId] : null,
      submissionKey,
    }],
    matchOn: ['submissionKey'],
  });
  if (!records[0]) throw new ZiteError('CONFLICT', 'The visit could not be saved. Try again.');
  return records[0].id;
}

type ActivityPlace = {
  submissionKey: string; location: string; locationType?: string | null; treatmentPoint?: string; standingWaterSource?: string; crossStreet?: string; zipCode?: string;
  noActivityObserved?: boolean; locationRecordId?: string; newLocation?: NewLocation; latitude?: number | null; longitude?: number | null;
};

/** A pin saved without signal arrives with no location, because the phone had no list to choose from. Files it when the answer is clear. */
async function placeWithoutChoice(input: ActivityPlace): Promise<Pick<ActivityPlace, 'locationRecordId' | 'newLocation'>> {
  if (input.noActivityObserved) return {};
  const pin = { location: input.location, latitude: input.latitude ?? null, longitude: input.longitude ?? null, treatmentPoint: pointMarked(input.treatmentPoint ?? '', input.standingWaterSource ?? ''), locationType: input.locationType ?? '' };
  const newLocation = { key: input.submissionKey, ...kindAndType(typeForPin(pin)), address: pin.location, crossStreet: input.crossStreet, zipCode: input.zipCode, latitude: pin.latitude, longitude: pin.longitude };
  try {
    // An earlier try may have made the location and then stopped. Use that one.
    if ((await zite.locations.findAll({ filters: { submissionKey: input.submissionKey }, limit: 1 })).records.length) return { newLocation };
    const place = autoPlace(pin, await loadLocations());
    return place === 'new' ? { newLocation } : place ? { locationRecordId: place.id } : {};
  } catch (error) {
    // Saving the activity matters more. It waits in Review instead.
    console.error('Activity could not be matched to a location.', error);
    return {};
  }
}

/** Which location a new pin goes under, making it if needed. Null means a supervisor has to choose it in Review. */
export async function locationForActivity(
  activity: ActivityPlace,
  complaint: ComplaintsRecordType | undefined,
  user: User,
): Promise<LocationsRecordType | null> {
  const linkedId = firstId(complaint?.locationRecord);
  // Anyone can log activity for a complaint, but only its inspector or a supervisor can change the complaint.
  const canLink = Boolean(complaint && !linkedId && (await complaintAccess(user, complaint)).canEdit);
  let location: LocationsRecordType | null = null;
  // Phones with an older form, or with pins still waiting to sync, can ask for a location named only by its coordinates.
  const asked = activity.newLocation;
  const named = asked && hasAddress({ location: asked.address, latitude: asked.latitude ?? null, longitude: asked.longitude ?? null });
  let input = named ? activity : { ...activity, newLocation: undefined };
  if (!input.locationRecordId && !input.newLocation) {
    // Nobody chose a location. Use the complaint's own, unless the pin is somewhere else, or is a drain or vault, which is its own location.
    const own = linkedId && !isDrain(pointMarked(input.treatmentPoint ?? '', input.standingWaterSource ?? '')) ? await resolveLocation(linkedId) : null;
    const feet = own && feetBetween({ latitude: input.latitude ?? null, longitude: input.longitude ?? null }, toLocationSummary(own));
    if (own && !(typeof feet === 'number' && feet > NEARBY_FEET)) return own;
    input = { ...input, ...await placeWithoutChoice(input) };
  }
  if (input.locationRecordId) location = await resolveLocation(input.locationRecordId);
  else if (input.newLocation) {
    const forComplaint = Boolean(complaint && canLink && input.newLocation.kind === 'Property' && sameAddress(input.newLocation.address, complaint.address ?? ''));
    const draft = forComplaint ? { ...input.newLocation, blockLot: input.newLocation.blockLot || complaint?.blockLot || '' } : input.newLocation;
    // A PDF ID someone else took must not strand the pin, so it falls back to a new number.
    const pdfId = forComplaint ? complaint?.locationId ?? '' : '';
    location = await createLocation(draft, user, pdfId && (await holdersOf(pdfId)).length ? '' : pdfId);
  }

  // Choosing the complaint's own address settles where the complaint belongs too.
  if (location && complaint && canLink && location.kind === 'Property' && sameAddress(location.address ?? '', complaint.address ?? '')) {
    await zite.complaints.update({ id: complaint.id, record: { locationRecord: [location.id] } });
  }
  return location;
}

export async function inspectionForActivity(location: LocationsRecordType, activity: { groupKey: string; day: string; at: string }, user: User) {
  return ensureInspection({ groupKey: activity.groupKey, location, day: activity.day, at: activity.at, technicianId: user.id });
}

const activityDay = (area: ActivityAreasRecordType) => (area.dateObserved ? text(area.dateObserved).slice(0, 10) : area.createdAt ? sfDayOf(text(area.createdAt)) : sfToday());

function visitFor(area: ActivityAreasRecordType, location: LocationsRecordType) {
  const day = activityDay(area);
  return ensureInspection({
    groupKey: area.groupKey?.trim() || area.id, location, day,
    at: new Date(text(area.loggedAt) || text(area.createdAt) || `${day}T12:00:00-08:00`).toISOString(),
    technicianId: firstId(area.addedBy),
  });
}

async function fileActivity(area: ActivityAreasRecordType, location: LocationsRecordType) {
  await zite.activityAreas.update({ id: area.id, record: { inspection: [await visitFor(area, location)] } });
}

/** An inspection that lost all its activity was filed in the wrong place. Keep it only if staff gave it a number. */
async function dropEmptyInspection(id: string) {
  const [inspection, left] = await Promise.all([zite.inspections.findOne({ id }), zite.activityAreas.findAll({ filters: { inspection: id }, limit: 1 })]);
  if (inspection && !left.records.length && !inspection.externalInspectionNumber) await zite.inspections.delete({ id });
}

type AreaEdit = NonNullable<Parameters<typeof zite.activityAreas.update>[0]['record']>;
const placeKey = (place: { location: string; latitude: number | null; longitude: number | null }) => [place.latitude, place.longitude, place.location.trim()].join(':');

/**
 * Saves edited activity. When its address or pin no longer fits the location it is filed under, it moves by the same
 * rules as a pin that arrives without a choice: to the location at its new address, to a new one, or out to wait for a
 * supervisor. Review lists only activity Pestec could treat, so anything else stays, or nobody could find it again.
 * Returns where it went, with no address when it waits, or null when nothing had to move.
 */
export async function saveAreaAtItsPlace(area: ActivityAreasRecordType, record: AreaEdit & { location: string; latitude: number; longitude: number }, user: User): Promise<{ address: string; stayed?: true } | null> {
  // An edited point must no longer claim the old site's identity. Leave it for review instead of guessing.
  if (!archiveTablesOn() && firstId(area.treatmentSite) && (record.location.trim() !== (area.location ?? '').trim() || record.latitude !== area.latitude || record.longitude !== area.longitude || (record.exactSpot !== undefined && (record.exactSpot ?? '') !== (area.exactSpot ?? '')) || (record.treatmentPoint !== undefined && record.treatmentPoint !== area.treatmentPoint))) record = { ...record, treatmentSite: [] };
  const inspectionId = firstId(area.inspection);
  const inspection = inspectionId ? await zite.inspections.findOne({ id: inspectionId }) : undefined;
  const current = inspection ? await resolveLocation(firstId(inspection.locationRecord)) : null;
  const before = { location: area.location ?? '', crossStreet: area.crossStreet, latitude: area.latitude ?? null, longitude: area.longitude ?? null };
  // "No activity found" is about the visit it was logged on, so it stays with that.
  if (!current || area.noActivityObserved || !movedAway(before, record, toLocationSummary(current))) {
    await zite.activityAreas.update({ id: area.id, record });
    return null;
  }
  const { locationRecordId, newLocation } = await placeWithoutChoice({
    submissionKey: `moved:${area.id}:${placeKey(record)}`, location: record.location, crossStreet: record.crossStreet ?? undefined, zipCode: record.zipCode ?? undefined,
    locationType: record.locationType, treatmentPoint: record.treatmentPoint ?? area.treatmentPoint, standingWaterSource: area.standingWaterSource,
    latitude: record.latitude, longitude: record.longitude,
  });
  const location = locationRecordId ? await resolveLocation(locationRecordId) : newLocation ? await createLocation(newLocation, user) : null;
  if (!location) {
    const [spot] = await loadReviewSpots({ ids: [area.id] });
    const pests = [record.pestsObserved ?? spot?.pests ?? []].flat();
    const signs = [record.signsObserved ?? spot?.signs ?? []].flat();
    if (!spot || !waitsForReview({ ...spot, pests, signs })) {
      await zite.activityAreas.update({ id: area.id, record });
      return { address: toLocationSummary(current).address, stayed: true };
    }
  }
  // One save, so activity is never left under its old location with a new pin.
  await zite.activityAreas.update({ id: area.id, record: { ...record, inspection: location ? [await visitFor(area, location)] : null } });
  await dropEmptyInspection(inspectionId).catch(error => console.error(`Inspection ${inspectionId} was left empty.`, error));
  return { address: location ? toLocationSummary(location).address : '' };
}

/**
 * The location a request belongs to after its place was edited: a known address, or for a drain or area the street spot
 * there, and a new one when neither exists. Undefined when it stays where it is, null when the new place has no pin or address.
 */
export async function locationForEditedRequest(
  request: Pick<SewerBaitingRequestsRecordType, 'id' | 'locationRecord' | 'locationOfSewer' | 'crossStreet' | 'latitude' | 'longitude' | 'sourceType'>,
  place: { location: string; crossStreet: string; zipCode: string; latitude: number | null; longitude: number | null },
  user: User,
): Promise<string | null | undefined> {
  const current = firstId(request.locationRecord) ? await resolveLocation(firstId(request.locationRecord)) : null;
  const before = { location: request.locationOfSewer ?? '', crossStreet: request.crossStreet, latitude: request.latitude ?? null, longitude: request.longitude ?? null };
  if (!current || !movedAway(before, place, toLocationSummary(current))) return undefined;
  const { latitude, longitude } = place;
  if (latitude === null || longitude === null || !hasAddress(place)) return null;
  const locations = await loadLocations();
  const known = (request.sourceType ? null : likelyLocation(place, nearbyLocations(place, locations))) ?? streetSpotAt({ latitude, longitude }, locations)?.id;
  if (known) return known;
  const type = request.sourceType ? streetType(request.sourceType) : typeForPin({ location: place.location, locationType: '', treatmentPoint: '' });
  return (await createLocation({ key: `request:${request.id}:${placeKey(place)}`, ...kindAndType(type), address: place.location, crossStreet: place.crossStreet, zipCode: place.zipCode, latitude, longitude }, user)).id;
}

/** Files activity under a location, or moves it there. Activity already on a request stays where it is. */
export async function assignActivityToLocation(activityIds: readonly string[], target: { id?: string; create?: NewLocation }, user: User) {
  const areas = await Promise.all([...new Set(activityIds)].map(id => zite.activityAreas.findOne({ id })));
  const found = areas.filter((area): area is ActivityAreasRecordType => Boolean(area));
  if (!found.length || found.length !== areas.length) throw new ZiteError('NOT_FOUND', 'Some of this activity no longer exists. Refresh the page and try again.');
  const spots = await loadReviewSpots({ ids: found.map(area => area.id) });
  // The lookup leaves out archived complaints' activity and "no activity" records. Those don't move.
  if (spots.length !== found.length) throw new ZiteError('CONFLICT', 'Some of this activity can’t be moved. Refresh the page and try again.');
  if (spots.some(spot => spot.state !== 'unsent' && spot.locationRecordId)) throw new ZiteError('CONFLICT', 'This activity is already on a baiting request, so it can’t be moved.');
  const location = target.id ? await requireLocation(target.id) : target.create ? await createLocation(target.create, user) : null;
  if (!location) throw new ZiteError('BAD_REQUEST', 'Choose a location.');
  const before = new Set(found.map(area => firstId(area.inspection)).filter(Boolean));
  for (const area of found) await fileActivity(area, location);
  for (const id of before) await dropEmptyInspection(id);
  return toLocationSummary(location);
}

export async function linkComplaintToLocation(complaint: ComplaintsRecordType, location: LocationsRecordType) {
  await zite.complaints.update({ id: complaint.id, record: { locationRecord: [location.id] } });
  // Activity logged before the complaint had a location comes along, unless its pin is somewhere else.
  // A drain or vault is its own location, so a supervisor files it in Review.
  const { records } = await zite.activityAreas.findAll({ filters: { complaint: complaint.id }, limit: 500 });
  for (const area of records) {
    if (firstId(area.inspection) || isDrain(pointMarked(area.treatmentPoint ?? '', area.standingWaterSource ?? ''))) continue;
    const feet = feetBetween({ latitude: area.latitude ?? null, longitude: area.longitude ?? null }, toLocationSummary(location));
    if (feet === null ? area.noActivityObserved : feet <= NEARBY_FEET) await fileActivity(area, location);
  }
}

/** Links a complaint by itself only when its Location ID and address both match. Never blocks saving the complaint. */
export async function autoLinkComplaint(complaint: ComplaintsRecordType) {
  if (firstId(complaint.locationRecord) || !cleanLocationId(complaint.locationId)) return false;
  try {
    const [holder] = await holdersOf(complaint.locationId ?? '');
    const location = holder ? await resolveLocation(holder) : null;
    if (!location || location.archived) return false;
    // A merged location keeps its old numbers, so compare against the number the complaint carries.
    const match = matchComplaint(
      { locationId: complaint.locationId ?? '', address: complaint.address ?? '', blockLot: '' },
      [{ ...toLocationSummary(location), legacyId: cleanLocationId(complaint.locationId) }],
    );
    if (match.type !== 'link') return false;
    await linkComplaintToLocation(complaint, location);
    return true;
  } catch (error) {
    console.error(`Complaint ${complaint.id} was saved, but its location was not linked.`, error);
    return false;
  }
}

export type LocationSuggestion = LocationSummary & { reason: 'different_address' | 'block_lot' | 'address' | 'nearby'; feet: number | null };

/** What a complaint could belong to, best match first. */
export async function suggestForComplaint(complaint: ComplaintsRecordType): Promise<LocationSuggestion[]> {
  // Once its address is corrected, the location it is linked to would match by number and hide the right one.
  const linkedId = firstId(complaint.locationRecord);
  const locations = (await loadLocations()).filter(location => location.id !== linkedId);
  const match = matchComplaint({ locationId: complaint.locationId ?? '', address: complaint.address ?? '', blockLot: complaint.blockLot ?? '' }, locations);
  const point = { latitude: complaint.latitude ?? null, longitude: complaint.longitude ?? null };
  const matched = match.type === 'none' ? [] : match.type === 'link' ? [match.id] : match.ids;
  const reason = match.type === 'ask' ? match.reason : 'address';
  const properties = locations.filter(location => location.kind === 'Property' && !matched.includes(location.id));
  return [
    ...locations.filter(location => matched.includes(location.id)).map(location => ({ ...location, reason, feet: feetBetween(point, location) })),
    ...nearbyLocations(point, properties).slice(0, 5).map(location => ({ ...location, reason: 'nearby' as const })),
  ];
}

/** A new location at the complaint's address. Asking again once it has one there, such as after a lost answer, returns that one. */
export async function createLocationForComplaint(complaint: ComplaintsRecordType, user: User) {
  const address = complaint.address ?? '';
  const current = firstId(complaint.locationRecord) ? await resolveLocation(firstId(complaint.locationRecord)) : null;
  if (current && !offersNewLocation(address, toLocationSummary(current))) return toLocationSummary(current);
  const taken = complaint.locationId ? (await holdersOf(complaint.locationId)).length > 0 : false;
  const location = await createLocation({
    key: `complaint-location:${complaint.id}:${addressKey(address)}`,
    ...kindAndType(propertyType(complaint.locationType ?? '')),
    address,
    crossStreet: complaint.crossStreet ?? '',
    zipCode: complaint.zipCode ?? '',
    blockLot: complaint.blockLot ?? '',
    latitude: complaint.latitude ?? null,
    longitude: complaint.longitude ?? null,
  }, user, taken ? '' : complaint.locationId ?? '');
  await linkComplaintToLocation(complaint, location);
  return toLocationSummary(location);
}

/** Ids linked to a location in either direction. Only the street spot stores the link. */
async function nearbyIds(id: string) {
  const { rows } = await zite.sql({
    query: `SELECT "targetLocationsId"::text AS id FROM "LocationsLocations" WHERE "sourceLocationsId" = $1::uuid
      UNION SELECT "sourceLocationsId"::text AS id FROM "LocationsLocations" WHERE "targetLocationsId" = $1::uuid`,
    params: [id],
  });
  return rows.map(row => text(row.id)).filter(other => other && other !== id);
}

/** Whoever added a location or made a visit there can correct it. So can a supervisor. */
export async function canEditLocation(location: Pick<LocationsRecordType, 'id' | 'addedBy'>, user: { id: string; isSupervisor: boolean }) {
  if (user.isSupervisor || [location.addedBy ?? []].flat().includes(user.id)) return true;
  return (await zite.inspections.findAll({ filters: { locationRecord: location.id, technician: user.id }, limit: 1 })).records.length > 0;
}

/** Everything known about one location. */
export async function loadLocationPage(id: string, user: { id: string; isSupervisor: boolean }) {
  const supervisor = user.isSupervisor;
  const record = await requireLocation(id);
  const location = toLocationSummary(record);
  const [locations, linkedIds, spots, requestRows, inspectionRows, users, canEdit] = await Promise.all([
    loadLocations(),
    nearbyIds(record.id),
    loadReviewSpots({ locationIds: [record.id], includeNone: true }),
    zite.sewerBaitingRequests.findAll({ filters: { locationRecord: record.id }, limit: 200, sort: [{ field: 'createdAt', direction: 'desc' }] }),
    zite.inspections.findAll({ filters: { locationRecord: record.id }, limit: 500, sort: [{ field: 'inspectedAt', direction: 'desc' }] }),
    zite.auth.findAllUsers({ appIds: [APP_ID], limit: 200 }),
    record.archived ? false : canEditLocation(record, user),
  ]);
  const names = new Map(users.records.map(user => [user.id, user.name?.trim() || user.email]));
  const linked = locations.filter(item => linkedIds.includes(item.id));
  // A street spot has no complaints of its own. The ones at its linked addresses are shown as related.
  const relatedFrom = kindFromStored(record.kind) === 'Street spot' ? linked.filter(item => item.kind === 'Property').map(item => item.id) : [];
  const complaintsAt = async (locationIds: string[]) => {
    if (!locationIds.length) return [];
    const { records } = await zite.complaints.findAll({
      filters: { locationRecord: locationIds.length === 1 ? locationIds[0]! : { in: locationIds } },
      fields: ['complaintId', 'status', 'dateReceived', 'unitNumber', 'complaintType', 'address', 'archived'],
      limit: 200,
      sort: [{ field: 'dateReceived', direction: 'desc' }],
    });
    return records.filter(item => supervisor || !item.archived).map(item => ({
      id: item.id, complaintId: item.complaintId ?? '', status: item.status ?? 'Open', dateReceived: item.dateReceived ?? '',
      unitNumber: item.unitNumber ?? '', complaintType: item.complaintType ?? '', address: item.address ?? '', archived: Boolean(item.archived),
    }));
  };
  const [complaints, related, visits] = await Promise.all([
    complaintsAt([record.id]), complaintsAt(relatedFrom), loadPestecResponses(requestRows.records.map(request => request.id)),
  ]);
  return {
    location,
    canEdit,
    archived: Boolean(record.archived),
    otherNearbyAddresses: record.otherNearbyAddresses ?? '',
    linked,
    suggested: nearbyLocations(location, locations.filter(item => item.id !== record.id && item.kind === 'Property' && !linkedIds.includes(item.id))).slice(0, 20),
    /** Every other location close by, for merging duplicates. */
    nearby: nearbyLocations(location, locations.filter(item => item.id !== record.id)).slice(0, 20),
    complaints,
    related,
    inspections: visitsByDay(inspectionRows.records.map(inspection => ({
      id: inspection.id,
      date: inspection.dateObserved ? text(inspection.dateObserved).slice(0, 10) : '',
      at: inspection.inspectedAt ? new Date(inspection.inspectedAt).toISOString() : '',
      technicianName: names.get(firstId(inspection.technician)) ?? 'Staff member',
      externalNumber: inspection.externalInspectionNumber ?? '',
      canNumber: canNumberVisit(inspection, user),
      activity: spots.filter(spot => spot.inspectionId === inspection.id),
    })), sfDayOf),
    requests: requestRows.records.map(request => ({
      id: request.id, requestNumber: request.requestNumber ?? '', status: request.status ?? 'Not sent', pestecStatus: request.pestecStatus ?? '',
      sentAt: request.sentToPestecAt ? text(request.sentToPestecAt) : '', acknowledgedAt: request.acknowledgedAt ? text(request.acknowledgedAt) : '',
      visits: visits.filter(visit => visit.requestId === request.id),
    })),
  };
}

const canNumberVisit = (inspection: { technician?: string | string[] | null }, user: { id: string; isSupervisor: boolean }) => user.isSupervisor || firstId(inspection.technician) === user.id;

/** Saves the number a visit has in the separate inspections database. */
export async function saveInspectionNumber(id: string, externalNumber: string, user: { id: string; isSupervisor: boolean }) {
  const visit = await zite.inspections.findOne({ id });
  if (!visit) throw new ZiteError('NOT_FOUND', 'That visit no longer exists.');
  if (!canNumberVisit(visit, user)) throw new ZiteError('FORBIDDEN', 'Only the technician who made this visit, or a supervisor, can change its number.');
  await zite.inspections.update({ id, record: { externalInspectionNumber: externalNumber || null } });
}

export type LocationEdit = {
  id: string; kind: LocationKind;
  /** Left out by a page that was open since before there were four types. */
  type?: LocationType;
  address: string; crossStreet?: string; zipCode?: string; blockLot?: string;
  latitude: number | null; longitude: number | null; nearbyIds: string[]; otherNearbyAddresses?: string;
};

export async function updateLocationRecord(input: LocationEdit, user: { id: string; isSupervisor: boolean }) {
  const record = await requireLocation(input.id);
  // The form shows the old place, so saving it here would put that place's address and pin on the one that was kept.
  if (record.id !== input.id) throw new ZiteError('CONFLICT', `Nothing was saved. This location was merged into ${record.locationId || record.address} while you were editing. Close editing and check that one.`);
  if (record.archived) throw new ZiteError('CONFLICT', 'This location is archived, so it can’t be changed. A supervisor can restore it first.');
  if (!(await canEditLocation(record, user))) throw new ZiteError('FORBIDDEN', 'Only someone who added or visited this location, or a supervisor, can change it.');
  const saved = typeFromStored(record.kind);
  const type = input.type ?? (kindOfType(saved) === input.kind ? saved : plainType(input.kind));
  const onStreet = kindOfType(type) === 'Street spot';
  // The option's own name stays unless the type really changed.
  const kind = record.kind && saved === type ? record.kind : await optionToSave(type);
  await zite.locations.update({
    id: record.id,
    record: {
      kind,
      address: input.address.trim(),
      crossStreet: input.crossStreet?.trim() || null,
      zipCode: input.zipCode?.trim() || null,
      blockLot: input.blockLot?.trim() || null,
      latitude: input.latitude,
      longitude: input.longitude,
      nearbyLocations: onStreet ? input.nearbyIds.filter(id => id !== record.id) : [],
      otherNearbyAddresses: onStreet ? input.otherNearbyAddresses?.trim() || null : null,
    },
  });
}

/** Moves everything from one location to another. The old ID keeps working and leads to the new location. */
export async function mergeLocations(fromId: string, intoId: string) {
  const [from, into] = await Promise.all([zite.locations.findOne({ id: fromId }), requireLocation(intoId)]);
  if (!from) throw new ZiteError('NOT_FOUND', 'That location no longer exists. Refresh the page and try again.');
  // Following the earlier merge would move the wrong location, and a merge can't be undone.
  if (from.mergedIntoId) throw new ZiteError('CONFLICT', 'This location was already merged into another one. Refresh the page.');
  if (from.id === into.id) throw new ZiteError('BAD_REQUEST', 'Choose a different location to merge into.');
  if (into.archived) throw new ZiteError('BAD_REQUEST', 'Restore the other location before merging into it.');
  const move = async (find: () => Promise<{ records: Array<{ id: string }> }>, update: (id: string) => Promise<unknown>) => {
    // Moved records drop out of the search, so keep reading the first page until it is empty.
    for (let round = 0; round < 100; round += 1) {
      const { records } = await find();
      if (!records.length) return;
      for (const { id } of records) await update(id);
    }
    throw new ZiteError('CONFLICT', 'This location has too much history to move at once. Merge it again to finish.');
  };
  const at = { filters: { locationRecord: from.id }, limit: 100 };
  const record = { locationRecord: [into.id] };
  await move(() => zite.complaints.findAll({ ...at, fields: ['complaintId'] }), id => zite.complaints.update({ id, record }));
  await move(() => zite.inspections.findAll(at), id => zite.inspections.update({ id, record }));
  await move(() => zite.sewerBaitingRequests.findAll(at), id => zite.sewerBaitingRequests.update({ id, record }));
  const { rows } = await zite.sql({ query: `SELECT "sourceLocationsId"::text AS id FROM "LocationsLocations" WHERE "targetLocationsId" = $1::uuid`, params: [from.id] });
  for (const row of rows) {
    const spot = await zite.locations.findOne({ id: text(row.id) });
    if (!spot || spot.id === from.id) continue;
    const next = [...new Set([spot.nearbyLocations ?? []].flat().map(id => (id === from.id ? into.id : id)))].filter(id => id !== spot.id);
    await zite.locations.update({ id: spot.id, record: { nearbyLocations: next } });
  }
  if (kindFromStored(into.kind) === 'Street spot') {
    const nearby = [into.nearbyLocations ?? [], from.nearbyLocations ?? []].flat(2).filter(id => id !== from.id && id !== into.id);
    const lines = [into.otherNearbyAddresses, from.otherNearbyAddresses].flatMap(value => (value ?? '').split('\n')).map(line => line.trim()).filter(Boolean);
    await zite.locations.update({ id: into.id, record: { nearbyLocations: [...new Set(nearby)], otherNearbyAddresses: [...new Set(lines)].join('\n') || null } });
  }
  // Last, so a merge that stops halfway can be run again.
  await zite.locations.update({ id: from.id, record: { archived: true, mergedIntoId: into.id, nearbyLocations: [] } });
  return toLocationSummary(into);
}

export async function setLocationArchived(id: string, archived: boolean) {
  const record = await requireLocation(id);
  if (archived && (await loadReviewSpots({ locationIds: [record.id] })).some(spot => waitsForReview(spot) || spot.state === 'in_request')) {
    throw new ZiteError('CONFLICT', 'This location has activity that hasn’t been sent to Pestec. Send or move it first.');
  }
  await zite.locations.update({ id: record.id, record: { archived } });
}

