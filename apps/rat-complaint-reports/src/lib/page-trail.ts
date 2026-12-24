// Which page someone came from, so a record's Back link can return there with its filters.
// Each page visit is kept by its browser history key, with the visit it was opened from.

export type PageTrail = Record<string, { href: string; index: number; from: string }>;
export type PageVisit = { key: string; index: number; href: string };

const MAX_VISITS = 100;

/** Adds a visit. `lastKey` is the visit on screen before it, or empty when the page was opened fresh. */
export function recordPage(trail: PageTrail, visit: PageVisit, lastKey: string): PageTrail {
  // Seen before: the browser's Back or Forward button, or a reload.
  if (!visit.key || trail[visit.key]) return trail;
  const last = trail[lastKey];
  const from = !last ? '' : last.index < visit.index ? lastKey : last.index === visit.index ? last.from : '';
  const visits = [...Object.entries(trail), [visit.key, { href: visit.href, index: visit.index, from }] as const];
  return Object.fromEntries(visits.slice(-MAX_VISITS));
}

const pathOf = (href: string) => href.split(/[?#]/)[0] || '/';
const isWithin = (href: string, record: string) => pathOf(href) === record || pathOf(href).startsWith(`${record}/`);
/** Forms open empty, so going back to one is no use. */
const FORMS = ['/log', '/complaints/new', '/baiting-requests/new', '/map/request'];

/** The last page before this record that isn't part of it, and how many steps back it is. */
export function cameFrom(trail: PageTrail, key: string, record: string): { href: string; steps: number } | null {
  const here = trail[key];
  if (!here) return null;
  for (let visit = trail[here.from]; visit; visit = trail[visit.from]) {
    if (!isWithin(visit.href, record) && !FORMS.includes(pathOf(visit.href))) return { href: visit.href, steps: here.index - visit.index };
  }
  return null;
}

const PAGE_NAMES: Array<[RegExp, string]> = [
  [/^\/$/, 'complaints'],
  [/^\/complaints\/import$/, 'import'],
  [/^\/complaints\/./, 'complaint'],
  [/^\/baiting-requests$/, 'requests'],
  [/^\/baiting-requests\/./, 'request'],
  [/^\/locations$/, 'locations'],
  [/^\/locations\/./, 'location'],
  [/^\/map\/history$/, 'area history'],
  [/^\/map$/, 'map'],
  [/^\/review$/, 'review'],
  [/^\/pestec$/, 'Pestec results'],
  [/^\/mosquito-reports$/, 'mosquito reports'],
  [/^\/email-samples$/, 'email samples'],
  [/^\/settings$/, 'settings'],
];

export function backLabel(href: string) {
  const path = pathOf(href).replace(/(.)\/$/, '$1');
  const name = PAGE_NAMES.find(([pattern]) => pattern.test(path))?.[1];
  return name ? `Back to ${name}` : 'Back';
}

const STORE = 'page-trail';
let trail: PageTrail = {};
let lastKey = '';

type History = { location: { href: string; state: object }; subscribe: (listener: () => void) => unknown };
const visitOf = ({ location }: History): PageVisit => {
  const state = location.state as { __TSR_key?: string; key?: string; __TSR_index?: number };
  return { key: state.__TSR_key ?? state.key ?? '', index: state.__TSR_index ?? 0, href: location.href };
};

/** Starts keeping the trail for this tab. It outlives a reload. */
export function keepPageTrail(history: History) {
  try { trail = JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as PageTrail; } catch { trail = {}; }
  const record = () => {
    const visit = visitOf(history);
    trail = recordPage(trail, visit, lastKey);
    lastKey = visit.key;
    try { sessionStorage.setItem(STORE, JSON.stringify(trail)); } catch { /* Storage is full or off: the trail lasts until a reload. */ }
  };
  record();
  history.subscribe(record);
}

/** Where Back goes from the page on screen. */
export const cameFromHere = (history: History, record: string) => cameFrom(trail, visitOf(history).key, record);
