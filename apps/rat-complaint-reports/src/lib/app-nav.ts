export const hidesBottomNav = (_pathname: string): boolean => false;

export const NAV_ITEMS = [
  { to: '/log', section: 'log', label: 'Log activity', barLabel: 'Log' },
  { to: '/mosquito-reports', section: 'pesticide', label: 'Pesticide and PUR', barLabel: 'Pesticide' },
] as const;

export type NavItem = (typeof NAV_ITEMS)[number];
export type NavSection = NavItem['section'];

export function splitNav(_layout: 'bar' | 'rail', _isSupervisor: boolean): { shown: NavItem[]; more: NavItem[] } {
  return { shown: [...NAV_ITEMS], more: [] };
}
