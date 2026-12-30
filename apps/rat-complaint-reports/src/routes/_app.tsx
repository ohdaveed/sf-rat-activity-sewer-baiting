import { useEffect, type ReactNode } from 'react';
import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@project/components/ui/dropdown-menu';
import { loginHref } from 'zitejs/start';
import { Activity, BarChart3, Bug, ClipboardList, ListChecks, Mail, Map as MapIcon, MapPin, MapPinned, MoreHorizontal, PlusCircle, Send, Settings2, type LucideIcon } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { emailTestModeQuery, pestecRecipientsQuery, useDemoMode } from '../components/queue-pestec';
import { WaitingCount } from '../components/WaitingCount';
import { OfflineStatusBanner, OfflineSyncProvider, PendingSyncHeaderButton } from '../components/PendingSyncDrawer';
import { getReviewCount } from '../lib/activity-review.functions';
import { getPurTodoCount } from '../lib/mosquito-reports.functions';
import { hidesBottomNav, splitNav, type NavItem, type NavSection } from '../lib/app-nav';
import { retryOnlyWithSignal } from '../lib/offline-loads';
import { startOfflineOpen } from '../lib/offline-open';
import { getMyAccess } from '../lib/reports.functions';
import { PlainTooltip } from '../components/PlainTooltip';
import { RichTooltip } from '../components/RichTooltip';
import sfSeal from '../assets/sf-seal-white.webp';

// The loader below waits on these for every page, so they stop retrying as soon as signal is gone.
const accessQuery = queryOptions({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000, retry: retryOnlyWithSignal });
const reviewCountQuery = queryOptions({ queryKey: ['review', 'count'], queryFn: () => getReviewCount(), staleTime: 60_000, retry: retryOnlyWithSignal });
const purCountQuery = queryOptions({ queryKey: ['pur', 'count'], queryFn: () => getPurTodoCount(), staleTime: 60_000, retry: retryOnlyWithSignal });

// Shared shell for every screen: header, navigation and footer.
export const Route = createFileRoute('/_app')({
  // Internal app: the platform signs staff in first, so this guard only narrows the type for pages below.
  beforeLoad: ({ context, location }) => {
    if (!context.user) throw redirect({ href: loginHref(location.href), reloadDocument: true });
    return { user: context.user };
  },
  shouldReload: true,
  loader: async ({ context }) => {
    const [access] = await Promise.all([
      context.queryClient.query(accessQuery).catch(() => null),
      context.queryClient.query(purCountQuery).catch(() => undefined),
      context.queryClient.query(pestecRecipientsQuery).catch(() => undefined),
      context.queryClient.query(emailTestModeQuery).catch(() => undefined),
    ]);
    if (access?.isSupervisor) await context.queryClient.query(reviewCountQuery).catch(() => undefined);
  },
  component: AppLayout,
});

type Section = NavSection | 'settings';

const NAV_ICONS: Record<NavSection, LucideIcon> = {
  complaints: ClipboardList,
  map: MapIcon,
  log: PlusCircle,
  review: ListChecks,
  locations: MapPin,
  sites: MapPinned,
  followups: ListChecks,
  baiting: Send,
  pestec: BarChart3,
  mosquito: Bug,
  surveillance: BarChart3,
  emails: Mail,
};

