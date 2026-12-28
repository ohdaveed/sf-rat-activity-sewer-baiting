/**
 * The map from the tables the apps were built on to the "Archive ..." tables David imported on
 * 2026-12-26, and the pure functions that translate a call from one set to the other. No database
 * access here: `db.server.ts` uses these, and the tests run them on their own.
 *
 * Why a map and not a rename: the Archive tables kept their imported fields. Where an imported field
 * has another type than the app needs (a rating where the app stores a number, a date without a
 * time), the app's field sits beside it as "<Name> (app)", SDK name `<name>App`. The other side of
 * each link is named after the Archive table (`archiveActivityAreas`). Everything else has the same
 * SDK name on both sides. Full list: /mnt/project-files/new-tables-2026-12-27/field-map.md.
 */

export type ArchiveTable = {
  /** SDK name of the Archive table, as in `zite.<to>`. */
  to: string;
  /** SQL name of the old table and of the Archive table. */
  sql: string;
  sqlTo: string;
  /** Old field name to Archive field name, only where they differ. */
  rename: Record<string, string>;
  /** Link fields (old names) and the old table each one points at. */
  links: Record<string, string>;
};

export const ARCHIVE_TABLES: Record<string, ArchiveTable> = {
  complaints: {
    to: 'complaints1', sql: 'Complaints', sqlTo: 'Complaints1',
    rename: { assignedInspector: 'assignedInspectorApp', complaintNotes: 'archiveComplaintNotes', activityAreas: 'archiveActivityAreas', sewerBaitingRequests: 'archiveBaitingRequests' },
    links: { complaintNotes: 'complaintNotes', activityAreas: 'activityAreas', sewerBaitingRequests: 'sewerBaitingRequests', locationRecord: 'locations' },
  },
  complaintNotes: {
    to: 'complaintNotes1', sql: 'ComplaintNotes', sqlTo: 'ComplaintNotes1',
    rename: { note: 'noteApp', author: 'authorApp' },
    links: { complaint: 'complaints' },
  },
  locations: {
    to: 'locations1', sql: 'Locations', sqlTo: 'Locations1',
    rename: { addedBy: 'addedByApp', inspections: 'archiveInspections', complaints: 'archiveComplaints', sewerBaitingRequests: 'archiveBaitingRequests' },
    links: { inspections: 'inspections', complaints: 'complaints', sewerBaitingRequests: 'sewerBaitingRequests', nearbyLocations: 'locations' },
  },
  inspections: {
    to: 'inspections1', sql: 'Inspections', sqlTo: 'Inspections1',
    rename: { inspectedAt: 'inspectedAtApp', technician: 'technicianApp', activityAreas: 'archiveActivityAreas' },
    links: { locationRecord: 'locations', activityAreas: 'activityAreas' },
  },
  activityAreas: {
    to: 'activityAreas1', sql: 'ActivityAreas', sqlTo: 'ActivityAreas1',
    rename: { details: 'detailsApp', signsObserved: 'signsObservedApp', sewerBaitingRequests: 'archiveBaitingRequests', pestsObserved: 'pestsObservedApp', requestSupport: 'archiveRequestSupport', pesticideApplications: 'archivePesticideApplications', treatmentFailures: 'archiveTreatmentFailures' },
    links: { complaint: 'complaints', sewerBaitingRequests: 'sewerBaitingRequests', inspection: 'inspections', requestSupport: 'requestSupport', pesticideApplications: 'pesticideApplications', treatmentFailures: 'treatmentFailures' },
  },
  sewerBaitingRequests: {
    to: 'sewerBaitingRequests1', sql: 'SewerBaitingRequests', sqlTo: 'SewerBaitingRequests1',
    rename: { requestedBy: 'requestedByApp', pestecTreatmentVisits: 'archivePestecTreatmentVisits', pestecTreatmentLocations: 'archivePestecTreatmentLocations', closeReason: 'closeReasonApp', requestSupport: 'archiveRequestSupport' },
    links: { complaint: 'complaints', activityArea: 'activityAreas', pestecTreatmentVisits: 'pestecTreatmentVisits', pestecTreatmentLocations: 'pestecTreatmentLocations', locationRecord: 'locations', requestBatch: 'requestBatches', requestSupport: 'requestSupport' },
  },
  pestecOptions: {
    to: 'pestecOptions1', sql: 'PestecOptions', sqlTo: 'PestecOptions1',
    rename: { list: 'listApp' },
    links: {},
  },
  pestecTreatmentVisits: {
    to: 'pestecTreatmentVisits1', sql: 'PestecTreatmentVisits', sqlTo: 'PestecTreatmentVisits1',
    rename: { visitType: 'visitTypeApp', reviewStatus: 'reviewStatusApp', reviewedBy: 'reviewedByApp', pestecTreatmentLocations: 'archivePestecTreatmentLocations', reviewNote: 'reviewNoteApp' },
    links: { baitingRequest: 'sewerBaitingRequests', pestecTreatmentLocations: 'pestecTreatmentLocations' },
  },
  pestecTreatmentLocations: {
    to: 'pestecTreatmentLocations1', sql: 'PestecTreatmentLocations', sqlTo: 'PestecTreatmentLocations1',
    rename: { treated: 'treatedApp', baitPlaced: 'baitPlacedApp', baitUnit: 'baitUnitApp', standingWater: 'standingWaterApp', mosquitoesSeen: 'mosquitoesSeenApp', notes: 'notesApp' },
    links: { visit: 'pestecTreatmentVisits', baitingRequest: 'sewerBaitingRequests' },
  },
  pesticideApplications: {
    to: 'pesticideApplications1', sql: 'PesticideApplications', sqlTo: 'PesticideApplications1',
    rename: { product: 'productApp', registrationNumber: 'registrationNumberApp', amount: 'amountApp', unit: 'unitApp', appliedAt: 'appliedAtApp', appliedBy: 'appliedByApp', corrections: 'correctionsApp', purHistory: 'purHistoryApp' },
    links: { activity: 'activityAreas' },
  },
  treatmentFailures: {
    to: 'treatmentFailuresMosquitoes1', sql: 'TreatmentFailures', sqlTo: 'TreatmentFailuresMosquitoes1',
    rename: { status: 'statusApp', sentAt: 'sentAtApp', sentBy: 'sentByApp', resolvedAt: 'resolvedAtApp', resolvedBy: 'resolvedByApp', resolutionNote: 'resolutionNoteApp' },
    links: { activity: 'activityAreas' },
  },
  emailRecipients: {
    to: 'emailRecipients1', sql: 'EmailRecipients', sqlTo: 'EmailRecipients1',
    rename: { recipientType: 'recipientTypeApp' },
    links: {},
  },
  requestBatches: {
    to: 'archiveRequestBatches', sql: 'RequestBatches', sqlTo: 'ArchiveRequestBatches',
    rename: { sewerBaitingRequests: 'archiveBaitingRequests' },
    links: { sewerBaitingRequests: 'sewerBaitingRequests' },
  },
  requestSupport: {
    to: 'archiveRequestSupport', sql: 'RequestSupport', sqlTo: 'ArchiveRequestSupport',
    rename: {},
    links: { request: 'sewerBaitingRequests', activity: 'activityAreas' },
  },
};

