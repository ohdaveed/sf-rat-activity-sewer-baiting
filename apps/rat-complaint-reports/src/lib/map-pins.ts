import type { MapLayer, MapRecord } from './activity-map.types';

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
  // Rounded square badge for Sewer Baiting Requests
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

export function layerLabel(kind: MapLayer): string {
  switch (kind) {
    case 'complaints':
      return 'Complaint';
    case 'areas':
      return 'Activity area';
    case 'requests':
      return 'Baiting request';
    case 'pestec':
      return 'Pestec treatment';
  }
}

export function recordTitle(record: MapRecord): string {
  if (record.kind === 'complaints') {
    return record.address || (record.crossStreet ? `Near ${record.crossStreet}` : `Complaint ${record.complaintId}`);
  }
  return record.location || (record.crossStreet ? `Near ${record.crossStreet}` : layerLabel(record.kind));
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
