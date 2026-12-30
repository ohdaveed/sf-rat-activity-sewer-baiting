import type { z } from 'zod';
import { importRowSchema } from './complaints-csv.schema';
import { sfDayOf } from './pestec-timing';
import type {
  ColumnMappingTarget,
  ComplaintExportRow,
  ImportFieldKey,
  NormalizedComplaintImportRow,
  ParsedNoteEntry,
  StaffMemberOption,
  ValidationSummary,
} from './complaints-csv.types';

export const IMPORT_FIELD_LABELS: Record<ImportFieldKey, string> = {
  complaintId: 'Complaint ID (required)',
  caseNumber: '311 Case #',
  locationId: 'Location ID',
  dateReceived: 'Date Received',
  dateAssigned: 'Date Assigned',
  dateClosed: 'Date Closed',
  status: 'Status',
  complaintType: 'Complaint Type',
  complaintCategory: 'Complaint Category',
  complaintCategoryAndType: 'Complaint Category & Type',
  locationType: 'Location Type',
  publicRightOfWay: 'Located on Public Right-of-Way',
  publicRightOfWayDescription: 'Public Right-of-Way Description',
  address: 'Address (required)',
  addressPermitted: 'Address (Permitted fallback)',
  crossStreet: 'Cross Street',
  unitNumber: 'Unit #',
  zipCode: 'ZIP Code',
  blockLot: 'Block / Lot',
  methodReceived: 'Method Received',
  assignedInspector: 'Assigned Inspector (Supervisors)',
  inspectorFallback: 'Inspector Fallback',
  facilityName: 'Facility / Business Name',
  facilityOwnership: 'Facility Ownership / Permit Owner',
  facilityContactName: 'Facility Contact Name',
  facilityContactPhone: 'Facility Contact Phone',
  facilityContactEmail: 'Facility Contact Email',
  complaintDetails: 'Complaint Details',
  complaintNotes: 'Complaint Notes (splits dated entries)',
  abatementNotes: 'Abatement Notes (added to notes)',
  reasonForClosure: 'Reason for Closure (added to notes)',
  latitude: 'Latitude',
  longitude: 'Longitude',
};

/** Normalize header text into lowercase alphanumeric tokens for reliable matching. */
function normHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Complainant PII column headers are always blocked from import and stripped
 * from problem-row downloads so private contact details never enter the system.
 */
const PII_BLOCKED_HEADERS = new Set<string>([
  'first name',
  'last name',
  'phone',
  'email',
  'complainant name',
  'complainant first name',
  'complainant last name',
  'complainant phone',
  'complainant email',
  'complainant address',
  'complainant contact date',
  'caller name',
  'caller phone',
  'caller email',
  'person notifying',
  'person phone',
  'owner phone',
  'owner email',
  'owner address',
  'owner contact',
]);

export function isPiiBlockedHeader(header: string): boolean {
  return PII_BLOCKED_HEADERS.has(normHeader(header));
}

