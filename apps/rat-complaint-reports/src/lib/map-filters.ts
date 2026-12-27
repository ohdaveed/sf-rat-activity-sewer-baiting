import { addDays } from './pestec-timing';
import { DEFAULT_MAP_LAYERS, MAP_LAYERS } from './activity-map.types';
import { hasRats } from './pest-details';
import type {
  ActivityMapPayload,
  FilteredMapResult,
  MapActivityAreaItem,
  MapFilterState,
  MapLayer,
  MapRange,
  MapRecord,
} from './activity-map.types';

export const DEFAULT_MAP_FILTERS: MapFilterState = {
  layers: [...DEFAULT_MAP_LAYERS],
  pest: '',
  level: '',
  tech: '',
  repeats: false,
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

/** Rats and mosquitoes each have their own level; cockroaches are filtered by pest only. */
const areaMatches = (area: Pick<MapActivityAreaItem, 'pests' | 'signsObserved' | 'activityLevel' | 'mosquitoLevel'>, pest: string, level: string) => {
  if (!areaHasPest(area, pest)) return false;
  if (!level) return true;
  if (pest === 'Mosquitoes') return area.mosquitoLevel === level;
  if (pest === 'Cockroaches') return false;
  if (pest === 'Rats') return area.activityLevel === level;
  return area.activityLevel === level || area.mosquitoLevel === level;
};

const requestMatches = (request: Pick<MapActivityAreaItem, 'signsObserved' | 'activityLevel'>, pest: string, level: string) =>
  (!pest || pest === 'Rats') && (!level || request.activityLevel === level);

export function filterMapData(payload: ActivityMapPayload, filters: MapFilterState): FilteredMapResult {
  const activeLayers = new Set<MapLayer>(filters.layers);
  const cutoff = cutoffDayForRange(payload.today, filters.range);
  const hasActivityFilter = Boolean(filters.pest || filters.level);

  const areas = payload.areas.filter(
    area => (filters.repeats ? area.repeatCount > 0 : awaitsRequest(area) || matchesDate(area.dateDay, cutoff))
      && (!filters.tech || area.technicianId === filters.tech)
      && areaMatches(area, filters.pest, filters.level),
  );

  const matchingRequests = payload.requests.filter(
    request =>
      matchesDate(request.dateDay, cutoff)
      && (!filters.tech || request.technicianId === filters.tech)
      && requestMatches(request, filters.pest, filters.level),
  );

  const requests = filters.repeats ? [] : matchingRequests;

  // When a pest or level filter is active, keep only complaints linked to matching activity or baiting requests
  // in the active date window (without requiring the activity author to match the complaint's assigned inspector).
  let matchingComplaintIds: Set<string> | null = null;
  let matchingRequestIds: Set<string> | null = null;
  if (hasActivityFilter) {
    matchingComplaintIds = new Set<string>();
    matchingRequestIds = new Set<string>();
    for (const area of payload.areas) {
      if (area.complaintRecordId && (awaitsRequest(area) || matchesDate(area.dateDay, cutoff)) && areaMatches(area, filters.pest, filters.level)) {
        matchingComplaintIds.add(area.complaintRecordId);
      }
    }
    for (const request of payload.requests) {
      if (matchesDate(request.dateDay, cutoff) && requestMatches(request, filters.pest, filters.level)) {
        matchingRequestIds.add(request.id);
        if (request.complaintRecordId) {
          matchingComplaintIds.add(request.complaintRecordId);
        }
      }
    }
  }

  const matchingComplaints = payload.complaints.filter(
    complaint =>
      matchesDate(complaint.dateDay, cutoff)
      && (!filters.tech || complaint.technicianId === filters.tech)
      && (!matchingComplaintIds || matchingComplaintIds.has(complaint.id)),
  );

  const complaints = filters.repeats ? [] : matchingComplaints;

  const pestec = (payload.pestec ?? []).filter(
    loc => {
      const linkedRequestMatches = !matchingRequestIds || Boolean(loc.requestId && matchingRequestIds.has(loc.requestId));
      const mosquitoMatches = filters.pest === 'Mosquitoes'
        && Boolean(loc.mosquitoesSeen && loc.mosquitoesSeen !== 'None')
        && (!filters.level || loc.mosquitoLevel === filters.level);
      return !filters.repeats
        && matchesDate(loc.dateDay, cutoff)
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

  // The number tiles follow the pest, level, technician and date filters. Hiding a layer or showing only repeat
  // catch basins changes the pins, not the numbers. Open complaints is work still to do, so only the technician changes it.
  const openComplaints = payload.openComplaints
    .filter(group => !filters.tech || group.technicianId === filters.tech)
    .reduce((total, group) => total + group.count, 0);

  const requestsNotSent = matchingRequests.filter(item => item.status !== 'Sent to Pestec').length;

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
      baitingRequests: matchingRequests.length,
      requestsNotSent,
      topZip,
    },
  };
}

/** What the Baiting requests number tile says under its count. */
export function baitingRequestsNote(total: number, notSent: number): string {
  if (!total) return 'None in this period';
  if (!notSent) return 'All sent to Pestec';
  if (notSent < total) return `${notSent.toLocaleString()} waiting to send to Pestec`;
  return total === 1 ? 'Waiting to send to Pestec' : 'All waiting to send to Pestec';
}

/** The filters for "Show pins here". The pins are what the area counted, and an area counts more than repeat catch basins. */
export function filtersForPins(filters: MapFilterState, measure: MapLayer): MapFilterState {
  return { ...filters, repeats: false, layers: MAP_LAYERS.filter(layer => layer === measure || filters.layers.includes(layer)) };
}

export function isDefaultMapFilters(filters: MapFilterState): boolean {
  return (
    filters.layers.length === DEFAULT_MAP_LAYERS.length
    && DEFAULT_MAP_LAYERS.every(layer => filters.layers.includes(layer))
    && !filters.pest
    && !filters.level
    && !filters.tech
    && !filters.repeats
    && filters.range === DEFAULT_MAP_FILTERS.range
  );
}
