export const IMPORT_FIELD_KEYS = [
  'complaintId',
  'caseNumber',
  'locationId',
  'dateReceived',
  'dateAssigned',
  'dateClosed',
  'status',
  'complaintType',
  'complaintCategory',
  'complaintCategoryAndType',
  'locationType',
  'publicRightOfWay',
  'publicRightOfWayDescription',
  'address',
  'addressPermitted',
  'crossStreet',
  'unitNumber',
  'zipCode',
  'blockLot',
  'methodReceived',
  'assignedInspector',
  'inspectorFallback',
  'facilityName',
  'facilityOwnership',
  'facilityContactName',
  'facilityContactPhone',
  'facilityContactEmail',
  'complaintDetails',
  'complaintNotes',
  'abatementNotes',
  'reasonForClosure',
  'latitude',
  'longitude',
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELD_KEYS)[number];

export type ColumnMappingTarget = ImportFieldKey | 'ignore' | 'pii_blocked';

export type StaffMemberOption = {
  id: string;
  name: string;
  email: string;
};

export type ParsedNoteEntry = {
  noteDate: string;
  note: string;
};

export type NormalizedComplaintImportRow = {
  rowNumber: number;
  complaintId: string;
  caseNumber: string;
  locationId: string;
  dateReceived: string;
  dateAssigned: string;
  dateClosed: string;
  status: 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';
  locationType: 'Residential' | 'Business' | 'Park' | 'City Owned Property' | 'Street / Sidewalk' | 'Other';
  complaintType: 'Animals and Pests / Rats' | 'Animals and Pests / Mice' | 'Animals and Pests / Other';
  isRodentRelated: boolean;
  rawComplaintType: string;
  methodReceived: '311' | 'Phone' | 'Email' | 'Walk-in' | 'Referral' | '';
  address: string;
  crossStreet: string;
  isIntersection: boolean;
  unitNumber: string;
  zipCode: string;
  blockLot: string;
  latitude: number | null;
  longitude: number | null;
  assignedInspectorId: string;
  assignedInspectorLabel: string;
  facilityName: string;
  facilityOwnership: string;
  facilityContactName: string;
  facilityContactPhone: string;
  facilityContactEmail: string;
  complaintDetails: string;
  notes: ParsedNoteEntry[];
};

export type RowValidationOutcome =
  | {
      kind: 'ready';
      rowNumber: number;
      record: NormalizedComplaintImportRow;
    }
  | {
      kind: 'skipped';
      rowNumber: number;
      complaintId: string;
      address: string;
      reason: string;
    }
  | {
      kind: 'problem';
      rowNumber: number;
      complaintId: string;
      address: string;
      reasons: string[];
      rawRow: string[];
    };

export type ValidationSummary = {
  ready: Array<Extract<RowValidationOutcome, { kind: 'ready' }>>;
  skipped: Array<Extract<RowValidationOutcome, { kind: 'skipped' }>>;
  problems: Array<Extract<RowValidationOutcome, { kind: 'problem' }>>;
  footerRowsIgnored: number;
  rodentReadyCount: number;
  otherReadyCount: number;
};

export type CsvImportContext = {
  currentUserId: string;
  currentUserName: string;
  currentUserEmail: string;
  isSupervisor: boolean;
  staff: StaffMemberOption[];
  existingComplaintIds: string[];
};

export type ImportedComplaintRef = {
  id: string;
  complaintId: string;
  address: string;
  crossStreet: string;
  zipCode: string;
  isIntersection: boolean;
  needsGeocode: boolean;
};

export type ImportBatchResult = {
  created: ImportedComplaintRef[];
  skippedDuplicates: string[];
  notesCreated: number;
  linkedBaitingRequests: number;
  failed: Array<{ rowNumber: number; complaintId: string; error: string }>;
  /** Saved, but something else still needs a person. */
  warnings: Array<{ rowNumber: number; complaintId: string; error: string }>;
};

export type GeocodeBatchItem = {
  id: string;
  complaintId: string;
  address: string;
  crossStreet: string;
  isIntersection: boolean;
};

export type GeocodeBatchResult = {
  mappedIds: string[];
  needsPin: GeocodeBatchItem[];
};

export type ComplaintExportRow = {
  complaintId: string;
  caseNumber: string;
  locationId: string;
  address: string;
  crossStreet: string;
  unitNumber: string;
  zipCode: string;
  blockLot: string;
  locationType: string;
  complaintType: string;
  methodReceived: string;
  status: string;
  dateReceived: string;
  dateAssigned: string;
  dateClosed: string;
  assignedInspectorName: string;
  facilityName: string;
  facilityOwnership: string;
  geocodeStatus: string;
  latitude: number | null;
  longitude: number | null;
  complaintDetails: string;
  archived: boolean;
};
