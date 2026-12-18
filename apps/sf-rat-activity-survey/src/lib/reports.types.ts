export type AttachmentRef = { url: string; filename: string; mimeType?: string };

export type ComplaintSummary = {
  id: string;
  complaintId: string;
  caseNumber: string;
  locationId: string;
  dateReceived: string;
  locationType: string;
  address: string;
  crossStreet: string;
  unitNumber: string;
  blockLot: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  complaintType: string;
  methodReceived: string;
  facilityName: string;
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
};

export type NoteView = { id: string; noteDate: string; note: string; noteType: string; createdAt: string; authorId: string; authorName?: string };
export type ActivityView = {
  id: string; location: string; crossStreet: string; locationType: string; zipCode: string;
  latitude: number | null; longitude: number | null; details: string; signsObserved: string[];
  activityLevel: string; photos: AttachmentRef[]; createdAt: string; dateObserved: string;
};
export type RequestView = {
  id: string; locationOfSewer: string; crossStreet: string; dateActivityObserved: string; complaintIdEntered: string; observedRodentActivity: string[];
  pestsObserved: string[]; otherActivity: string; treeWellsWithActivity: number | null;
  catchBasinsWithActivity: number | null; activityLevel: string; foodAndGarbageSources: string;
  harborageSitesObserved: string; additionalInformation: string; photosOrMaps: AttachmentRef[];
  zipCode: string; latitude: number | null; longitude: number | null; status: string;
  sentToPestecAt: string; needsResend: boolean; createdAt: string; requestedBy?: string;
};
export type ComplaintDetails = {
  complaint: ComplaintSummary; notes: NoteView[]; activityAreas: ActivityView[]; requests: RequestView[];
};
export type TeamMember = { id: string; name: string; email: string };
export type PestecRecipient = { id: string; email: string; name: string };
