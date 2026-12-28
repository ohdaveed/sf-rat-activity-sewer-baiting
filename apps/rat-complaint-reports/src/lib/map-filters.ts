import { addDays } from './pestec-timing';
import { DEFAULT_MAP_LAYERS, MAP_LAYERS } from './activity-map.types';
import { needsResend } from './baiting-logic';
import { hasRats } from './pest-details';
import type {
  ActivityMapPayload,
  FilteredMapResult,
  MapActivityAreaItem,
  MapBaitingRequestItem,
  MapComplaintItem,
  MapFilterState,
  MapLayer,
  MapRange,
  MapRecord,
} from './activity-map.types';

/** `range` is what Pins opens with. Grid and Neighborhoods open with a longer one: see `defaultRangeFor`. */
export const DEFAULT_MAP_FILTERS: MapFilterState = {
  layers: [...DEFAULT_MAP_LAYERS],
  pest: '',
  level: '',
  tech: '',
  repeats: false,
  needsAction: false,
  range: '30',
};

/** Non-zero finite coordinates suitable for placing a map pin. */
export function hasValidCoordinates(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  return !(lat === 0 && lng === 0);
}

/** Inclusive SF calendar day cutoff for a range preset, or null for all time. */
export function cutoffDayForRange(today: string, range: MapRange): string | null {
  if (range === 'all') return null;
  const days = Number(range);
  if (!Number.isFinite(days) || days <= 0) return null;
  return addDays(today, -(days - 1));
}

const matchesDate = (day: string, cutoff: string | null) => !cutoff || (Boolean(day) && day >= cutoff);

/** Activity waiting for a baiting request stays on the map however old it is. */
export const awaitsRequest = (area: Pick<MapActivityAreaItem, 'state' | 'treatmentPoint' | 'noActivityObserved' | 'coveredBy' | 'otherPestsOnly'>) =>
  (area.state === 'in_request' || (area.state === 'unsent' && area.treatmentPoint !== 'None')) && !area.coveredBy && !area.noActivityObserved && !area.otherPestsOnly;

const areaHasPest = (area: Pick<MapActivityAreaItem, 'pests' | 'signsObserved'>, pest: string) => {
  if (!pest) return true;
  if (pest === 'Rats') return hasRats(area.pests, area.signsObserved);
  return area.pests.includes(pest);
};

/** Cockroaches have no activity level, so one picked before them, or in an old link, doesn't apply. */
export const levelForPest = (pest: string, level: string) => (pest === 'Cockroaches' ? '' : level);

/** Rats and mosquitoes each have their own level. */
const areaMatches = (area: Pick<MapActivityAreaItem, 'pests' | 'signsObserved' | 'activityLevel' | 'mosquitoLevel'>, pest: string, level: string) => {
  if (!areaHasPest(area, pest)) return false;
  if (!level) return true;
  if (pest === 'Mosquitoes') return area.mosquitoLevel === level;
  if (pest === 'Rats') return area.activityLevel === level;
  return area.activityLevel === level || area.mosquitoLevel === level;
};

const requestMatches = (request: Pick<MapActivityAreaItem, 'signsObserved' | 'activityLevel'>, pest: string, level: string) =>
  (!pest || pest === 'Rats') && (!level || request.activityLevel === level);

/** A complaint about rats or mice, going by what the caller said. The other pests have no complaint type of their own. */
const isRodentComplaint = (complaint: Pick<MapComplaintItem, 'complaintType'>) => /\b(rats|mice)\b/i.test(complaint.complaintType);

/** No request or treatment failure notice yet, and one is needed. Activity already on a request is left to that request. */
const areaNeedsAction = (area: MapActivityAreaItem) => (area.state === 'unsent' && awaitsRequest(area)) || area.failureStatus === 'Waiting';

/** Still to send. A test send never counts as sent, but once it is treated or closed there is nothing left to send. */
const waitsToSend = (request: Pick<MapBaitingRequestItem, 'status' | 'pestecStatus'>) =>
  request.status !== 'Sent to Pestec' && request.pestecStatus !== 'Treated' && request.pestecStatus !== 'Closed';

/** To send, to send again, or to follow up with Pestec. The same request states as Needs attention on Complaints. */
const requestNeedsAction = (request: MapBaitingRequestItem) => {
  if (request.pestecStatus === 'Closed') return false;
  return waitsToSend(request) || needsResend(request) || request.overdue || request.acknowledgementLate
    || request.pestecStatus === 'Could not treat' || request.pestecStatus === 'Responded';
};

