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
  stroke: '#FFFFFF',
  selectedStroke: '#043578',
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

export function activityLevelBadgeClass(level: string): string {
  switch (level) {
    case 'Low':
      return 'border-transparent bg-success-soft text-success shadow-none';
    case 'Moderate':
      return 'border-transparent bg-accent text-accent-foreground shadow-none';
    case 'High':
      return 'border-transparent bg-destructive-soft text-destructive shadow-none';
    default:
      return 'border-transparent bg-muted text-muted-foreground shadow-none';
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

/** Activity with mosquitoes and no rats. The diamonds are colored by how bad the rats are, so these get their own pin. */
export const isMosquitoPin = (record: MapRecord) =>
  record.kind === 'areas' && record.pests.includes('Mosquitoes') && !hasRats(record.pests, record.signsObserved);

/** A mosquito from above, in a circle. `hollow` swaps the colors, for older activity. */
export function mosquitoPinUrl({ ring, hollow = false }: { ring?: string; hollow?: boolean } = {}): string {
  const [ground, ink] = hollow ? [MAP_COLORS.stroke, MAP_COLORS.mosquito] : [MAP_COLORS.mosquito, MAP_COLORS.stroke];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="${ground}" stroke="${ring ?? ink}" stroke-width="${ring ? 3 : 2}"/>`
    + `<g fill="none" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 10V5M14.5 13 10.5 11 9 7M17.5 13 21.5 11 23 7M14.3 15.5 8.5 16.5 6 20M17.7 15.5 23.5 16.5 26 20M14.6 17 11.5 21 11 26M17.4 17 20.5 21 21 26"/></g>`
    + `<g fill="${ink}"><circle cx="16" cy="10.8" r="1.8"/><ellipse cx="16" cy="15" rx="2.2" ry="2.8"/><ellipse cx="16" cy="21.3" rx="1.5" ry="4.8"/><ellipse cx="11.6" cy="17.8" rx="1.5" ry="5" transform="rotate(50 11.6 17.8)" opacity=".75"/><ellipse cx="20.4" cy="17.8" rx="1.5" ry="5" transform="rotate(-50 20.4 17.8)" opacity=".75"/></g></svg>`;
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
      return 'Pestec treatment';
  }
}

/** What a pin is, in words. */
export const recordLabel = (record: MapRecord) => (isMosquitoPin(record) ? 'Mosquito activity' : layerLabel(record.kind));

export function recordTitle(record: MapRecord): string {
  if (record.kind === 'complaints') {
    return record.address || (record.crossStreet ? `Near ${record.crossStreet}` : `Complaint ${record.complaintId}`);
  }
  return record.location || (record.crossStreet ? `Near ${record.crossStreet}` : layerLabel(record.kind));
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
