// Shapes for the Pestec dashboard, shared by the server loader and the page.

export const DASHBOARD_RANGES = [30, 90, 180, 365] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

/** Bait eaten answers in chart order: how much was taken, then the answers that say nothing about take. */
export const BAIT_EATEN_ORDER = [
  'None eaten', '1-25%', '26-50%', '51-75%', '76-100%', 'All gone - station empty',
  'Not eaten - bait spoiled', 'Bait missing - station damaged or removed', 'Could not check',
] as const;
/** Answers that count as heavy take (more than half the bait gone). */
export const HEAVY_TAKE = ['51-75%', '76-100%', 'All gone - station empty'] as const;
/** Answers that tell us nothing about rodent feeding, so they are left out of the heavy-take share. */
export const UNRATED = ['Not eaten - bait spoiled', 'Bait missing - station damaged or removed', 'Could not check'] as const;
export const MOSQUITO_SEEN = ['Larvae', 'Adults', 'Larvae and adults'] as const;

export type PeriodTotals = {
  visits: number;
  locations: number;
  /** Locations with a bait eaten answer that says how much was taken. */
  rated: number;
  heavy: number;
  obstructed: number;
  missingHardware: number;
  /** Locations obstructed or missing wire or PVC (each location counted once). */
  sewerProblems: number;
  mosquito: number;
};

export type AwaitingRow = {
  requestId: string; requestNumber: string; complaintRecordId: string; complaintId: string;
  zipCode: string; locationOfSewer: string;
  sentDay: string; dueBy: string; daysWaiting: number;
  acknowledged: boolean; overdue: boolean; acknowledgementLate: boolean;
};

export type ReviewRow = {
  visitId: string; requestNumber: string; complaintRecordId: string; complaintId: string;
  dateResponded: string; visitType: string; technician: string; reviewStatus: string; submittedDay: string;
  locations: number; obstructed: number; missingHardware: number; mosquito: number;
};

export type FindingRow = {
  locationId: string; requestNumber: string; complaintRecordId: string; complaintId: string;
  dateResponded: string; structure: string;
  obstructed: boolean; obstructionTypes: string[]; obstructionNotes: string;
  missingHardware: string[]; hardwareReplaced: boolean;
  mosquitoesSeen: string; mosquitoLevel: string; standingWater: string;
};

export type ProductRow = { product: string; unit: string; locations: number; placed: number; consumed: number };

export type PestecDashboard = {
  range: { days: DashboardRange; from: string; to: string; prevFrom: string; prevTo: string };
  /** False until any request has gone to Pestec or any report has come back. */
  hasAnyData: boolean;
  current: PeriodTotals;
  previous: PeriodTotals;
  response: {
    /** Requests sent in the period that Pestec has reported on. */
    responded: number;
    withinTarget: number;
    medianDays: number | null;
    previousMedianDays: number | null;
    /** Median days to respond, by the week the request was sent (Monday, YYYY-MM-DD). */
    weeks: Array<{ week: string; medianDays: number; requests: number }>;
  };
  baitWeeks: Array<{ week: string; total: number; counts: Record<string, number> }>;
  awaiting: AwaitingRow[];
  review: ReviewRow[];
  findings: FindingRow[];
  products: ProductRow[];
  /** A list hit its row limit, so it shows the newest rows only. */
  truncated: boolean;
  /** True when the signed-in user is a Supervisor (controls CSV import access). */
  isSupervisor?: boolean;
};