const HEADER_ALIASES: Record<string, ImportFieldKey> = {
  // Complaint ID
  'complaint number': 'complaintId',
  'complaint id': 'complaintId',
  'complaintid': 'complaintId',
  'complaint no': 'complaintId',
  'case id': 'complaintId',
  // 311 Case #
  '311 case number': 'caseNumber',
  '311 case': 'caseNumber',
  '311 case no': 'caseNumber',
  '311 number': 'caseNumber',
  'sr number': 'caseNumber',
  'service request number': 'caseNumber',
  // Location ID
  'legacy complaint locationid': 'locationId',
  'location id': 'locationId',
  'locationid': 'locationId',
  'establishment location id': 'locationId',
  // Dates
  'date received': 'dateReceived',
  'received date': 'dateReceived',
  'received': 'dateReceived',
  'date assigned': 'dateAssigned',
  'assigned date': 'dateAssigned',
  'date closed': 'dateClosed',
  'closed date': 'dateClosed',
  // Status
  'status': 'status',
  'complaint status': 'status',
  // Complaint type & category
  'complaint type': 'complaintType',
  'complaint types 2': 'complaintType',
  'complaint category': 'complaintCategory',
  'complaintcategoryandtype': 'complaintCategoryAndType',
  'complaint category and type': 'complaintCategoryAndType',
  // Location type & ROW
  'location type': 'locationType',
  'located on a public right of way': 'publicRightOfWay',
  'public right of way': 'publicRightOfWay',
  'public right of way description': 'publicRightOfWayDescription',
  // Address & coordinates
  'address': 'address',
  'street address': 'address',
  'complaint address': 'address',
  'location': 'address',
  'address permitted': 'addressPermitted',
  'cross street': 'crossStreet',
  'cross streets': 'crossStreet',
  'unit': 'unitNumber',
  'unit number': 'unitNumber',
  'apt': 'unitNumber',
  'suite': 'unitNumber',
  'zip': 'zipCode',
  'zip code': 'zipCode',
  'postal code': 'zipCode',
  'block lot': 'blockLot',
  'block lot permitted': 'blockLot',
  'blocklot': 'blockLot',
  'latitude': 'latitude',
  'lat': 'latitude',
  'longitude': 'longitude',
  'lng': 'longitude',
  'lon': 'longitude',
  // Method received
  'how entered': 'methodReceived',
  'method received': 'methodReceived',
  'source': 'methodReceived',
  'intake method': 'methodReceived',
  // Inspector
  'assigned to': 'assignedInspector',
  'assigned inspector': 'assignedInspector',
  'inspector': 'assignedInspector',
  'inspector email': 'assignedInspector',
  'assigned inspector email': 'assignedInspector',
  'inspector completing investigation': 'inspectorFallback',
  // Facility
  'business name': 'facilityName',
  'facility name': 'facilityName',
  'name': 'facilityName',
  'permit owner': 'facilityOwnership',
  'facility ownership': 'facilityOwnership',
  'facility contact name': 'facilityContactName',
  'business contact': 'facilityContactName',
  'facility contact phone': 'facilityContactPhone',
  'contact phone': 'facilityContactPhone',
  'facility contact email': 'facilityContactEmail',
  'contact email': 'facilityContactEmail',
  // Details & notes
  'complaint details': 'complaintDetails',
  'details': 'complaintDetails',
  'description': 'complaintDetails',
  'complaint description': 'complaintDetails',
  'complaint notes': 'complaintNotes',
  'notes': 'complaintNotes',
  'inspection notes': 'complaintNotes',
  'abatement notes': 'abatementNotes',
  'reason for closure': 'reasonForClosure',
};

/**
 * Priority rules when multiple columns match the same target field
 * (e.g., "Complaint Type" beats "Complaint Types 2", "Business Name" beats "Name").
 */
const PREFERRED_HEADER_FOR_FIELD: Partial<Record<ImportFieldKey, string[]>> = {
  complaintType: ['complaint type'],
  locationId: ['legacy complaint locationid', 'location id'],
  facilityName: ['business name', 'facility name'],
  facilityContactName: ['facility contact name'],
  facilityContactPhone: ['facility contact phone'],
  facilityContactEmail: ['facility contact email'],
};

export function autoMapHeaders(headers: string[]): ColumnMappingTarget[] {
  const claimed = new Set<ImportFieldKey>();
  const normalized = headers.map(normHeader);
  const result: ColumnMappingTarget[] = headers.map(() => 'ignore');

  // Pass 1: hard-block complainant PII and claim preferred exact headers first.
  for (let i = 0; i < headers.length; i += 1) {
    const key = normalized[i] ?? '';
    if (PII_BLOCKED_HEADERS.has(key)) {
      result[i] = 'pii_blocked';
      continue;
    }
    const target = HEADER_ALIASES[key];
    if (!target) continue;
    const preferred = PREFERRED_HEADER_FOR_FIELD[target];
    if (preferred && preferred.includes(key) && !claimed.has(target)) {
      result[i] = target;
      claimed.add(target);
    }
  }

  // Pass 2: claim remaining non-PII aliases that have not yet been claimed.
  for (let i = 0; i < headers.length; i += 1) {
    if (result[i] !== 'ignore') continue;
    const key = normalized[i] ?? '';
    const target = HEADER_ALIASES[key];
    if (!target || claimed.has(target)) continue;
    result[i] = target;
    claimed.add(target);
  }

  return result;
}

const unclosedQuote = (row: number) => new Error(`Row ${row} has a quote mark (") that isn’t closed, so the rows after it can’t be read. Remove it in the spreadsheet, then choose the file again.`);

