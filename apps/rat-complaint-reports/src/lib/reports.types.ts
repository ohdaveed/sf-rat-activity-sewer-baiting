import type { SupportRef } from './source-request';
import type { LocationSummary } from './locations';
import type { ActivityState } from './activity-groups';
import type { SignLevelMap } from './sign-levels';

export type AttachmentRef = { url: string; filename: string; mimeType?: string };

export type ComplaintSummary = {
  id: string;
  complaintId: string;
  caseNumber: string;
  locationId: string;
  /** The linked location record, or ''. */
  locationRecordId: string;
  dateReceived: string;
  locationType: string;
  address: string;
  crossStreet: string;
  unitNumber: string;
  blockLot: string;
  censusTract: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  complaintType: string;
  methodReceived: string;
  facilityName: string;
  facilityWebsite: string;
  facilityOwnership: string;
  facilityContactName: string;
  facilityContactPhone: string;
  facilityContactEmail: string;
  assignedProgram: string;
  assignedInspector: string[];
  dateAssigned: string;
  complaintDetails: string;
  status: string;
  dateClosed: string;
  geocodeStatus: string;
  sourceDocuments: AttachmentRef[];
  archived: boolean;
  createdAt: string;
  /** Set by listComplaints only: the Pestec state of the complaint's baiting requests, or null when none were sent. */
  pestec?: QueuePestecSummary | null;
};

/** Pestec state for one complaint in the queue, from its linked Baiting Requests. */
export type QueuePestecState = 'Overdue' | 'Not confirmed' | 'Awaiting Pestec' | 'Could not treat' | 'Responded' | 'Treated' | 'Closed' | 'Test send';
export type QueuePestecSummary = {
  state: QueuePestecState | null;
  /** Pestec has baited at least one point on the request `state` describes. */
  baited: boolean;
  /** Pestec visits not marked Reviewed: new ones and those flagged for follow-up. */
  unreviewed: number;
  /** Pestec is late or didn't finish, or a report is unreviewed. */
  needsAttention: boolean;
};

export type NoteView = { id: string; noteDate: string; note: string; noteType: string; createdAt: string };
export type ActivityView = {
  pests: string[]; pestDetails: string[]; otherPestsOnly: boolean;
  id: string; location: string; crossStreet: string; locationType: string; zipCode: string;
  latitude: number | null; longitude: number | null; details: string; signsObserved: string[];
  signLevels: SignLevelMap; activityLevel: string; photos: AttachmentRef[]; createdAt: string;
  loggedAt: string; noActivityObserved: boolean; treatmentPoint: string; exactSpot: string;
  /** The location it is filed under. '' while it still needs one. */
  locationRecordId?: string;
  /** How many edits are kept, so two people can't overwrite each other. */
  editCount: number;
  /** Whether this activity has gone to Pestec; sent activity can't be edited. */
  state?: ActivityState;
  /** The request that covers it, so it needs none of its own. */
  coveredBy?: SupportRef | null;
};
export type RequestView = {
  id: string; locationOfSewer: string; dateActivityObserved: string; observedRodentActivity: string[];
  signLevels: SignLevelMap;
  pestsObserved: string[]; otherActivity: string; treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null; activityLevel: string; foodAndGarbageSources: string;
  harborageSitesObserved: string; additionalInformation: string; photosOrMaps: AttachmentRef[];
  zipCode: string; latitude: number | null; longitude: number | null; status: string;
  sentToPestecAt: string; demoSentAt: string; needsResend: boolean; createdAt: string;
  requestNumber: string; pestecStatus: string; pestecLinkVersion: number; pestecLinkExpiresAt: string;
  firstPestecResponseAt: string; lastPestecVisitAt: string; emailFirstOpenedAt: string; acknowledgedAt: string;
  pestecVisits: PestecVisitView[];
  /** Why a supervisor closed the request, when pestecStatus is Closed. */
  closeReason?: string;
  /** Made from logged pins, which may have no signs recorded. */
  hasLoggedActivity?: boolean;
};
export type PestecLocationView = {
  id: string; location: string; structureType: string; structureId: string; pucId: string; latitude: number | null; longitude: number | null;
  treated: string; baitProduct: string; baitPlaced: number | null; baitConsumed: number | null; baitUnit: string; undilutedOz: number | null; baitEaten: string;
  /** Staff-only invoice detail; omitted from the view sent to Pestec. */
  reasonNotBaited?: string;
  evidence: string[]; obstructed: boolean; obstructionTypes: string[]; obstructionNotes: string; missingHardware: string[];
  hardwareReplaced: boolean; standingWater: string; mosquitoesSeen: string; mosquitoLevel: string; photos: AttachmentRef[];
  notes: string; sortOrder: number;
};
export type PestecVisitView = {
  id: string; requestId: string; visitType: string; dateResponded: string; pestecTechnician: string;
  overallNotes: string; photos: AttachmentRef[]; source: string; reviewStatus: string; reviewedAt: string; submittedAt: string;
  /** DPH-internal: what still needs doing, or what did. Never sent to Pestec. */
  reviewNote: string;
  /** DPH-internal invoice total; omitted from the view sent to Pestec. */
  invoiceBaitTotal?: number | null;
  mosquitoAlertSentAt: string; locations: PestecLocationView[];
  /** Staff emails about this report with no record of being sent. Never sent to Pestec. */
  emailsMissing?: Array<'report' | 'mosquitoes'>;
};
export type DphContact = { id: string; email: string; name: string; type: string };
export type BaitProduct = { id: string; label: string; active: boolean };
export type ComplaintDetails = {
  /** Lists that leave out older entries. */
  capped: { notes: boolean; activity: boolean; requests: boolean };
  complaint: ComplaintSummary; location: LocationSummary | null; notes: NoteView[]; activityAreas: ActivityView[]; requests: RequestView[];
};
export type TeamMember = { id: string; name: string; email: string };
export type PestecRecipient = { id: string; email: string; name: string };
