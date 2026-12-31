/** Sub-page forms with their own sticky save bar hide the phone bottom nav; primary tabs (/log included) keep it. */
export const hidesBottomNav = (pathname: string): boolean =>
  pathname === '/complaints/new' || /^\/complaints\/[^/]+\/inspect\/?$/.test(pathname);

/** Every page in the main navigation, in order. `barLabel` is the shorter name the bottom bar has room for. */
export const NAV_ITEMS = [
  { to: '/', section: 'complaints', label: 'Complaints' },
  { to: '/map', section: 'map', label: 'Map' },
  { to: '/log', section: 'log', label: 'Log activity', barLabel: 'Log' },
  { to: '/review', section: 'review', label: 'Review' },
  { to: '/locations', section: 'locations', label: 'Locations' },
  { to: '/treatment-sites', section: 'sites', label: 'Treatment sites' },
  { to: '/follow-ups', section: 'followups', label: 'Follow-ups' },
  { to: '/baiting-requests', section: 'baiting', label: 'Requests' },
  { to: '/pestec', section: 'pestec', label: 'Pestec results' },
  { to: '/mosquito-reports', section: 'mosquito', label: 'PUR Log' },
  { to: '/surveillance', section: 'surveillance', label: 'Surveillance dashboard', barLabel: 'Surveillance' },
  { to: '/email-samples', section: 'emails', label: 'Email samples' },
] as const;

export type NavItem = (typeof NAV_ITEMS)[number];
export type NavSection = NavItem['section'];

/** What each layout shows without opening More. Material 3 allows a bottom bar 3–5 places and a rail 3–7. */
const SHOWN: Record<'bar' | 'rail', readonly NavSection[]> = {
  bar: ['complaints', 'map', 'log', 'mosquito'],
  rail: ['complaints', 'map', 'log', 'review', 'locations', 'baiting', 'pestec'],
};

/** Splits the pages this person can open into the ones a layout shows and the ones behind More. */
export function splitNav(layout: 'bar' | 'rail', isSupervisor: boolean): { shown: NavItem[]; more: NavItem[] } {
  const items = NAV_ITEMS.filter(item => !(['review', 'sites'] as NavSection[]).includes(item.section) || isSupervisor);
  const isShown = (item: NavItem) => SHOWN[layout].includes(item.section);
  return { shown: items.filter(isShown), more: items.filter(item => !isShown(item)) };
}
