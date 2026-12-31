/**
 * The database client both apps and the automations use: `import { zite } from './db.server'`.
 *
 * It is Zite's own client (`zitejs/db`) with one switch. While `USE_ARCHIVE_TABLES` is false, every
 * call goes to Zite's client untouched and the apps read the tables they were built on. Set it to
 * true and the same calls read and write the "Archive ..." tables instead: the code keeps the table
 * and field names it has always used, and this file translates them (see `archive-tables.ts`).
 *
 * Before turning it on: run the record copy once more (the live apps keep writing to the old tables
 * until then), then publish both apps and both automations together. To go back, set it to false and
 * publish again; records made in between stay in the Archive tables.
 */
import { zite as zitejs } from 'zitejs/db';
import {
  ARCHIVE_TABLES, COPIED_FROM, FIRST_CREATED, archiveParams, fromArchiveRecord, fromArchiveRow, toArchiveSql, type ArchiveTable,
} from './archive-tables';

export type * from 'zitejs/db';

/** The one switch. See the note at the top of this file before changing it. */
export const USE_ARCHIVE_TABLES = false;

let forced: boolean | undefined;
/** For tests and one-off checks only: reads the Archive tables (or not) whatever the switch says. `undefined` puts the switch back in charge. */
export function forceArchiveTables(on: boolean | undefined) {
  forced = on;
}
export const archiveTablesOn = () => forced ?? USE_ARCHIVE_TABLES;
/** The PUC ID of a treatment location ("loc") in SQL. The Archive tables don't have this field. */
export const pucIdSql = () => (archiveTablesOn() ? 'NULL::text' : 'loc."pucId"');
/** The undiluted ounces of bait at a treatment location ("loc") in SQL. The Archive tables don't have this field. */
export const undilutedOzSql = () => (archiveTablesOn() ? 'NULL::numeric' : 'loc."undilutedQtyOz"');

type Zite = typeof zitejs;
type Row = Record<string, unknown>;
/** A table client with its types set aside: the translation works on names, not on record types. */
type Loose = Record<'findAll' | 'findOne' | 'create' | 'update' | 'delete' | 'bulkCreate', (params: Row) => Promise<unknown>>;

const tableOf = (name: string) => (zitejs as unknown as Record<string, Loose>)[name];
const isNotFound = (error: unknown) => (error as { code?: string } | null)?.code === 'NOT_FOUND';
const isBadLink = (error: unknown) => /invalid linked record/i.test(String((error as { message?: string } | null)?.message ?? ''));
const idList = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((id): id is string => typeof id === 'string' && id.length > 0);

/** The Archive id of a record known by the id it had in the old table (an old link, a draft saved before the switch). */
async function copyOf(table: ArchiveTable, oldId: string) {
  const found = (await tableOf(table.to).findOne({ filters: { [COPIED_FROM]: oldId }, fields: [COPIED_FROM] })) as { id: string } | undefined;
  return found?.id;
}

/** Link values that still hold ids from the old tables, moved to the ids of their copies. Undefined when none did. */
async function withCopiedLinks(table: ArchiveTable, records: Row[]) {
  const wanted = new Map<string, Set<string>>();
  for (const record of records) {
    for (const [field, target] of Object.entries(table.links)) {
      for (const id of idList(record[table.rename[field] ?? field])) wanted.set(target, (wanted.get(target) ?? new Set()).add(id));
    }
  }
  const copies = new Map<string, string>();
  await Promise.all([...wanted].map(async ([target, ids]) => {
    const { records: found } = (await tableOf(ARCHIVE_TABLES[target].to).findAll({ filters: { [COPIED_FROM]: { in: [...ids] } }, fields: [COPIED_FROM], limit: 2000 })) as { records: Row[] };
    for (const copy of found) copies.set(String(copy[COPIED_FROM]), String(copy.id));
  }));
  if (!copies.size) return undefined;
  return records.map(record => {
    const out = { ...record };
    for (const field of Object.keys(table.links)) {
      const key = table.rename[field] ?? field;
      if (Array.isArray(out[key])) out[key] = (out[key] as unknown[]).map(id => copies.get(String(id)) ?? id);
      else if (typeof out[key] === 'string') out[key] = copies.get(out[key] as string) ?? out[key];
    }
    return out;
  });
}

