import type { MapLayer, MapRecord } from './activity-map.types';
import { hasRats } from './pest-details';

/**
 * SF.gov data palette from DESIGN.md (`--chart-1` .. `--chart-5` and `--brand`).
 * Google Maps SVG Symbols require literal color strings rather than CSS var() references,
 * so these match apps/rat-complaint-reports/src/index.css 1:1.
 */
export const MAP_COLORS = {
  brand: '#043578',
  complaint: '#2A60AF', // --chart-1
  low: '#1B674D', // --chart-3 (SF green 4)
  moderate: '#E0A81A', // --chart-2 (SF data gold)
  high: '#C55236', // --chart-4 (SF data red/terracotta)
  unset: '#7D61B3', // --chart-5 (SF data purple)
  mosquito: '#1F1F1F',
  cockroach: '#7A3B10',
  repeat: '#D92D20',
  stroke: '#FFFFFF',
  selectedStroke: '#043578',
  me: '#1A73E8', // The dot for where the phone is, as on Google Maps
} as const;

// Distinct pin silhouettes (centered around 0,0 for Google Maps Symbol icons; 24x24 viewBox for legend SVGs).
export const PIN_SVG_PATHS: Record<MapLayer, { mapPath: string; anchor: [number, number]; legendPath: string }> = {
  // Teardrop pin for Complaints
  complaints: {
    mapPath: 'M 0,0 C -2,-3 -7,-8 -7,-13 A 7,7 0 1,1 7,-13 C 7,-8 2,-3 0,0 Z',
    anchor: [0, 0],
    legendPath: 'M12 22c-2-3-7-8-7-12a7 7 0 1 1 14 0c0 4-5 9-7 12Z',
  },
  // Diamond for Activity Areas
  areas: {
    mapPath: 'M 0,-9 L 9,0 L 0,9 L -9,0 Z',
    anchor: [0, 0],
    legendPath: 'M12 3l9 9-9 9-9-9 9-9Z',
  },
  // Rounded square badge for Baiting Requests
  requests: {
    mapPath: 'M -7,-7 L 7,-7 L 7,7 L -7,7 Z',
    anchor: [0, 0],
    legendPath: 'M5 5h14v14H5V5Z',
  },
  // Hexagon badge for Pestec Treatment Locations
  pestec: {
    mapPath: 'M 0,-9 L 8,-4.5 L 8,4.5 L 0,9 L -8,4.5 L -8,-4.5 Z',
    anchor: [0, 0],
    legendPath: 'M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5Z',
  },
};

export function activityLevelColor(level: string): string {
  switch (level) {
    case 'Low':
      return MAP_COLORS.low;
    case 'Moderate':
      return MAP_COLORS.moderate;
    case 'High':
      return MAP_COLORS.high;
    default:
      return MAP_COLORS.unset;
  }
}

export function pestecStatusColor(record: {
  treated: string;
  obstructed: boolean;
  mosquitoesSeen: string;
}): string {
  if (record.mosquitoesSeen && record.mosquitoesSeen !== 'None') return MAP_COLORS.high;
  if (record.obstructed || record.treated === 'Not baited') return MAP_COLORS.moderate;
  if (record.treated === 'Baited') return MAP_COLORS.low;
  return MAP_COLORS.unset;
}

export function pinFillColor(record: MapRecord): string {
  if (record.kind === 'complaints') return MAP_COLORS.complaint;
  if (record.kind === 'pestec') return pestecStatusColor(record);
  return activityLevelColor(record.activityLevel);
}

export type PinPest = 'Mosquitoes' | 'Cockroaches';

/** Which pest a pin shows. The diamonds are colored by how bad the rats are, so activity without rats gets a picture of the pest. */
export function pinPest(record: MapRecord): PinPest | null {
  if (record.kind !== 'areas' || hasRats(record.pests, record.signsObserved)) return null;
  return record.pests.includes('Mosquitoes') ? 'Mosquitoes' : record.pests.includes('Cockroaches') ? 'Cockroaches' : null;
}

/** "mosquito reports" */
export const pestReports = (pest: PinPest) => (pest === 'Mosquitoes' ? 'mosquito reports' : 'cockroach reports');

/** Every pest a report should show on the map, even when it also has rats. */
export const pestsShown = (record: MapRecord): PinPest[] =>
  (record.kind === 'areas' ? (['Mosquitoes', 'Cockroaches'] as const).filter(pest => record.pests.includes(pest)) : []);

export const repeatCountOf = (record: MapRecord) => (record.kind === 'areas' ? record.repeatCount : 0);

const PEST_PINS: Record<PinPest, { color: string; label: string; lines: string; shapes: string }> = {
  Mosquitoes: {
    color: MAP_COLORS.mosquito,
    label: 'Mosquito activity',
    lines: 'M16 10V5M14.5 13 10.5 11 9 7M17.5 13 21.5 11 23 7M14.3 15.5 8.5 16.5 6 20M17.7 15.5 23.5 16.5 26 20M14.6 17 11.5 21 11 26M17.4 17 20.5 21 21 26',
    shapes: '<circle cx="16" cy="10.8" r="1.8"/><ellipse cx="16" cy="15" rx="2.2" ry="2.8"/><ellipse cx="16" cy="21.3" rx="1.5" ry="4.8"/><ellipse cx="11.6" cy="17.8" rx="1.5" ry="5" transform="rotate(50 11.6 17.8)" opacity=".75"/><ellipse cx="20.4" cy="17.8" rx="1.5" ry="5" transform="rotate(-50 20.4 17.8)" opacity=".75"/>',
  },
  Cockroaches: {
    color: MAP_COLORS.cockroach,
    label: 'Cockroach activity',
    lines: 'M15 9C14 6 12 5 9.5 5M17 9C18 6 20 5 22.5 5M12.5 14 9 12.5 7.5 10M19.5 14 23 12.5 24.5 10M12 17.5H7.5L6 19.5M20 17.5H24.5L26 19.5M12.5 21 9 23 8 26M19.5 21 23 23 24 26',
    shapes: '<ellipse cx="16" cy="10.2" rx="2.6" ry="2"/><ellipse cx="16" cy="18" rx="4.6" ry="7.2"/>',
  },
};