/** SQL link tables, old name to Archive name. */
export const ARCHIVE_LINK_TABLES: Record<string, string> = {
  ComplaintsLocations: 'Complaints1Locations1',
  ActivityAreasComplaints: 'ActivityAreas1Complaints1',
  ActivityAreasInspections: 'ActivityAreas1Inspections1',
  ComplaintNotesComplaints: 'ComplaintNotes1Complaints1',
  ComplaintsSewerBaitingRequests: 'Complaints1SewerBaitingRequests1',
  ActivityAreasSewerBaitingRequests: 'ActivityAreas1SewerBaitingRequests1',
  LocationsSewerBaitingRequests: 'Locations1SewerBaitingRequests1',
  RequestBatchesSewerBaitingRequests: 'ArchiveRequestBatchesSewerBaitingRequests1',
  PestecTreatmentVisitsSewerBaitingRequests: 'PestecTreatmentVisits1SewerBaitingRequests1',
  PestecTreatmentLocationsPestecTreatmentVisits: 'PestecTreatmentLocations1PestecTreatmentVisits1',
  PestecTreatmentLocationsSewerBaitingRequests: 'PestecTreatmentLocations1SewerBaitingRequests1',
  LocationsLocations: 'Locations1Locations1',
  InspectionsLocations: 'Inspections1Locations1',
  RequestSupportSewerBaitingRequests: 'ArchiveRequestSupportSewerBaitingRequests1',
  ActivityAreasRequestSupport: 'ActivityAreas1ArchiveRequestSupport',
  ActivityAreasPesticideApplications: 'ActivityAreas1PesticideApplications1',
  ActivityAreasTreatmentFailures: 'ActivityAreas1TreatmentFailuresMosquitoes1',
};