/**
 * RFC-4180 CSV parser supporting quoted commas, escaped quotes, multiline cells, CRLF/LF, and UTF-8 BOM.
 * A quote opens a quoted cell only at its start, so 5" stays as typed.
 */
export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  /** The cell's closing quote was read, so only spaces may follow it. */
  let closed = false;
  let quoteRow = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
          closed = true;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (closed && !/[\s,]/.test(ch)) throw unclosedQuote(quoteRow);
    if (ch === ',' || ch === '\r' || ch === '\n') closed = false;
    if (ch === '"' && !cell.trim()) {
      inQuotes = true;
      quoteRow = rows.length + 1;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (text[i + 1] === '\n') i += 1;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (inQuotes) throw unclosedQuote(quoteRow);
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

/** Neutralize spreadsheet formula injection and RFC-4180 quote any CSV cell. */
export function csvCell(value: unknown): string {
  // A number, such as a negative longitude, is not a formula and stays a number in the spreadsheet.
  if (typeof value === 'number') return String(value);
  const raw = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const safe = /^[=+\-@\t]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** Strip Excel XML carriage-return artifacts and normalize line breaks. */
export function cleanImportedText(value: string): string {
  return value
    .replace(/_x000[dD]_\r?\n?/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
}

const FOOTER_PREFIX_RE = /^(generated on|generated by|status filter|assigned to filter|default columns|columns added|default columns removed|date filter|program filter)\s*:/i;

/** Detect blank lines or SFDPH export footer metadata lines at the bottom of a sheet. */
export function isReportFooterOrBlankRow(row: string[]): boolean {
  const nonEmpty = row.map(cell => cell.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return true;
  if (nonEmpty.length === 1 && FOOTER_PREFIX_RE.test(nonEmpty[0] ?? '')) return true;
  return false;
}

function clampIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const safeDay = Math.min(day, maxDay);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

/** A day that exists, or null: 2/31 is refused, not moved to another day. */
const realIsoDate = (year: number, month: number, day: number) => {
  const iso = clampIsoDate(year, month, day);
  return iso && Number(iso.slice(8)) === day ? iso : null;
};

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

/** Parse YYYY-MM-DD, M/D/YYYY, M/D/YY, M-D-YYYY, M.D.YY, Month D, YYYY, or ISO timestamps into YYYY-MM-DD. */
export function parseFlexibleDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(trimmed);
  if (iso) {
    return realIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  const slashOrDash = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s+.*)?$/.exec(trimmed);
  if (slashOrDash) {
    const rawYear = Number(slashOrDash[3]);
    const year = String(slashOrDash[3]).length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    return realIsoDate(year, Number(slashOrDash[1]), Number(slashOrDash[2]));
  }

  const monthName = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})(?:\s+.*)?$/.exec(trimmed);
  if (monthName) {
    const month = MONTH_MAP[(monthName[1] ?? '').toLowerCase()];
    if (month) return realIsoDate(Number(monthName[3]), month, Number(monthName[2]));
  }

  return null;
}

const NOTE_DATE_LINE_RE = /^(?:(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?|([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4}))(?:\s*[:;\-\u2013\u2014]\s*|\s+|$)(.*)$/;

const daysBetween = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/**
 * The likely year for a note dated only "1/5": the one closest to the note before it, or to the day the complaint came in.
 * Never in the future and, unless the notes go back further, not from more than a month before the complaint.
 */
function dayWithoutYear(month: number, day: number, received: string, previous: string, today: string): string | null {
  const near = previous || received;
  const year = Number(near.slice(0, 4));
  const past = [year - 1, year, year + 1].flatMap(option => clampIsoDate(option, month, day) ?? []).filter(option => option <= today);
  const tooEarly = (option: string) => option < received && daysBetween(option, received) > 30;
  const likely = tooEarly(near) ? past : past.filter(option => !tooEarly(option));
  return likely.sort((a, b) => daysBetween(a, near) - daysBetween(b, near))[0] ?? past.at(-1) ?? null;
}

/**
 * Split multi-entry Complaint Notes text into separate dated ComplaintNotes rows
 * wherever a line starts with a date (e.g. "3/12/26", "6/27/2022:", "1-22-2025:",
 * "September 2, 2025", "3.12.26", or "10/23").
 */
export function splitDatedComplaintNotes(
  rawNotes: string,
  fallbackDate: string,
  extraSections?: { abatementNotes?: string; reasonForClosure?: string },
  todayIso = sfDayOf(new Date()),
): ParsedNoteEntry[] {
  const cleaned = cleanImportedText(rawNotes);
  const results: ParsedNoteEntry[] = [];
  const defaultDay = parseFlexibleDate(fallbackDate) || '';

  if (cleaned) {
    const lines = cleaned.split('\n');
    let currentDate = '';
    let currentLines: string[] = [];

    const flush = () => {
      const body = currentLines.join('\n').trim();
      if (!body) {
        currentLines = [];
        return;
      }
      results.push({
        noteDate: currentDate || defaultDay,
        note: body,
      });
      currentLines = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      const match = NOTE_DATE_LINE_RE.exec(trimmed);
      let matchedDate: string | null = null;
      let remainder = '';

      if (match) {
        if (match[1] && match[2]) {
          const month = Number(match[1]);
          const day = Number(match[2]);
          const yearRaw = match[3];
          // Avoid false positives on numbered list items or ratios when no year is given.
          if (yearRaw) {
            const year = yearRaw.length === 2 ? expandTwoDigitYear(Number(yearRaw)) : Number(yearRaw);
            matchedDate = clampIsoDate(year, month, day);
          } else if (
            month >= 1 && month <= 12 && day >= 1 && day <= 31
            && (/^\d{1,2}\/\d{1,2}(?:\s*[:\-]|$)/.test(trimmed))
          ) {
            matchedDate = dayWithoutYear(month, day, defaultDay || todayIso, currentDate, todayIso);
          }
          remainder = (match[7] ?? '').trim();
        } else if (match[4] && match[5] && match[6]) {
          const month = MONTH_MAP[match[4].toLowerCase()];
          if (month) {
            matchedDate = clampIsoDate(Number(match[6]), month, Number(match[5]));
            remainder = (match[7] ?? '').trim();
          }
        }
      }

      if (matchedDate) {
        flush();
        currentDate = matchedDate;
        // 9/31 is filed under the last day of the month. The line stays as typed, so the slip can be seen.
        const typedDay = Number(match?.[2] ?? match?.[5]);
        if (Number(matchedDate.slice(8)) !== typedDay) currentLines.push(trimmed);
        else if (remainder) currentLines.push(remainder);
      } else {
        currentLines.push(line);
      }
    }

    flush();
  }

  const abatement = cleanImportedText(extraSections?.abatementNotes ?? '');
  if (abatement) {
    results.push({ noteDate: defaultDay, note: `Abatement notes: ${abatement}` });
  }
  const closure = cleanImportedText(extraSections?.reasonForClosure ?? '');
  if (closure) {
    results.push({ noteDate: defaultDay, note: `Reason for closure: ${closure}` });
  }

  return results;
}

/** Extract a 5-digit SF ZIP code (941xx) from an explicit ZIP column or full address string. */
export function extractSfZip(zipValue: string, ...addressCandidates: string[]): string {
  const zipMatch = /\b(941\d{2})(?:-\d{4}|\d{4})?\b/.exec(zipValue.trim());
  if (zipMatch?.[1]) return zipMatch[1];
  for (const text of addressCandidates) {
    const addrMatch = /\b(941\d{2})(?:-\d{4}|\d{4})?\b/.exec(text);
    if (addrMatch?.[1]) return addrMatch[1];
  }
  const fallbackZip = /\b(\d{5})(?:-\d{4})?\b/.exec(zipValue.trim());
  return fallbackZip?.[1] ?? '';
}

/** Clean placeholder addresses like "," or "-" and normalize extra internal spacing. */
export function cleanAddressValue(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || /^[,;\-\s]+$/.test(cleaned)) return '';
  return cleaned;
}

/** Detect intersection strings such as "Market St & 2nd St", "Mission / 17th", or "Eddy St at Larkin St". */
export function detectIntersection(address: string, explicitCrossStreet = ''): {
  isIntersection: boolean;
  street1: string;
  street2: string;
} {
  const cleanAddr = cleanAddressValue(address);
  const cleanCross = cleanAddressValue(explicitCrossStreet);

  // Strip trailing ", San Francisco, CA 941xx" before testing intersection separators.
  const base = cleanAddr
    .replace(/,?\s*san\s+francisco\b.*$/i, '')
    .replace(/\s+ca\s*\d{5}(?:-\d{4}|\d{4})?$/i, '')
    .trim();

  const sepMatch = /^(.+?)\s*(?:&|\band\b|\bat\b|\/|@)\s*(.+)$/i.exec(base);
  if (sepMatch && !/^\d+\s+/.test(sepMatch[1]?.trim() ?? '')) {
    return {
      isIntersection: true,
      street1: (sepMatch[1] ?? '').trim(),
      street2: (sepMatch[2] ?? '').trim(),
    };
  }

  // If no leading street number and an explicit cross street exists, treat as intersection.
  if (cleanCross && base && !/^\d+\s+/.test(base)) {
    return { isIntersection: true, street1: base, street2: cleanCross };
  }

  return { isIntersection: false, street1: base, street2: cleanCross };
}

export function normalizeLocationType(
  rawLocationType: string,
  publicRightOfWay: string,
  facilityTypeHint = '',
): NormalizedComplaintImportRow['locationType'] {
  if (/^(yes|true|1|y)$/i.test(publicRightOfWay.trim())) return 'Street / Sidewalk';
  const combined = `${rawLocationType} ${facilityTypeHint}`.toLowerCase();
  if (/street|sidewalk|right[- ]of[- ]way|alley|sewer|curb|median/.test(combined)) return 'Street / Sidewalk';
  if (/park|playground|plaza|recreation/.test(combined)) return 'Park';
  if (/city[- ]owned|municipal|public building|civic/.test(combined)) return 'City Owned Property';
  if (/residential|single family|duplex|apartment|home|housing|dwelling|condo|sro|hotel/.test(combined)) return 'Residential';
  if (/business|commercial|restaurant|food|retail|store|market|office|warehouse/.test(combined)) return 'Business';
  return rawLocationType.trim() ? 'Other' : 'Residential';
}

export function normalizeComplaintType(
  complaintType: string,
  complaintCategory: string,
  complaintCategoryAndType: string,
): {
  value: NormalizedComplaintImportRow['complaintType'];
  isRodentRelated: boolean;
  rawLabel: string;
} {
  const combined = [complaintType, complaintCategoryAndType, complaintCategory]
    .map(part => cleanImportedText(part).replace(/\n+/g, ' / '))
    .filter(Boolean)
    .join(' | ');
  const lower = combined.toLowerCase();

  if (/\brat\b|\brats\b|\brodent\b|\brodents\b/.test(lower)) {
    return { value: 'Animals and Pests / Rats', isRodentRelated: true, rawLabel: complaintType.trim() || 'Rats' };
  }
  if (/\bmouse\b|\bmice\b/.test(lower)) {
    return { value: 'Animals and Pests / Mice', isRodentRelated: true, rawLabel: complaintType.trim() || 'Mice' };
  }
  return {
    value: 'Animals and Pests / Other',
    isRodentRelated: false,
    rawLabel: complaintType.trim() || complaintCategory.trim() || 'Other',
  };
}

export function normalizeMethodReceived(raw: string): NormalizedComplaintImportRow['methodReceived'] {
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === '-') return '';
  if (lower.includes('311')) return '311';
  if (lower.includes('phone') || lower.includes('call') || lower.includes('voicemail')) return 'Phone';
  if (lower.includes('email') || lower.includes('e-mail') || lower.includes('web')) return 'Email';
  if (lower.includes('walk') || lower.includes('in person') || lower.includes('counter')) return 'Walk-in';
  if (lower.includes('refer') || lower.includes('aps') || lower.includes('city attorney') || lower.includes('agency')) return 'Referral';
  return '';
}