function archiveClient(table: ArchiveTable): Loose {
  const target = () => tableOf(table.to);
  const back = <T>(record: T) => fromArchiveRecord(table, record);
  /** Runs a call by id; when Zite has no such record, tries the copy of the old record with that id. */
  const byId = async <T>(params: Row, run: (params: Row) => Promise<T>) => {
    try {
      return await run(params);
    } catch (error) {
      if (!isNotFound(error) || typeof params.id !== 'string') throw error;
      const id = await copyOf(table, params.id);
      if (!id) throw error;
      return run({ ...params, id });
    }
  };
  /** Runs a write; when Zite refuses a link value, moves old ids to their copies and tries once more. */
  const write = async <T>(records: Row[], run: (records: Row[]) => Promise<T>) => {
    try {
      return await run(records);
    } catch (error) {
      if (!isBadLink(error)) throw error;
      const moved = await withCopiedLinks(table, records);
      if (!moved) throw error;
      return run(moved);
    }
  };
  const now = () => new Date().toISOString();

  return {
    findAll: async params => {
      const found = (await target().findAll(archiveParams(table, params) as Row)) as { records?: unknown[] };
      return { ...found, records: (found.records ?? []).map(back) };
    },
    findOne: async params => back(await byId(archiveParams(table, params) as Row, sent => target().findOne(sent))),
    create: async params => {
      const sent = archiveParams(table, params) as { record: Row };
      return back(await write([{ [FIRST_CREATED]: now(), ...sent.record }], ([record]) => target().create({ ...sent, record })));
    },
    update: async params => {
      const sent = archiveParams(table, params) as { record: Row };
      const done = (await write([sent.record], ([record]) => byId({ ...sent, record }, ready => target().update(ready)))) as { fields?: unknown };
      return 'fields' in done ? { ...done, fields: back(done.fields) } : done;
    },
    delete: params => byId(params, sent => target().delete(sent)),
    bulkCreate: async params => {
      const sent = archiveParams(table, params) as { records: Row[]; matchOn?: string[] };
      // With matchOn this is an upsert, and a record that already exists must keep its creation time.
      const stamp = sent.matchOn?.length ? {} : { [FIRST_CREATED]: now() };
      const done = (await write(sent.records.map(record => ({ ...stamp, ...record })), records => target().bulkCreate({ ...sent, records }))) as { records?: Row[] };
      const made = (done.records ?? []).filter(record => !record[FIRST_CREATED]);
      if (sent.matchOn?.length && made.length) {
        const at = now();
        // By id and a few at a time: a second upsert could land on another row with the same key.
        for (let from = 0; from < made.length; from += 10) {
          await Promise.all(made.slice(from, from + 10).map(record => target().update({ id: record.id, record: { [FIRST_CREATED]: at } })));
        }
        for (const record of made) record[FIRST_CREATED] = at;
      }
      return { ...done, records: (done.records ?? []).map(back) };
    },
  };
}

const archiveClients = Object.fromEntries(Object.entries(ARCHIVE_TABLES).map(([name, table]) => [name, archiveClient(table)]));

/** SELECTs written for the old tables, run on the Archive tables. */
async function archiveSql(params: { query: string; params?: unknown[] }) {
  const result = (await zitejs.sql({ ...params, query: toArchiveSql(params.query).sql } as Parameters<Zite['sql']>[0])) as { rows?: unknown[] };
  return { ...result, rows: (result.rows ?? []).map(fromArchiveRow) };
}

/**
 * Reads Zite's client on every use rather than keeping a copy, so that the switch (and a test's stand-in
 * for `zitejs/db`) applies from the next call.
 */
export const zite: Zite = new Proxy({} as Zite, {
  get(_, name: string) {
    if (archiveTablesOn()) {
      if (name === 'sql') return archiveSql;
      if (name in archiveClients) return archiveClients[name];
    }
    return (zitejs as unknown as Row)[name];
  },
});

const SERIALS = {
  /** `L-1042`: the number is 1000 more than the serial. */
  locations: { field: 'locationId', pattern: '^L-[0-9]+$', offset: 1000 },
  /** `SBR-2026-00042`. */
  sewerBaitingRequests: { field: 'requestNumber', pattern: '^SBR-[0-9]{4}-[0-9]+$', offset: 0 },
  /** `BATCH-2026-0042`. */
  requestBatches: { field: 'batchNumber', pattern: '^BATCH-[0-9]{4}-[0-9]+$', offset: 0 },
} as const;

/**
 * The serial a record's readable number is built from (`L-1042`, `SBR-2026-00042`, `BATCH-2026-0042`),
 * and when the record was made.
 *
 * On the old tables that is the table's own counter. An Archive table's counter started again from 1,
 * so there the serial carries on from the highest number among the copied records: the first record
 * made after the copy gets the next number, and two records made at the same moment still get
 * different ones, because each has its own place on the counter.
 */
export async function recordSerial(name: keyof typeof SERIALS, id: string) {
  const { sql, sqlTo } = ARCHIVE_TABLES[name];
  if (!archiveTablesOn()) {
    const { rows } = await zitejs.sql({ query: `SELECT autonumber_id, created_at FROM "${sql}" WHERE id = $1`, params: [id] });
    return rows[0] ? { serial: Number(rows[0].autonumber_id), createdAt: rows[0].created_at ? String(rows[0].created_at) : undefined } : undefined;
  }
  const { field, pattern, offset } = SERIALS[name];
  const before = `COALESCE("${COPIED_FROM}", '') <> ''`;
  const { rows } = await zitejs.sql({
    query: `SELECT t.autonumber_id AS "counter", COALESCE(t."${FIRST_CREATED}", t.created_at) AS "createdAt",
        (SELECT COALESCE(MAX(autonumber_id), 0) FROM "${sqlTo}" WHERE ${before}) AS "counterBefore",
        (SELECT COALESCE(MAX(CASE WHEN "${field}" ~ '${pattern}' THEN substring("${field}" from '[0-9]+$')::int END), ${offset}) FROM "${sqlTo}" WHERE ${before}) AS "numberBefore"
      FROM "${sqlTo}" t WHERE t.id = $1`,
    params: [id],
  });
  const row = rows[0];
  if (!row) return undefined;
  const serial = Number(row.counter) - Number(row.counterBefore) + Number(row.numberBefore) - offset;
  return { serial, createdAt: row.createdAt ? String(row.createdAt) : undefined };
}