/** Id columns of the SQL link tables, old name to Archive name. */
export const ARCHIVE_LINK_COLUMNS: Record<string, string> = {
  complaintsId: 'complaints1Id',
  locationsId: 'locations1Id',
  activityAreasId: 'activityAreas1Id',
  inspectionsId: 'inspections1Id',
  complaintNotesId: 'complaintNotes1Id',
  sewerBaitingRequestsId: 'sewerBaitingRequests1Id',
  requestBatchesId: 'archiveRequestBatchesId',
  pestecTreatmentVisitsId: 'pestecTreatmentVisits1Id',
  pestecTreatmentLocationsId: 'pestecTreatmentLocations1Id',
  sourceLocationsId: 'sourceLocations1Id',
  targetLocationsId: 'targetLocations1Id',
  requestSupportId: 'archiveRequestSupportId',
  pesticideApplicationsId: 'pesticideApplications1Id',
  treatmentFailuresId: 'treatmentFailuresMosquitoes1Id',
};

/** Field every Archive table has: the id of the record a row was copied from. Empty on rows made later. */
export const COPIED_FROM = 'copiedFromId';
/**
 * Field every Archive table has: when the record was first made. A copy's own `created_at` is the copy
 * time, so the copy keeps the original here, and every record made after the switch gets it on create.
 * Only the rows that came with the import have none; for those `created_at` is the import time.
 */
export const FIRST_CREATED = 'firstCreatedAt';

const SQL_TABLES = new Map(Object.entries(ARCHIVE_TABLES).map(([key, table]) => [table.sql, key]));
const LINK_COLUMNS_BACK = new Map(Object.entries(ARCHIVE_LINK_COLUMNS).map(([from, to]) => [to, from]));
/** Archive names of the "(app)" fields, back to the names the code uses. */
const APP_FIELDS_BACK = new Map(
  Object.values(ARCHIVE_TABLES).flatMap(table => Object.entries(table.rename).filter(([, to]) => to.endsWith('App')).map(([from, to]) => [to, from] as const)),
);

type Row = Record<string, unknown>;
const isPlain = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A field name as the Archive table knows it. `createdAt` reads the kept creation time. */
export function archiveField(table: ArchiveTable, field: string) {
  return field === 'createdAt' ? FIRST_CREATED : (table.rename[field] ?? field);
}

/** Filters, with each field under its Archive name. Values are left alone. */
export function archiveFilters(table: ArchiveTable, filters: unknown) {
  if (!isPlain(filters)) return filters;
  return Object.fromEntries(Object.entries(filters).map(([field, value]) => [archiveField(table, field), value]));
}

/** A record on its way in. Unknown keys pass through, so a typo fails in Zite as it does today. */
export function archiveRecord(table: ArchiveTable, record: unknown) {
  if (!isPlain(record)) return record;
  return Object.fromEntries(Object.entries(record).map(([field, value]) => [table.rename[field] ?? field, value]));
}

/**
 * A record on its way out, under the names the code uses. The imported field of the same name (a
 * rating, a date without a time) is replaced by the app's own field, also when that one is empty.
 */
export function fromArchiveRecord<T>(table: ArchiveTable, record: T): T {
  if (!isPlain(record)) return record;
  const out: Row = { ...record };
  for (const [field, archived] of Object.entries(table.rename)) {
    if (!(archived in out)) continue;
    out[field] = out[archived];
    delete out[archived];
  }
  if (out[FIRST_CREATED]) out.createdAt = out[FIRST_CREATED];
  return out as T;
}

/** Parameters of findAll / findOne / bulkCreate under Archive names. */
export function archiveParams(table: ArchiveTable, params: unknown) {
  if (!isPlain(params)) return params;
  const out: Row = { ...params };
  if ('filters' in out) out.filters = archiveFilters(table, out.filters);
  if (Array.isArray(out.sort)) out.sort = out.sort.map(item => (isPlain(item) && typeof item.field === 'string' ? { ...item, field: archiveField(table, item.field) } : item));
  if (Array.isArray(out.fields)) {
    const fields = out.fields.map(field => (typeof field === 'string' ? (table.rename[field] ?? field) : field));
    // Zite leaves `createdAt` out when fields are listed, so the kept creation time is asked for by name.
    out.fields = fields.includes('createdAt') && !fields.includes(FIRST_CREATED) ? [...fields, FIRST_CREATED] : fields;
  }
  if (Array.isArray(out.matchOn)) out.matchOn = out.matchOn.map(field => (typeof field === 'string' ? archiveField(table, field) : field));
  if ('record' in out) out.record = archiveRecord(table, out.record);
  if (Array.isArray(out.records)) out.records = out.records.map(record => archiveRecord(table, record));
  return out;
}

