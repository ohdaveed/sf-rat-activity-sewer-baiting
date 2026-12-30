import type { ActivityState } from './activity-groups';
import type { SupportRef } from './source-request';
import type { FailureStatus } from './treatment-failures';

export const MAP_LAYERS = ['complaints', 'areas', 'requests', 'pestec'] as const;
export type MapLayer = (typeof MAP_LAYERS)[number];

export const DEFAULT_MAP_LAYERS = ['complaints', 'areas', 'requests'] as const;

export const MAP_PESTS = ['Mosquitoes', 'Rats', 'Cockroaches'] as const;
export type MapPest = (typeof MAP_PESTS)[number];

// Kept only to read older bookmarked map URLs that filtered by a specific rat sign.
export const MAP_SIGNS = ['Droppings', 'Rub Marks', 'Gnawing', 'Damaged Toters', 'Live Rodent', 'Burrows', 'Other'] as const;

export const MAP_LEVELS = ['Low', 'Moderate', 'High'] as const;
export type MapLevel = (typeof MAP_LEVELS)[number];

export const MAP_RANGES = ['30', '90', '180', '365', 'all'] as const;
export type MapRange = (typeof MAP_RANGES)[number];

export type MapStaffMember = {
  id: string;
  name: string;
};

export type MapComplaintItem = {
  id: string;
  kind: 'complaints';
  complaintId: string;
  caseNumber311: string;
  address: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  status: string;
  /** Such as "Animals and Pests / Rats". What the caller said, before anyone visited. */
  complaintType: string;
  locationType: string;
  technicianId: string;
  technicianName: string;
  dateDay: string;
};

export type MapActivityAreaItem = {
  id: string;
  kind: 'areas';
  complaintRecordId: string;
  complaintId: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  locationType: string;
  signsObserved: string[];
  /** How bad the rats are. Mosquitoes have their own level. */
  activityLevel: string;
  mosquitoLevel: string;
  /** Where Pestec's notice stands for larvae or pupae in a catch basin. '' when it isn't a treatment failure. */
  failureStatus: FailureStatus | '';
  technicianId: string;
  technicianName: string;
  state: ActivityState;
  requestId: string;
  requestNumber: string;
  locationRecordId: string;
  locationId: string;
  noActivityObserved: boolean;
  pests: string[];
  pestDetails: string[];
  /** Only mosquitoes, cockroaches or another pest: nothing here needs a baiting request. */
  otherPestsOnly: boolean;
  /** Times larvae or pupae were found in this catch basin in 12 months. 0 unless it's a repeat. */
  repeatCount: number;
  /** What Pestec should treat here. '' means nobody has said. */
  treatmentPoint: string;
  /** Requests this activity is evidence for. */
  supports: SupportRef[];
  /** The request that covers it, so it needs none of its own. */
  coveredBy: SupportRef | null;
  dateDay: string;
};

export type MapBaitingRequestItem = {
  id: string;
  kind: 'requests';
  requestNumber: string;
  complaintRecordId: string;
  complaintId: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  signsObserved: string[];
  activityLevel: string;
  technicianId: string;
  technicianName: string;
  dateDay: string;
  status: string;
  pestecStatus: string;
  /** Pestec has baited at least one point. */
  baited: boolean;
  sentToPestecAt: string;
  overdue: boolean;
  acknowledgementLate: boolean;
  /** Edited since it was sent, or Pestec's link no longer works. */
  needsResend: boolean;
  isTestSendOnly: boolean;
  /** Activity nearby that backs it. */
  supportingIds: string[];
};

export type MapPestecLocationItem = {
  id: string;
  kind: 'pestec';
  visitId: string;
  requestId: string;
  requestNumber: string;
  complaintRecordId: string;
  complaintId: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  structureType: string;
  structureId: string;
  pucId: string;
  treated: string;
  baitProduct: string;
  baitEaten: string;
  obstructed: boolean;
  obstructionTypes: string[];
  missingHardware: string[];
  hardwareReplaced: boolean;
  standingWater: string;
  mosquitoesSeen: string;
  mosquitoLevel: string;
  visitType: string;
  pestecTechnician: string;
  technicianId: string;
  technicianName: string;
  dateDay: string;
};

export type MapRecord =
  | MapComplaintItem
  | MapActivityAreaItem
  | MapBaitingRequestItem
  | MapPestecLocationItem;

export type ActivityMapPayload = {
  today: string;
  complaints: MapComplaintItem[];
  /** Every Open complaint per technician, whatever its date. `complaints` holds only the newest 2,000. */
  openComplaints: Array<{ technicianId: string; count: number }>;
  areas: MapActivityAreaItem[];
  requests: MapBaitingRequestItem[];
  pestec?: MapPestecLocationItem[];
  staff: MapStaffMember[];
  truncated: {
    complaints: boolean;
    areas: boolean;
    requests: boolean;
    pestec?: boolean;
  };
};

export type MapFilterState = {
  layers: MapLayer[];
  pest: string;
  level: string;
  tech: string;
  /** Only repeat catch basins, from the last 12 months whatever the range. */
  repeats: boolean;
  /** Only what staff still have to do something about, whatever the range. */
  needsAction: boolean;
  range: MapRange;
};

export type MapKpis = {
  /** Open complaints of any date. Only the technician filter changes it. */
  openComplaints: number;
  /** Requests that match every filter, the date range included. */
  baitingRequests: number;
  /** How many of `baitingRequests` are still to send, counted as Needs action counts them. */
  requestsNotSent: number;
  topZip: { zip: string; count: number } | null;
};

export type FilteredMapResult = {
  complaints: MapComplaintItem[];
  areas: MapActivityAreaItem[];
  requests: MapBaitingRequestItem[];
  pestec: MapPestecLocationItem[];
  visibleRecords: MapRecord[];
  visibleMapped: MapRecord[];
  visibleUnmappedCount: number;
  layerCounts: Record<MapLayer, { total: number; mapped: number }>;
  kpis: MapKpis;
};