export function normalizeStatus(rawStatus: string, dateClosed: string): NormalizedComplaintImportRow['status'] {
  if (dateClosed) return 'Closed';
  const lower = rawStatus.trim().toLowerCase();
  if (lower === 'closed' || lower === 'abated' || lower === 'resolved' || lower === 'completed') return 'Closed';
  if (lower === 'request sent' || lower === 'referred to pestec' || lower === 'baiting requested') return 'Request Sent';
  if (lower === 'no activity' || lower === 'no evidence' || lower === 'unfounded') return 'No Activity';
  if (lower === 'inspected' || lower === 'activity logged' || lower === 'in progress' || lower === 'reinspection') return 'Inspected';
  return 'Open';
}

function normPerson(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9@.\s]+/g, ' ').replace(/\s+/g, ' ');
}

export function matchStaffInspector(
  rawValue: string,
  staff: StaffMemberOption[],
): StaffMemberOption | null {
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed === '-') return null;
  const lower = trimmed.toLowerCase();

  // 1. Exact email match.
  const byEmail = staff.find(member => member.email.trim().toLowerCase() === lower);
  if (byEmail) return byEmail;

  // 2. Normalized full name ("First Last") or "Last, First" match.
  let flipped = trimmed;
  if (trimmed.includes(',')) {
    const [last, first] = trimmed.split(',').map(part => part.trim());
    if (first && last) flipped = `${first} ${last}`;
  }
  const targetName = normPerson(flipped);
  const byName = staff.find(member => normPerson(member.name) === targetName);
  if (byName) return byName;

  // 3. Local-part email fallback (e.g. "david.arrizon").
  const targetWords = targetName.replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const byEmailPrefix = staff.find(member => {
    const prefix = member.email.split('@')[0]?.replace(/[._-]+/g, ' ').toLowerCase().trim();
    return prefix && prefix === targetWords;
  });
  return byEmailPrefix ?? null;
}