/** A SQL result row under the names the code uses: link id columns and "(app)" fields selected without an alias. */
export function fromArchiveRow<T>(row: T): T {
  if (!isPlain(row)) return row;
  const out: Row = {};
  const late: [string, unknown][] = [];
  for (const [key, value] of Object.entries(row)) {
    const back = LINK_COLUMNS_BACK.get(key) ?? APP_FIELDS_BACK.get(key);
    if (back) late.push([back, value]);
    else out[key] = value;
  }
  for (const [key, value] of late) out[key] = value;
  return out as T;
}

// ---------------------------------------------------------------------------------------------
// SQL

type Token = { kind: 'space' | 'string' | 'quoted' | 'word' | 'other'; text: string };

/** Splits SQL into strings, quoted names, words and the rest, so that nothing inside a string is touched. */
export function sqlTokens(sql: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  const closing = (quote: string, from: number) => {
    let end = from;
    while (end < sql.length) {
      if (sql[end] !== quote) end += 1;
      else if (sql[end + 1] === quote) end += 2;
      else return end + 1;
    }
    return sql.length;
  };
  while (at < sql.length) {
    const char = sql[at];
    let end = at + 1;
    let kind: Token['kind'] = 'other';
    if (/\s/.test(char)) {
      while (end < sql.length && /\s/.test(sql[end])) end += 1;
      kind = 'space';
    } else if (char === "'") {
      end = closing("'", at + 1);
      kind = 'string';
    } else if (char === '"') {
      end = closing('"', at + 1);
      kind = 'quoted';
    } else if (char === '-' && sql[at + 1] === '-') {
      while (end < sql.length && sql[end] !== '\n') end += 1;
      kind = 'space';
    } else if (char === '/' && sql[at + 1] === '*') {
      const close = sql.indexOf('*/', at + 2);
      end = close < 0 ? sql.length : close + 2;
      kind = 'space';
    } else if (/[A-Za-z_]/.test(char)) {
      while (end < sql.length && /[A-Za-z0-9_$]/.test(sql[end])) end += 1;
      kind = 'word';
    } else if (/[0-9$]/.test(char)) {
      while (end < sql.length && /[A-Za-z0-9_.]/.test(sql[end])) end += 1;
    }
    tokens.push({ kind, text: sql.slice(at, end) });
    at = end;
  }
  return tokens;
}

/** Words that can follow a table name and are not its alias. */
const NOT_AN_ALIAS = new Set([
  'on', 'where', 'join', 'left', 'right', 'inner', 'outer', 'full', 'cross', 'natural', 'group', 'order', 'limit', 'offset', 'having', 'union',
  'intersect', 'except', 'using', 'window', 'fetch', 'for', 'returning', 'lateral', 'tablesample', 'as',
]);

/** One table (or subquery) a SELECT reads. `part` counts the SELECTs of a UNION, so each keeps its own tables. */
type Source = { table: string | null; name: string; alias: string | null; part: number };
type Scope = { parent: number; parentPart: number; sources: Source[]; others: number[]; selecting: boolean; opener: string; part: number; ordering: boolean };
const SET_WORDS = ['union', 'intersect', 'except'];

const unquote = (text: string) => text.slice(1, -1).replace(/""/g, '"');
/** A name as Postgres reads it: quoted names keep their case, bare ones fold to lower case. */
const nameOf = (token: Token) => (token.kind === 'quoted' ? unquote(token.text) : token.text.toLowerCase());
const isWord = (token: Token | undefined, word: string) => token?.kind === 'word' && token.text.toLowerCase() === word;
const isName = (token: Token | undefined): token is Token => token?.kind === 'word' || token?.kind === 'quoted';

/**
 * Rewrites a SELECT written for the old tables so that it reads the Archive tables.
 *
 * - Table names, link tables and their id columns are swapped by name.
 * - `alias.field` becomes the "(app)" field where the table has one. A bare field name is rewritten too
 *   when the query part it is in reads a single table.
 * - `created_at` becomes `COALESCE("firstCreatedAt", created_at)`, so a copied record keeps the time it
 *   was first made.
 *
 * `warnings` lists what could not be decided (a bare field name in a join, an alias used for two
 * tables, `autonumber_id`). The tests run every query in the apps through this and expect none.
 */