/** The pest from above, in a circle. `hollow` swaps the colors, for older activity. A repeat catch basin gets a red ring and its count. `total` is how many reports the pin stands for: a blue number beside it, on a picture 48 wide instead of 32. */
export function pestPinUrl(pest: PinPest, { ring, hollow = false, count = 0, total = 0 }: { ring?: string; hollow?: boolean; count?: number; total?: number } = {}): string {
  const { color, lines, shapes } = PEST_PINS[pest];
  const [ground, ink] = hollow ? [MAP_COLORS.stroke, color] : [color, MAP_COLORS.stroke];
  const edge = ring ?? (count ? MAP_COLORS.repeat : undefined);
  const number = total > 99 ? '99+' : String(total);
  const tag = 9 + number.length * 5;
  const badge = total
    ? `<rect x="21" y="1" width="${tag}" height="14" rx="7" fill="${MAP_COLORS.brand}" stroke="${MAP_COLORS.stroke}"/><text x="${21 + tag / 2}" y="11.4" text-anchor="middle" font-family="Arial,sans-serif" font-size="9.5" font-weight="700" fill="${MAP_COLORS.stroke}">${number}</text>`
    : count
    ? `<circle cx="25" cy="7" r="6.5" fill="${MAP_COLORS.repeat}" stroke="${MAP_COLORS.stroke}"/><text x="25" y="10.2" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" font-weight="700" fill="${MAP_COLORS.stroke}">${count > 9 ? '9+' : count}</text>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${total ? 48 : 32}" height="32" viewBox="0 0 ${total ? 48 : 32} 32"><circle cx="16" cy="16" r="14" fill="${ground}" stroke="${edge ?? ink}" stroke-width="${edge ? 3 : 2}"/>`
    + `<path d="${lines}" fill="none" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><g fill="${ink}">${shapes}</g>${badge}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Where a searched address is: an open ring with four ticks. It has no fill, so it never looks like a record, and what is under it shows. */
export function foundSpotUrl(): string {
  const path = 'M9 20a11 11 0 1 0 22 0a11 11 0 1 0-22 0M20 3v10M20 27v10M3 20h10M27 20h10';
  const line = (color: string, width: number) => `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">${line(MAP_COLORS.stroke, 6)}${line(MAP_COLORS.selectedStroke, 3)}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function layerLabel(kind: MapLayer): string {
  switch (kind) {
    case 'complaints':
      return 'Complaint';
    case 'areas':
      return 'Activity';
    case 'requests':
      return 'Baiting request';
    case 'pestec':
      return 'Treatment visit';
  }
}

/** What a pin is, in words. */
export function recordLabel(record: MapRecord, pest = pinPest(record)): string {
  const label = pest ? PEST_PINS[pest].label : layerLabel(record.kind);
  const count = repeatCountOf(record);
  return count ? `${label}, repeat catch basin (${count} times)` : label;
}

export function recordTitle(record: MapRecord): string {
  if (record.kind === 'complaints') {
    return record.address || (record.crossStreet ? `Near ${record.crossStreet}` : `Complaint ${record.complaintId}`);
  }
  return record.location || (record.crossStreet ? `Near ${record.crossStreet}` : layerLabel(record.kind));
}

/** What a record's address opens: the location it is filed under, or else the record it belongs to. */
export function recordTarget(record: MapRecord): { to: '/locations/$id' | '/complaints/$id' | '/baiting-requests/$id'; id: string } | null {
  if (record.kind === 'complaints') return { to: '/complaints/$id', id: record.id };
  if (record.kind === 'requests') return { to: '/baiting-requests/$id', id: record.id };
  if (record.kind === 'areas') {
    if (record.locationRecordId) return { to: '/locations/$id', id: record.locationRecordId };
    return record.complaintRecordId ? { to: '/complaints/$id', id: record.complaintRecordId } : null;
  }
  if (record.requestId) return { to: '/baiting-requests/$id', id: record.requestId };
  return record.complaintRecordId ? { to: '/complaints/$id', id: record.complaintRecordId } : null;
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

/** `dir_action=navigate` starts turn-by-turn directions on a phone. Google shows the route first when it can't tell where the person is. */
const directionsTo = (destination: string) => `https://www.google.com/maps/dir/?api=1&destination=${destination}&dir_action=navigate`;

export const directionsUrl = (lat: number, lng: number) => directionsTo(`${lat},${lng}`);

/** Directions to the complaint: the pin when there is one, otherwise the address. */
export function complaintDirectionsUrl(complaint: { latitude: number | null; longitude: number | null; address: string; zipCode: string }): string {
  if (complaint.latitude !== null && complaint.longitude !== null) return directionsUrl(complaint.latitude, complaint.longitude);
  if (!complaint.address) return '';
  const place = [complaint.address, 'San Francisco, CA', complaint.zipCode].filter(Boolean).join(', ');
  return directionsTo(encodeURIComponent(place));
}