function AppLayout() {
  useEffect(startOfflineOpen, []);
  const pathname = useRouterState({ select: state => state.location.pathname });
  const section: Section =
    pathname.startsWith('/map')
      ? 'map'
      : pathname === '/log' || /^\/complaints\/[^/]+\/inspect\/?$/.test(pathname)
          ? 'log'
          : pathname === '/review'
            ? 'review'
          : pathname.startsWith('/follow-ups')
            ? 'followups'
          : pathname.startsWith('/treatment-sites')
            ? 'sites'
          : pathname.startsWith('/locations')
            ? 'locations'
          : pathname.startsWith('/baiting-requests')
            ? 'baiting'
            : pathname.startsWith('/settings')
              ? 'settings'
              : pathname.startsWith('/pestec')
                ? 'pestec'
                : pathname.startsWith('/mosquito-reports')
                  ? 'mosquito'
                  : pathname.startsWith('/surveillance')
                    ? 'surveillance'
                  : pathname.startsWith('/email-samples')
                    ? 'emails'
                    : 'complaints';
  const access = useQuery(accessQuery);
  const isSupervisor = access.data?.isSupervisor === true;
  const reviewCount = useQuery({ ...reviewCountQuery, enabled: isSupervisor, refetchOnWindowFocus: true });
  const purCount = useQuery({ ...purCountQuery, refetchOnWindowFocus: true });
  // An old number could be wrong, so a count that failed to load shows nothing.
  const waiting = isSupervisor && !reviewCount.isError ? reviewCount.data?.count ?? 0 : 0;
  const purTodo = !purCount.isError ? purCount.data?.count ?? 0 : 0;
  const { demoMode } = useDemoMode();
  return (
    <OfflineSyncProvider>
      <div className="flex min-h-[100dvh] flex-col bg-background">
        <a href="#main-content" className="skip-link">Skip to main content</a>
        {/* The blue focus ring is too faint on navy, so the ring is white here. */}
        <header className="sticky top-0 z-20 bg-brand text-brand-foreground [--ring:var(--brand-foreground)]">
          <div className="flex items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:h-[var(--app-bar-h)] lg:px-6 lg:py-0">
            <Link to="/" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
              <img src={sfSeal} alt="City and County of San Francisco seal" width={40} height={40} className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
              <span className="min-w-0"><span className="block text-sm font-semibold leading-tight sm:hidden">Vector activity tracker</span><span className="hidden truncate text-base font-semibold tracking-tight sm:block">SF Vector Activity and Treatment Tracker</span><span className="hidden truncate text-xs text-brand-foreground/80 sm:block">Healthy Housing and Vector Control</span></span>
            </Link>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <PendingSyncHeaderButton />
              <PlainTooltip label="Settings" side="bottom">
                <Link to="/settings" aria-label="Settings" aria-current={section === 'settings' ? 'page' : undefined} className={`grid h-12 w-12 place-items-center rounded-full transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-foreground ${section === 'settings' ? 'bg-brand-soft text-secondary-foreground' : 'hover:bg-brand-foreground/10'}`}>
                  <Settings2 className="h-5 w-5" aria-hidden="true" />
                </Link>
              </PlainTooltip>
              {demoMode && (
                <RichTooltip
                  title="Email test mode is on"
                  description="Baiting requests sent now go to the test inbox instead of Pestec and stay marked Not sent."
                  action={{ label: 'Open Settings', to: '/settings' }}
                  align="end"
                >
                  <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-foreground sm:min-h-0">
                    <Badge tone="test" className="py-1">Test mode</Badge>
                  </button>
                </RichTooltip>
              )}
            </div>
          </div>
        </header>
        <div className="flex flex-1">
          <NavRail section={section} isSupervisor={isSupervisor} waiting={waiting} purTodo={purTodo} />
          {/* Room for whatever covers the bottom of the column, so the footer clears it too: the bottom nav, or a fixed bar that uses useToastClearance. */}
          <div className={`flex min-w-0 flex-1 flex-col pb-[max(var(--bottom-nav-h),var(--page-clearance,0px))] ${section === 'review' ? 'bg-surface-container' : ''}`}>
            <OfflineStatusBanner />
            <main
              id="main-content"
              tabIndex={-1}
              className={`w-full flex-1 px-4 pb-7 pt-4 focus:outline-none sm:px-6 ${pathname === '/' ? 'sm:py-4' : 'sm:py-6'}`}
            >
              <Outlet />
            </main>
            <footer className="hidden border-t bg-card/70 sm:block"><div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6"><span>For Healthy Housing and Vector Control staff · Complainant names and contact details are not included</span><span className="inline-flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" aria-hidden="true" />Only supervisors send requests to Pestec</span></div></footer>
          </div>
        </div>
        <BottomNav section={section} isSupervisor={isSupervisor} waiting={waiting} purTodo={purTodo} onPhones={!hidesBottomNav(pathname)} />
      </div>
    </OfflineSyncProvider>
  );
}

type NavProps = { section: Section; isSupervisor: boolean; waiting: number; purTodo: number };

const NAV_FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
const barItemClass = (active: boolean) => `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors duration-state-change ease-state-change active:bg-muted/60 ${NAV_FOCUS} ${active ? 'text-primary' : 'text-muted-foreground'}`;
const barIconClass = (active: boolean) => `grid h-7 w-11 place-items-center rounded-full ${active ? 'bg-primary/10' : ''}`;
const railItemClass = (active: boolean) => `group relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1 text-center text-xs font-semibold transition-colors duration-state-change ease-state-change ${NAV_FOCUS} ${active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`;
const railIconClass = (active: boolean) => `relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-state-change ease-state-change ${active ? 'bg-primary/10' : 'group-hover:bg-primary/[0.08]'}`;