function cleanPlaceholder(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === 'N/A' || trimmed === 'n/a') return '';
  return trimmed;
}

function parseFiniteCoord(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

/** Why the server would refuse a row, in words for the person importing it. */
function refusalReason(issue: z.core.$ZodIssue): string {
  const [field, index] = issue.path;
  const limit = issue.code === 'too_big' ? Number(issue.maximum).toLocaleString('en-US') : '';
  if (field === 'notes' && index === undefined && limit) return `Too many dated notes. The limit is ${limit}.`;
  const label = field === 'notes' ? 'A note' : (IMPORT_FIELD_LABELS[field as ImportFieldKey] ?? 'A value').replace(/ \(.*\)$/, '');
  return limit ? `${label} is too long. The limit is ${limit} characters.` : `${label} can’t be saved as written`;
}

export function validateImportRows(params: {
  rows: string[][];
  mapping: ColumnMappingTarget[];
  existingComplaintIds: Iterable<string>;
  staff: StaffMemberOption[];
  currentUserId: string;
  currentUserName: string;
  isSupervisor: boolean;
  todayIso: string;
}): ValidationSummary {
  const { rows, mapping, staff, currentUserId, currentUserName, isSupervisor, todayIso } = params;
  const existingSet = new Set(Array.from(params.existingComplaintIds, id => id.trim().toUpperCase()).filter(Boolean));
  const seenInFile = new Set<string>();

  const fieldIndex = new Map<ImportFieldKey, number>();
  mapping.forEach((target, idx) => {
    if (target !== 'ignore' && target !== 'pii_blocked' && !fieldIndex.has(target)) {
      fieldIndex.set(target, idx);
    }
  });

  const get = (row: string[], key: ImportFieldKey): string => {
    const idx = fieldIndex.get(key);
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const summary: ValidationSummary = {
    ready: [],
    skipped: [],
    problems: [],
    footerRowsIgnored: 0,
    rodentReadyCount: 0,
    otherReadyCount: 0,
  };

  for (let i = 0; i < rows.length; i += 1) {
    const rawRow = rows[i] ?? [];
    const rowNumber = i + 2; // 1-based spreadsheet row (header is row 1)

    if (isReportFooterOrBlankRow(rawRow)) {
      summary.footerRowsIgnored += 1;
      continue;
    }

    const complaintId = cleanPlaceholder(get(rawRow, 'complaintId'));
    const primaryAddress = cleanAddressValue(get(rawRow, 'address'));
    const permittedAddress = cleanAddressValue(get(rawRow, 'addressPermitted'));
    const rowDesc = cleanAddressValue(get(rawRow, 'publicRightOfWayDescription'));
    const address = primaryAddress || permittedAddress || rowDesc;

    if (complaintId) {
      const normalizedId = complaintId.toUpperCase();
      if (existingSet.has(normalizedId)) {
        summary.skipped.push({
          kind: 'skipped',
          rowNumber,
          complaintId,
          address,
          reason: 'Already in app',
        });
        continue;
      }
      if (seenInFile.has(normalizedId)) {
        summary.skipped.push({
          kind: 'skipped',
          rowNumber,
          complaintId,
          address,
          reason: 'Duplicate Complaint ID earlier in file',
        });
        continue;
      }
    }

    const reasons: string[] = [];
    if (!complaintId) {
      reasons.push('Missing Complaint ID');
    } else if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(complaintId)) {
      reasons.push('Complaint ID must be 1 to 40 letters, numbers, or dashes');
    }
    if (!address) {
      reasons.push('Missing Address or Public-Right-of-Way location');
    }

    const rawDateReceived = get(rawRow, 'dateReceived');
    const parsedDateReceived = rawDateReceived ? parseFlexibleDate(rawDateReceived) : '';
    if (rawDateReceived && !parsedDateReceived) {
      reasons.push(`Invalid Date Received ("${rawDateReceived}")`);
    }

    const rawDateAssigned = get(rawRow, 'dateAssigned');
    const parsedDateAssigned = rawDateAssigned ? parseFlexibleDate(rawDateAssigned) : '';
    if (rawDateAssigned && !parsedDateAssigned) {
      reasons.push(`Invalid Date Assigned ("${rawDateAssigned}")`);
    }

    const rawDateClosed = get(rawRow, 'dateClosed');
    const parsedDateClosed = rawDateClosed ? parseFlexibleDate(rawDateClosed) : '';
    if (rawDateClosed && !parsedDateClosed) {
      reasons.push(`Invalid Date Closed ("${rawDateClosed}")`);
    }

    // Inspector assignment: technicians always assign to themselves; Supervisors can assign via column.
    let assignedInspectorId = currentUserId;
    let assignedInspectorLabel = currentUserName || 'You';
    if (isSupervisor) {
      const rawInspector = cleanPlaceholder(get(rawRow, 'assignedInspector')) || cleanPlaceholder(get(rawRow, 'inspectorFallback'));
      if (rawInspector) {
        const matched = matchStaffInspector(rawInspector, staff);
        if (!matched) {
          reasons.push(`Unknown inspector "${rawInspector}"`);
        } else {
          assignedInspectorId = matched.id;
          assignedInspectorLabel = matched.name || matched.email;
        }
      }
    }

    if (reasons.length > 0) {
      summary.problems.push({
        kind: 'problem',
        rowNumber,
        complaintId,
        address,
        reasons,
        rawRow,
      });
      continue;
    }

    const explicitCross = cleanAddressValue(get(rawRow, 'crossStreet'));
    const intersectionInfo = detectIntersection(address, explicitCross);
    const zipCode = extractSfZip(get(rawRow, 'zipCode'), address, permittedAddress);
    const complaintTypeInfo = normalizeComplaintType(
      get(rawRow, 'complaintType'),
      get(rawRow, 'complaintCategory'),
      get(rawRow, 'complaintCategoryAndType'),
    );
    const status = normalizeStatus(get(rawRow, 'status'), parsedDateClosed || '');
    const locationType = normalizeLocationType(
      get(rawRow, 'locationType'),
      get(rawRow, 'publicRightOfWay'),
    );
    const methodReceived = normalizeMethodReceived(get(rawRow, 'methodReceived'));

    const rawDetails = cleanImportedText(get(rawRow, 'complaintDetails'));
    const complaintDetails = rawDetails || complaintTypeInfo.rawLabel || 'Imported from CSV';
    const noteFallbackDate = parsedDateReceived || todayIso;
    const notes = splitDatedComplaintNotes(get(rawRow, 'complaintNotes'), noteFallbackDate, {
      abatementNotes: get(rawRow, 'abatementNotes'),
      reasonForClosure: get(rawRow, 'reasonForClosure'),
    }, todayIso);

    const lat = parseFiniteCoord(get(rawRow, 'latitude'), 37.6, 37.9);
    const lng = parseFiniteCoord(get(rawRow, 'longitude'), -122.6, -122.3);
    const hasCoords = lat !== null && lng !== null;

    const record: NormalizedComplaintImportRow = {
      rowNumber,
      complaintId,
      caseNumber: cleanPlaceholder(get(rawRow, 'caseNumber')),
      locationId: cleanPlaceholder(get(rawRow, 'locationId')),
      dateReceived: parsedDateReceived || todayIso,
      dateAssigned: parsedDateAssigned || todayIso,
      dateClosed: parsedDateClosed || '',
      status,
      locationType,
      complaintType: complaintTypeInfo.value,
      isRodentRelated: complaintTypeInfo.isRodentRelated,
      rawComplaintType: complaintTypeInfo.rawLabel.slice(0, 120),
      methodReceived,
      address,
      crossStreet: explicitCross || (intersectionInfo.isIntersection ? intersectionInfo.street2 : ''),
      isIntersection: intersectionInfo.isIntersection,
      unitNumber: cleanPlaceholder(get(rawRow, 'unitNumber')),
      zipCode,
      blockLot: cleanPlaceholder(get(rawRow, 'blockLot')),
      latitude: hasCoords ? lat : null,
      longitude: hasCoords ? lng : null,
      assignedInspectorId,
      assignedInspectorLabel,
      facilityName: cleanPlaceholder(get(rawRow, 'facilityName')),
      facilityOwnership: cleanPlaceholder(get(rawRow, 'facilityOwnership')),
      facilityContactName: cleanPlaceholder(get(rawRow, 'facilityContactName')),
      facilityContactPhone: cleanPlaceholder(get(rawRow, 'facilityContactPhone')),
      facilityContactEmail: cleanPlaceholder(get(rawRow, 'facilityContactEmail')),
      complaintDetails,
      notes,
    };

    const refused = importRowSchema.safeParse(record);
    if (!refused.success) {
      summary.problems.push({ kind: 'problem', rowNumber, complaintId, address, reasons: [...new Set(refused.error.issues.map(refusalReason))], rawRow });
      continue;
    }

    seenInFile.add(complaintId.toUpperCase());
    summary.ready.push({ kind: 'ready', rowNumber, record });
    if (record.isRodentRelated) summary.rodentReadyCount += 1;
    else summary.otherReadyCount += 1;
  }

  return summary;
}

/**
 * Build a downloadable CSV of problem rows while strictly stripping any
 * complainant-PII columns from the original upload.
 */
export function buildProblemRowsCsv(
  originalHeaders: string[],
  mapping: ColumnMappingTarget[],
  problems: ValidationSummary['problems'],
): string {
  const safeIndices: number[] = [];
  const safeHeaders: string[] = ['Row #', 'Problems'];

  originalHeaders.forEach((header, idx) => {
    if (mapping[idx] === 'pii_blocked' || isPiiBlockedHeader(header)) return;
    safeIndices.push(idx);
    safeHeaders.push(header);
  });

  const rows = problems.map(item => [
    item.rowNumber,
    item.reasons.join('; '),
    ...safeIndices.map(idx => item.rawRow[idx] ?? ''),
  ]);

  return serializeCsv(safeHeaders, rows);
}

/**
 * Privacy-safe CSV export for the Complaints queue.
 * Complainant name, phone, email, and address are NEVER included.
 */
export const COMPLAINT_EXPORT_HEADERS = [
  'Complaint ID',
  '311 Case #',
  'Location ID',
  'Address',
  'Cross Street',
  'Unit #',
  'ZIP Code',
  'Block / Lot',
  'Location Type',
  'Complaint Type',
  'Method Received',
  'Status',
  'Date Received',
  'Date Assigned',
  'Date Closed',
  'Assigned Inspector',
  'Facility Name',
  'Facility Ownership',
  'Geocode Status',
  'Latitude',
  'Longitude',
  'Complaint Details',
  'Archived',
] as const;

export function buildComplaintsExportCsv(records: ComplaintExportRow[]): string {
  const rows = records.map(r => [
    r.complaintId,
    r.caseNumber,
    r.locationId,
    r.address,
    r.crossStreet,
    r.unitNumber,
    r.zipCode,
    r.blockLot,
    r.locationType,
    r.complaintType,
    r.methodReceived,
    r.status,
    r.dateReceived,
    r.dateAssigned,
    r.dateClosed,
    r.assignedInspectorName,
    r.facilityName,
    r.facilityOwnership,
    r.geocodeStatus,
    r.latitude ?? '',
    r.longitude ?? '',
    r.complaintDetails,
    r.archived ? 'Yes' : 'No',
  ]);
  return serializeCsv([...COMPLAINT_EXPORT_HEADERS], rows);
}
