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