/** Main navigation from 1024px. Exactly one of this and BottomNav is on screen at any width. */
function NavRail({ section, isSupervisor, waiting, purTodo }: NavProps) {
  const { shown, more } = splitNav('rail', isSupervisor);
  const moreActive = more.some(item => item.section === section);
  return (
    <nav aria-label="Primary" className="sticky top-[var(--app-bar-h)] hidden h-[calc(100dvh_-_var(--app-bar-h))] w-[var(--nav-rail-w)] shrink-0 overflow-y-auto bg-surface-container py-3 lg:block">
      <ul className="flex flex-col gap-2">
        {shown.map(item => {
          const active = section === item.section;
          const Icon = NAV_ICONS[item.section];
          return (
            <li key={item.to}>
              <Link to={item.to} aria-current={active ? 'page' : undefined} className={railItemClass(active)}>
                <span className={railIconClass(active)}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <span>{item.label}{item.section === 'review' && <WaitingCount count={waiting} className="absolute left-1/2 top-0 ml-1.5" />}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <MoreMenu items={more} section={section} waiting={waiting} purTodo={purTodo} side="right">
            <DropdownMenuTrigger className={railItemClass(moreActive)}>
              <span className={railIconClass(moreActive)}><MoreHorizontal className="h-5 w-5" aria-hidden="true" /></span>
              More
            </DropdownMenuTrigger>
          </MoreMenu>
        </li>
      </ul>
    </nav>
  );
}

/**
 * Main navigation below 1024px. Forms with their own save bar turn it off on phones only: tablets have no other way out.
 * `data-bottom-nav` sets --bottom-nav-h in index.css, so change the two together.
 */
function BottomNav({ section, isSupervisor, waiting, purTodo, onPhones }: NavProps & { onPhones: boolean }) {
  const { shown, more } = splitNav('bar', isSupervisor);
  const moreActive = more.some(item => item.section === section);
  return (
    <nav aria-label="Primary" data-bottom-nav={onPhones ? 'all' : 'tablet'} className={`fixed inset-x-0 bottom-0 z-30 h-[var(--bottom-nav-h)] border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden ${onPhones ? '' : 'hidden sm:block'}`}>
      <ul className="mx-auto grid h-full max-w-[640px] grid-cols-5">
        {shown.map(item => {
          const active = section === item.section;
          const Icon = NAV_ICONS[item.section];
          return (
            <li key={item.to} className="flex">
              <Link to={item.to} aria-current={active ? 'page' : undefined} className={barItemClass(active)}>
                <span className={barIconClass(active)}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                {'barLabel' in item ? item.barLabel : item.label}
                {item.section === 'mosquito' && <WaitingCount count={purTodo} className="absolute left-1/2 top-0.5 ml-2" />}
              </Link>
            </li>
          );
        })}
        <li className="flex">
          <MoreMenu items={more} section={section} waiting={waiting} purTodo={purTodo} side="top">
            <DropdownMenuTrigger className={barItemClass(moreActive)}>
              <span className={barIconClass(moreActive)}><MoreHorizontal className="h-5 w-5" aria-hidden="true" /></span>
              More
              {/* The review count stays in More; PUR has its own tab on phones. */}
              <WaitingCount count={waiting} on="Review" dot className="absolute left-1/2 top-1.5 ml-2.5" />
            </DropdownMenuTrigger>
          </MoreMenu>
        </li>
      </ul>
    </nav>
  );
}

function MoreMenu({ items, section, waiting, purTodo, side, children }: { items: NavItem[]; section: Section; waiting: number; purTodo: number; side: 'top' | 'right'; children: ReactNode }) {
  return (
    <DropdownMenu>
      {children}
      {/* Radix names the menu after its trigger, which would read the count twice. */}
      <DropdownMenuContent side={side} align="end" className="min-w-56" aria-label="More" aria-labelledby={undefined}>
        {items.map(item => {
          const active = section === item.section;
          const Icon = NAV_ICONS[item.section];
          const count = item.section === 'review' ? waiting : item.section === 'mosquito' ? purTodo : 0;
          return (
            <DropdownMenuItem key={item.to} asChild className={`text-base ${active ? 'bg-primary/10 font-semibold text-primary' : ''}`}>
              <Link to={item.to} aria-current={active ? 'page' : undefined}><Icon className="h-4 w-4" aria-hidden="true" />{item.label}<WaitingCount count={count} className="ml-auto" /></Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
