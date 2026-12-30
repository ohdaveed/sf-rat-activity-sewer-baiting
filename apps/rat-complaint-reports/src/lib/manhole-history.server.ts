// Past baiting at one manhole, from the city's open data. Nothing is saved: each lookup reads the city's list as it is now.
import { displayStreet } from './cross-street.server';
import { readJson } from './parcel.server';

type BaitingRow = { cnn?: string; bait_applied?: string; blocks_applied?: string; blocks_consumed?: string; serviced_date?: string; point?: unknown };
type CornerRow = { street_name_1?: string; street_name_2?: string; latitude?: string; longitude?: string };
type BlockRow = { cnn?: string; mid_block_address?: string; latitude?: string; longitude?: string };

export type ManholeVisit = { day: string; bait: string; placed: number; eaten: number };
export type ManholeHistory = {
  nodeId: string;
  /** Newest first. */
  visits: ManholeVisit[];
  /** The corner or block. The city doesn't publish where the manhole itself is. */
  street: string;
  spot: 'corner' | 'block' | '';
  latitude: number | null;
  longitude: number | null;
  /** The newest visit in the whole city list, so staff know what it can't show yet. */
  recordsThrough: string;
};

const BAITING = 'pyt2-uhqw'; // Rodent control by citywide contractor
const CORNERS = 'jfxm-zeee'; // Intersections by Each Cross Street Permutation
const BLOCKS = 'iqyu-pwpr'; // San Francisco Mid-Block Points

/** Null when the city's site didn't answer, which is not the same as no records. */
async function readCity<T>(dataset: string, params: Record<string, string>): Promise<T[] | null> {
  const url = new URL(`https://data.sfgov.org/resource/${dataset}.json`);
  url.search = new URLSearchParams(params).toString();
  // DataSF occasionally drops a request, so try once more before giving up.
  const rows = await readJson<T[]>(url) ?? await readJson<T[]>(url);
  return Array.isArray(rows) ? rows : null;
}

const NOWHERE = { street: '', spot: '' as const, latitude: null, longitude: null };
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** `cnn` is the city's number for a corner or a block. */
async function findSpot(cnn: string, isCorner: boolean): Promise<Pick<ManholeHistory, 'street' | 'spot' | 'latitude' | 'longitude'>> {
  if (!/^\d+$/.test(cnn)) return NOWHERE;
  if (isCorner) {
    const rows = await readCity<CornerRow>(CORNERS, { $where: `cnn='${cnn}'`, $limit: '50' }) ?? [];
    const streets = [...new Set(rows.flatMap(row => [row.street_name_1, row.street_name_2]).filter((name): name is string => Boolean(name) && !/^END\b/i.test(name!.trim())).map(displayStreet))];
    const pin = rows.find(row => row.latitude && row.longitude);
    return streets.length && pin ? { street: streets.join(' & '), spot: 'corner', latitude: Number(pin.latitude), longitude: Number(pin.longitude) } : NOWHERE;
  }
  // The city sometimes splits a block and numbers the parts 001, 002 and so on. Older visits keep the number that ended in 000.
  const parts = cnn.endsWith('000') ? Array.from({ length: 9 }, (_, index) => `${cnn.slice(0, -3)}00${index + 1}`) : [];
  const rows = await readCity<BlockRow>(BLOCKS, { $where: `cnn in (${[cnn, ...parts].map(id => `'${id}'`).join(',')})`, $limit: '50' }) ?? [];
  const whole = rows.filter(row => row.cnn === cnn);
  const used = (whole.length ? whole : rows).filter(row => row.mid_block_address && row.latitude && row.longitude);
  if (!used.length) return NOWHERE;
  const names = [...new Set(used.map(row => row.mid_block_address!))].sort();
  return {
    street: names.map(name => name.replace(/^(.*?) Block of (.+)$/i, (_, numbers: string, street: string) => `${numbers} block of ${displayStreet(street)}`)).join(' or '),
    spot: 'block',
    // One point for each side of the street, so the middle is between them.
    latitude: average(used.map(row => Number(row.latitude))),
    longitude: average(used.map(row => Number(row.longitude))),
  };
}

export async function loadManholeHistory(nodeId: string): Promise<ManholeHistory> {
  const [rows, newest] = await Promise.all([
    readCity<BaitingRow>(BAITING, { $where: `node_id='${nodeId}'`, $order: 'serviced_date DESC', $limit: '500' }),
    readCity<{ newest?: string }>(BAITING, { $select: 'max(serviced_date) as newest' }),
  ]);
  if (!rows) throw new Error('The city’s baiting records didn’t answer. Try again in a minute.');
  const visits = rows.map(row => ({
    day: row.serviced_date?.slice(0, 10) ?? '',
    bait: row.bait_applied?.trim() ?? '',
    placed: Number(row.blocks_applied) || 0,
    eaten: Number(row.blocks_consumed) || 0,
  }));
  // The city lists some visits twice with every answer the same.
  const seen = new Set<string>();
  const unique = visits.filter(visit => { const key = JSON.stringify(visit); return !seen.has(key) && seen.add(key); });
  const spot = rows[0] ? await findSpot(rows[0].cnn ?? '', Boolean(rows[0].point)) : NOWHERE;
  return { nodeId, visits: unique, ...spot, recordsThrough: newest?.[0]?.newest?.slice(0, 10) ?? '' };
}