export function toArchiveSql(sql: string): { sql: string; warnings: string[] } {
  const tokens = sqlTokens(sql);
  const solid = tokens.map((token, index) => (token.kind === 'space' ? -1 : index)).filter(index => index >= 0);
  const warnings: string[] = [];
  const scopes: Scope[] = [{ parent: -1, parentPart: 0, sources: [], others: [], selecting: false, opener: '', part: 0, ordering: false }];
  const scopeOf = new Array<number>(tokens.length).fill(0);
  const partOf = new Array<number>(tokens.length).fill(0);
  const aliasAt = new Set<number>();

  // Pass 1: which query part each token is in, and the tables and aliases of each part.
  let current = 0;
  solid.forEach((index, place) => {
    const token = tokens[index];
    const next = tokens[solid[place + 1]];
    /** The alias written at `from`, after an optional AS, when there is one. */
    const aliasFrom = (from: number) => {
      const spot = isWord(tokens[solid[from]], 'as') ? from + 1 : from;
      const alias = tokens[solid[spot]];
      if (!isName(alias) || (alias.kind === 'word' && NOT_AN_ALIAS.has(alias.text.toLowerCase()))) return undefined;
      aliasAt.add(solid[spot]);
      return nameOf(alias);
    };
    if (token.text === '(') {
      scopes.push({ parent: current, parentPart: scopes[current].part, sources: [], others: [], selecting: false, opener: (tokens[solid[place - 1]]?.text ?? '').toLowerCase(), part: 0, ordering: false });
      current = scopes.length - 1;
    }
    scopeOf[index] = current;
    if (token.kind === 'word' && SET_WORDS.includes(token.text.toLowerCase())) scopes[current].part += 1;
    partOf[index] = scopes[current].part;
    if (token.text === ')' && scopes[current].parent >= 0) {
      const closed = scopes[current];
      current = closed.parent;
      // `FROM (SELECT ...) x`: x is a source of the outer part, and not one of the tables here.
      if (['from', 'join', 'lateral', ','].includes(closed.opener) && closed.selecting) {
        const alias = aliasFrom(place + 1);
        if (alias) scopes[current].sources.push({ table: null, name: alias, alias, part: scopes[current].part });
      }
    }
    if (isWord(token, 'from') || isWord(token, 'join')) {
      const start = isWord(next, 'lateral') ? place + 2 : place + 1;
      const source = tokens[solid[start]];
      const known = source?.kind === 'quoted' && (SQL_TABLES.has(unquote(source.text)) || unquote(source.text) in ARCHIVE_LINK_TABLES);
      // `EXTRACT(x FROM y)` and friends are not table sources; they sit in a part with no SELECT of its own.
      if (!known && (source?.text === '(' || isName(source)) && scopes[scopeOf[index]].selecting) {
        const here = scopes[scopeOf[index]];
        here.others[here.part] = (here.others[here.part] ?? 0) + 1;
        // A WITH name or a table outside the map (`"ziteUsers" u`).
        if (isName(source) && tokens[solid[start + 1]]?.text !== '(') {
          const alias = aliasFrom(start + 1);
          here.sources.push({ table: null, name: nameOf(source), alias: alias ?? null, part: here.part });
        }
      }
    }
    if (isWord(token, 'select')) scopes[scopeOf[index]].selecting = true;
    if (token.kind !== 'quoted') return;
    const name = unquote(token.text);
    if (!SQL_TABLES.has(name) && !(name in ARCHIVE_LINK_TABLES)) return;
    if (tokens[solid[place - 1]]?.text === '.') return;
    scopes[scopeOf[index]].sources.push({ table: SQL_TABLES.get(name) ?? null, name, alias: aliasFrom(place + 1) ?? null, part: partOf[index] });
  });
  for (const scope of scopes) scope.selecting = false;

  /** The tables an alias (or a bare table name) stands for, looking outward from a query part. */
  const tablesOf = (scope: number, alias: string) => {
    for (let at = scope; at >= 0; at = scopes[at].parent) {
      const found = scopes[at].sources.filter(source => (source.alias ?? source.name) === alias);
      if (found.length) return [...new Set(found.map(source => source.table))];
    }
    return undefined;
  };
  /** The tables of the nearest SELECT around a token that reads a table at all. */
  const sourcesOf = (scope: number, part: number) => {
    for (let at = scope, in_ = part; at >= 0; in_ = scopes[at].parentPart, at = scopes[at].parent) {
      const sources = scopes[at].sources.filter(source => source.part === in_);
      const others = scopes[at].others[in_] ?? 0;
      if (sources.length || others) return { sources, others };
    }
    return undefined;
  };
  const appField = (table: string | null, field: string) => {
    const to = table ? ARCHIVE_TABLES[table].rename[field] : undefined;
    return to?.endsWith('App') ? to : undefined;
  };

  // Pass 2: write the query out again.
  const out = tokens.map(token => token.text);
  solid.forEach((index, place) => {
    const token = tokens[index];
    const scope = scopes[scopeOf[index]];
    if (isWord(token, 'select')) scope.selecting = true;
    if (isWord(token, 'from')) scope.selecting = false;
    // After a UNION, ORDER BY names the output columns, not a table's fields.
    if (isWord(token, 'order') && partOf[index] > 0) scope.ordering = true;
    if (token.kind === 'word' && SET_WORDS.includes(token.text.toLowerCase())) scope.ordering = false;
    if (!isName(token) || aliasAt.has(index)) return;
    const before = tokens[solid[place - 1]];
    const after = tokens[solid[place + 1]];
    const name = nameOf(token);

    if (token.kind === 'quoted') {
      const table = SQL_TABLES.get(name);
      const swapped = (table && before?.text !== '.' ? ARCHIVE_TABLES[table].sqlTo : undefined) ?? (before?.text !== '.' ? ARCHIVE_LINK_TABLES[name] : undefined) ?? ARCHIVE_LINK_COLUMNS[name];
      if (swapped) {
        out[index] = `"${swapped}"`;
        return;
      }
    }
    if (after?.text === '.' || after?.text === '(') return;

    /** `created_at`, kept under its own name when it is a whole item of a SELECT list. */
    const createdAt = (prefix: string, startsAt: number) => {
      const lead = tokens[solid[startsAt - 1]];
      const item = scope.selecting && (lead?.text === ',' || isWord(lead, 'select') || isWord(lead, 'distinct'));
      const ends = after === undefined || after.text === ',' || isWord(after, 'from');
      if (item && !ends && !isWord(after, 'as')) warnings.push(`created_at is selected in a form that would lose its column name: ${sql.trim().slice(0, 80)}`);
      return `COALESCE(${prefix}"${FIRST_CREATED}", ${prefix}created_at)${item && ends ? ' AS created_at' : ''}`;
    };

    if (before?.text === '.') {
      const owner = tokens[solid[place - 2]];
      if (!isName(owner)) return;
      const tables = tablesOf(scopeOf[index], nameOf(owner));
      if (!tables) return;
      const fields = tables.map(table => appField(table, name));
      const special = name === 'created_at' || name === 'autonumber_id';
      if (tables.length > 1 && (fields.some(Boolean) || special)) {
        warnings.push(`${owner.text} stands for more than one table, so ${owner.text}.${token.text} was left alone`);
        return;
      }
      if (!tables[0]) return;
      if (name === 'autonumber_id') warnings.push(`autonumber_id of ${tables[0]} starts again in the Archive table; use recordSerial()`);
      else if (name === 'created_at') {
        out[solid[place - 2]] = '';
        out[solid[place - 1]] = '';
        out[index] = createdAt(`${owner.text}.`, place - 2);
      } else if (fields[0]) out[index] = `"${fields[0]}"`;
      return;
    }

    // A bare name. Left alone after AS (an output name) and before AS (a WITH name).
    if (isWord(before, 'as') || isWord(after, 'as') && tokens[solid[place + 2]]?.text === '(') return;
    if (scope.ordering) return;
    const sources = sourcesOf(scopeOf[index], partOf[index]);
    if (!sources) return;
    const tables = [...new Set(sources.sources.map(source => source.table).filter((table): table is string => table !== null))];
    const special = name === 'created_at' || name === 'autonumber_id';
    const single = sources.sources.length === 1 && sources.others === 0 && tables.length === 1;
    if (!single) {
      if (special ? tables.length > 0 : tables.some(table => appField(table, name))) warnings.push(`bare ${token.text} in a query part that reads more than one table was left alone: ${sql.trim().slice(0, 80)}`);
      return;
    }
    if (name === 'autonumber_id') warnings.push(`autonumber_id of ${tables[0]} starts again in the Archive table; use recordSerial()`);
    else if (name === 'created_at') out[index] = createdAt('', place);
    else if (appField(tables[0], name)) out[index] = `"${appField(tables[0], name)}"`;
  });
  return { sql: out.join(''), warnings };
}
