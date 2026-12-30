import type { ActivityRow } from './activity-row';
import type { AttachmentRef, PestecVisitView } from './reports.types';
import type { SignLevelMap } from './sign-levels';
import type { SupportRef } from './source-request';

export const BAITING_SIGNS = [
  'Droppings',
  'Rub Marks',
  'Gnawing',
  'Damaged Toters',
  'Live Rodent',
  'Burrows',
  'Other',
] as const;
export type BaitingSign = (typeof BAITING_SIGNS)[number];

export const BAITING_PESTS = ['Rats', 'Mice', 'Cockroaches', 'Other pest'] as const;
export type BaitingPest = (typeof BAITING_PESTS)[number];

export const BAITING_LEVELS = ['Low', 'Moderate', 'High'] as const;
export type BaitingLevel = (typeof BAITING_LEVELS)[number];

// The options are the words the Delivery column shows. "Waiting to send" and "Test send" narrow "Not sent", and "Needs resend" narrows
// "Sent to Pestec". "Waiting to send" leaves out test sends that are treated and closed requests: see `waitsToSend`.
export const BAITING_STATUS_FILTERS = ['All', 'Sent to Pestec', 'Not sent', 'Waiting to send', 'Test send', 'Needs resend'] as const;
export type BaitingStatusFilter = (typeof BAITING_STATUS_FILTERS)[number];

export const BAITING_PESTEC_STATUS_FILTERS = [
  'All',
  'Not sent',
  'Awaiting Pestec',
  'Queued with Pestec',
  'Overdue',
  'Not confirmed',
  'Responded',
  'Treated',
  'Could not treat',
  'Closed',
] as const;
export type BaitingPestecStatusFilter = (typeof BAITING_PESTEC_STATUS_FILTERS)[number];

export const BAITING_RANGES = ['all', '30', '90', '180', '365'] as const;
export type BaitingRange = (typeof BAITING_RANGES)[number];

export const BAITING_SORT_FIELDS = ['dateObserved', 'location', 'activityLevel', 'status', 'requestedBy'] as const;
export type BaitingSortField = (typeof BAITING_SORT_FIELDS)[number];
export type BaitingSortDir = 'asc' | 'desc';

export type BaitingRequestListRow = {
  id: string;
  requestNumber: string;
  locationOfSewer: string;
  crossStreet: string;
  zipCode: string;
  complaintRecordId: string;
  complaintId: string;
  complaintIdEntered: string;
  observedRodentActivity: string[];
  pestsObserved: string[];
  otherActivity: string;
  otherActivityNote: string;
  cockroachesInCatchBasin: boolean;
  mosquitoLarvaeInCatchBasin: boolean;
  activityLevel: string;
  treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null;
  requestedById: string;
  /** Who logged the activity on it, or the activity that supports it. */
  loggedByIds: string[];
  requestedByName: string;
  dateActivityObserved: string;
  status: string;
  pestecStatus: string;
  /** Pestec has baited at least one point. */
  baited: boolean;
  /** Late, by the same rules as Pestec results. Both can be true. */
  overdue: boolean;
  acknowledgementLate: boolean;
  /** Pestec confirmed receipt of the request. */
  acknowledged: boolean;
  sentToPestecAt: string;
  demoSentAt: string;
  lastEditedAt: string;
  needsResend: boolean;
  /** Empty once the link is revoked, until the request is sent again. */
  pestecLinkExpiresAt: string;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
};

export type BaitingRequestDetail = {
  id: string;
  requestNumber: string;
  /** Empty strings on requests made before locations and batches existed. */
  locationRecordId: string;
  locationId: string;
  batchNumber: string;
  locationOfSewer: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  dateActivityObserved: string;
  complaintRecordId: string;
  complaintId: string;
  complaintIdEntered: string;
  complaintAddress: string;
  activityAreaId: string;
  observedRodentActivity: string[];
  signLevels: SignLevelMap;
  pestsObserved: string[];
  otherActivity: string;
  otherActivityNote: string;
  cockroachesInCatchBasin: boolean;
  mosquitoLarvaeInCatchBasin: boolean;
  activityLevel: string;
  treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null;
  foodAndGarbageSources: string;
  harborageSitesObserved: string;
  additionalInformation: string;
  photosOrMaps: AttachmentRef[];
  requestedById: string;
  requestedByName: string;
  status: string;
  pestecStatus: string;
  sentToPestecAt: string;
  demoSentAt: string;
  lastEditedAt: string;
  needsResend: boolean;
  resendCount: number;
  pestecLinkVersion: number;
  pestecLinkExpiresAt: string;
  firstPestecResponseAt: string;
  lastPestecVisitAt: string;
  emailFirstOpenedAt: string;
  acknowledgedAt: string;
  /** Why a supervisor closed the request, when pestecStatus is Closed. */
  closeReason: string;
  createdAt: string;
  pestecVisits: PestecVisitView[];
  canManage: boolean;
  /** Only supervisors send to Pestec. */
  canSend: boolean;
  activity: Array<ActivityRow & { id: string; technicianName: string; pestDetails: string[] }>;
  /** Set when the source was placed on the map: what it is, how far to look, and where exactly. */
  sourceType: string;
  areaFeet: number | null;
  exactSpot: string;
  supportSummary: string;
  /** Activity nearby that backs this request. */
  supporting: Array<ActivityRow & { id: string; locationRecordId: string; technicianName: string; treat: string; waiting: boolean; coverable: boolean; coveredBy: SupportRef | null }>;
  /** Supporting activity can be marked as covered while Pestec has this request or has treated it. */
  canCover: boolean;
  /** Set for supervisors when Pestec can be asked again: the places to choose from, and a first draft of the message. */
  askAgain: { message: string; places: Array<{ id: string; label: string; sure: boolean }> } | null;
  /** A supervisor can say the places Pestec didn't bait need nothing more. */
  canSettle: boolean;
  previousRequest: SupportRef | null;
  /** `sent` is false while the second request is saved, or went to the test address only. */
  nextRequest: (SupportRef & { sent: boolean }) | null;
};

export type DuplicateBaitingMatch = {
  id: string;
  requestNumber: string;
  location: string;
  dateObserved: string;
  requestedByName: string;
  reason: 'distance' | 'complaint_id' | 'intersection';
  distanceFeet: number | null;
};

export type BaitingListFilters = {
  who: 'mine' | 'all';
  q: string;
  status: BaitingStatusFilter;
  pestecStatus: BaitingPestecStatusFilter;
  sign: string;
  level: string;
  tech: string;
  range: BaitingRange;
  sortBy: BaitingSortField;
  sortDir: BaitingSortDir;
  page: number;
};