export function filterMapData(payload: ActivityMapPayload, filters: MapFilterState): FilteredMapResult {
  const activeLayers = new Set<MapLayer>(filters.layers);
  const cutoff = cutoffDayForRange(payload.today, filters.range);
  const { pest, repeats, needsAction } = filters;
  const level = levelForPest(pest, filters.level);

  const areas = payload.areas.filter(
    area => (repeats || needsAction || awaitsRequest(area) || matchesDate(area.dateDay, cutoff))
      && (!repeats || area.repeatCount > 0)
      && (!needsAction || areaNeedsAction(area))
      && (!filters.tech || area.technicianId === filters.tech)
      && areaMatches(area, pest, level),
  );

  const requestsOfAnyDate = payload.requests.filter(
    request => (!filters.tech || request.technicianId === filters.tech) && requestMatches(request, pest, level),
  );
  const requestsInRange = requestsOfAnyDate.filter(request => matchesDate(request.dateDay, cutoff));
  const requests = repeats ? [] : needsAction ? requestsOfAnyDate.filter(requestNeedsAction) : requestsInRange;

  // A pest or level filter keeps a complaint or treatment visit by the activity and requests linked to it. The link
  // counts whatever its date or technician, so Pins and the area views keep the same ones.
  const matchingComplaintIds = new Set<string>();
  const matchingRequestIds = new Set<string>();
  for (const area of payload.areas) {
    if (area.complaintRecordId && areaMatches(area, pest, level)) matchingComplaintIds.add(area.complaintRecordId);
  }
  for (const request of payload.requests) {
    if (!requestMatches(request, pest, level)) continue;
    matchingRequestIds.add(request.id);
    if (request.complaintRecordId) matchingComplaintIds.add(request.complaintRecordId);
  }
  const hasActivityFilter = Boolean(pest || level);

  const complaints = repeats ? [] : payload.complaints.filter(
    complaint =>
      (needsAction ? complaint.status === 'Open' : matchesDate(complaint.dateDay, cutoff))
      && (!filters.tech || complaint.technicianId === filters.tech)
      // A rat complaint nobody has visited has no activity yet, so it goes by its own type. Its level isn't known.
      && (!hasActivityFilter || matchingComplaintIds.has(complaint.id) || (pest === 'Rats' && !level && isRodentComplaint(complaint))),
  );

  // A treatment visit is work Pestec has done. What it leaves to do shows on its request.
  const pestec = repeats || needsAction ? [] : (payload.pestec ?? []).filter(
    loc => {
      const linkedRequestMatches = !hasActivityFilter || Boolean(loc.requestId && matchingRequestIds.has(loc.requestId));
      const mosquitoMatches = pest === 'Mosquitoes'
        && Boolean(loc.mosquitoesSeen && loc.mosquitoesSeen !== 'None')
        && (!level || loc.mosquitoLevel === level);
      return matchesDate(loc.dateDay, cutoff)
        && (!filters.tech || loc.technicianId === filters.tech)
        && (linkedRequestMatches || mosquitoMatches);
    },
  );

  const visibleComplaints = activeLayers.has('complaints') ? complaints : [];
  const visibleAreas = activeLayers.has('areas') ? areas : [];
  const visibleRequests = activeLayers.has('requests') ? requests : [];
  const visiblePestec = activeLayers.has('pestec') ? pestec : [];

  const visibleRecords: MapRecord[] = [
    ...visibleComplaints,
    ...visibleAreas,
    ...visibleRequests,
    ...visiblePestec,
  ];
  const visibleMapped: MapRecord[] = [];
  let visibleUnmappedCount = 0;

  for (const record of visibleRecords) {
    if (hasValidCoordinates(record.latitude, record.longitude)) {
      visibleMapped.push(record);
    } else {
      visibleUnmappedCount += 1;
    }
  }

  const layerCounts: Record<MapLayer, { total: number; mapped: number }> = {
    complaints: {
      total: complaints.length,
      mapped: complaints.filter(item => hasValidCoordinates(item.latitude, item.longitude)).length,
    },
    areas: {
      total: areas.length,
      mapped: areas.filter(item => hasValidCoordinates(item.latitude, item.longitude)).length,
    },
    requests: {
      total: requests.length,
      mapped: requests.filter(item => hasValidCoordinates(item.latitude, item.longitude)).length,
    },
    pestec: {
      total: pestec.length,
      mapped: pestec.filter(item => hasValidCoordinates(item.latitude, item.longitude)).length,
    },
  };

  // The number tiles follow the pest, level, technician and date filters. Hiding a layer, or showing only repeat
  // catch basins or what needs action, changes the pins, not the numbers. Open complaints is work still to do, so only the technician changes it.
  const openComplaints = payload.openComplaints
    .filter(group => !filters.tech || group.technicianId === filters.tech)
    .reduce((total, group) => total + group.count, 0);

  const requestsNotSent = requestsInRange.filter(waitsToSend).length;

  const zipCounts = new Map<string, number>();
  for (const record of visibleRecords) {
    const zip = record.zipCode.trim();
    if (!zip) continue;
    zipCounts.set(zip, (zipCounts.get(zip) ?? 0) + 1);
  }
  let topZip: { zip: string; count: number } | null = null;
  for (const [zip, count] of zipCounts.entries()) {
    if (!topZip || count > topZip.count || (count === topZip.count && zip < topZip.zip)) {
      topZip = { zip, count };
    }
  }

  return {
    complaints: visibleComplaints,
    areas: visibleAreas,
    requests: visibleRequests,
    pestec: visiblePestec,
    visibleRecords,
    visibleMapped,
    visibleUnmappedCount,
    layerCounts,
    kpis: {
      openComplaints,
      baitingRequests: requestsInRange.length,
      requestsNotSent,
      topZip,
    },
  };
}

/** What the Baiting requests number tile says under its count. */
export function baitingRequestsNote(total: number, notSent: number): string {
  if (!total) return 'None in this period';
  if (!notSent) return 'None waiting to send to Pestec';
  if (notSent < total) return `${notSent.toLocaleString()} waiting to send to Pestec`;
  return total === 1 ? 'Waiting to send to Pestec' : 'All waiting to send to Pestec';
}

/** The filters for "Show pins here". The pins are what the area counted, and an area counts more than repeat catch basins and what needs action. */
export function filtersForPins(filters: MapFilterState, measure: MapLayer): MapFilterState {
  return { ...filters, repeats: false, needsAction: false, layers: MAP_LAYERS.filter(layer => layer === measure || filters.layers.includes(layer)) };
}

export function isDefaultMapFilters(filters: MapFilterState): boolean {
  return (
    filters.layers.length === DEFAULT_MAP_LAYERS.length
    && DEFAULT_MAP_LAYERS.every(layer => filters.layers.includes(layer))
    && !filters.pest
    && !filters.level
    && !filters.tech
    && !filters.repeats
    && !filters.needsAction
    && filters.range === DEFAULT_MAP_FILTERS.range
  );
}
