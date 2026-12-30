// How a manhole's past baiting reads on the page.
import { formatFullDay } from './dates';
import type { ManholeVisit } from './manhole-history.server';
import { isNodeId, looksLikePucId } from './structure-ids';

const blocks = (count: number) => `${count.toLocaleString()} block${count === 1 ? '' : 's'}`;

/** "Take Down II · 6 blocks placed · 0 eaten". Bait eaten is what was left on an earlier visit, so it can be more than was placed. */
export function visitLine({ bait, placed, eaten }: ManholeVisit): string {
  if (!placed && !eaten) return 'No bait placed or eaten';
  return [placed ? bait : '', placed ? `${blocks(placed)} placed` : 'None placed', `${eaten ? blocks(eaten) : 'None'} eaten`].filter(Boolean).join(' · ');
}

export function lastBaitedLine(visits: ManholeVisit[]): string {
  const last = visits.find(visit => visit.placed > 0);
  if (!last) return 'Visited, but no bait placed on record.';
  return `Last baited ${formatFullDay(last.day)}: ${blocks(last.placed)}${last.bait ? ` of ${last.bait}` : ''}.`;
}

export const nodeIdProblem = (value: string) => {
  if (!value.trim()) return 'Enter a node ID.';
  if (looksLikePucId(value)) return 'This looks like a PUC ID. The city’s baiting list only has node IDs.';
  return isNodeId(value) ? '' : 'A node ID has only numbers, for example 13160.';
};
