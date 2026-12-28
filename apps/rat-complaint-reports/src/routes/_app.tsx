import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@project/components/ui/dropdown-menu';
import { loginHref } from 'zitejs/start';
import { Activity, BarChart3, Bug, ChevronDown, ClipboardList, ListChecks, Mail, Map as MapIcon, MapPin, MoreHorizontal, PlusCircle, Send, Settings2 } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { emailTestModeQuery, pestecRecipientsQuery, useDemoMode } from '../components/queue-pestec';
import { WaitingCount } from '../components/WaitingCount';
import { OfflineStatusBanner, OfflineSyncProvider, PendingSyncHeaderButton } from '../components/PendingSyncDrawer';
import { getReviewCount } from '../lib/activity-review.functions';
import { fitNavItems, hidesBottomNav } from '../lib/app-nav';
import { retryOnlyWithSignal } from '../lib/offline-loads';
import { startOfflineOpen } from '../lib/offline-open';
import { getMyAccess } from '../lib/reports.functions';
import { PlainTooltip } from '../components/PlainTooltip';
import { RichTooltip } from '../components/RichTooltip';
import sfSeal from '../assets/sf-seal-white.webp';

// The loader below waits on these for every page, so they stop retrying as soon as signal is gone.
const accessQuery = queryOptions({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000, retry: retryOnlyWithSignal });
const reviewCountQuery = queryOptions({ queryKey: ['review', 'count'], queryFn: () => getReviewCount(), staleTime: 60_000, retry: retryOnlyWithSignal });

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
      context.queryClient.query(pestecRecipientsQuery).catch(() => undefined),
      context.queryClient.query(emailTestModeQuery).catch(() => undefined),
    ]);
    if (access?.isSupervisor) await context.queryClient.query(reviewCountQuery).catch(() => undefined);
  },
  component: AppLayout,
});

type NavTarget = '/' | '/map' | '/mosquito-reports' | '/baiting-requests' | '/log' | '/review' | '/locations' | '/pestec' | '/email-samples' | '/settings';
type Section = 'complaints' | 'map' | 'mosquito' | 'baiting' | 'log' | 'review' | 'locations' | 'pestec' | 'emails' | 'settings';

const DESKTOP_NAV_ITEMS: Array<{ to: NavTarget; section: Section; label: string; icon: ReactNode }> = [
  { to: '/', section: 'complaints', label: 'Complaints', icon: <ClipboardList className="h-4 w-4" aria-hidden="true" /> },
  { to: '/map', section: 'map', label: 'Map', icon: <MapIcon className="h-4 w-4" aria-hidden="true" /> },
  { to: '/log', section: 'log', label: 'Log activity', icon: <PlusCircle className="h-4 w-4" aria-hidden="true" /> },
  { to: '/review', section: 'review', label: 'Review', icon: <ListChecks className="h-4 w-4" aria-hidden="true" /> },
  { to: '/locations', section: 'locations', label: 'Locations', icon: <MapPin className="h-4 w-4" aria-hidden="true" /> },
  { to: '/baiting-requests', section: 'baiting', label: 'Requests', icon: <Send className="h-4 w-4" aria-hidden="true" /> },
  { to: '/pestec', section: 'pestec', label: 'Pestec results', icon: <BarChart3 className="h-4 w-4" aria-hidden="true" /> },
  { to: '/mosquito-reports', section: 'mosquito', label: 'PUR Log', icon: <Bug className="h-4 w-4" aria-hidden="true" /> },
  { to: '/email-samples', section: 'emails', label: 'Email samples', icon: <Mail className="h-4 w-4" aria-hidden="true" /> },
];

const MOBILE_NAV_ITEMS: Array<{ to: NavTarget; section: Section; label: string; icon: ReactNode }> = [
  { to: '/', section: 'complaints', label: 'Complaints', icon: <ClipboardList className="h-5 w-5" aria-hidden="true" /> },
  { to: '/map', section: 'map', label: 'Map', icon: <MapIcon className="h-5 w-5" aria-hidden="true" /> },
  { to: '/log', section: 'log', label: 'Log', icon: <PlusCircle className="h-5 w-5" aria-hidden="true" /> },
  { to: '/baiting-requests', section: 'baiting', label: 'Requests', icon: <Send className="h-5 w-5" aria-hidden="true" /> },
];
/** Everything the phone bar has no room for opens from More. */
const MORE_NAV_ITEMS = DESKTOP_NAV_ITEMS.filter(item => !MOBILE_NAV_ITEMS.some(shown => shown.section === item.section));

const mobileNavClass = (active: boolean) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors active:bg-muted/60 ${active ? 'text-primary' : 'text-muted-foreground'}`;
const mobileIconClass = (active: boolean) => `grid h-7 w-11 place-items-center rounded-full ${active ? 'bg-primary/10' : ''}`;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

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
                  : pathname.startsWith('/email-samples')
                    ? 'emails'
                    : 'complaints';
  const access = useQuery(accessQuery);
  const isSupervisor = access.data?.isSupervisor === true;
  const canOpen = (item: { section: Section }) => item.section !== 'review' || isSupervisor;
  const reviewCount = useQuery({ ...reviewCountQuery, enabled: isSupervisor, refetchOnWindowFocus: true });
  // An old number could be wrong, so a count that failed to load shows nothing.
  const waiting = isSupervisor && !reviewCount.isError ? reviewCount.data?.count ?? 0 : 0;
  const moreActive = MORE_NAV_ITEMS.some(item => item.section === section);
  const showBottomNav = !hidesBottomNav(pathname);
  const { demoMode } = useDemoMode();
  // Contract for other pages: --bottom-nav-h is the height the phone bottom nav covers (0px at sm+ and when hidden).
  // Sticky bars use bottom-[var(--bottom-nav-h,0px)] so they sit just above it.
  const navHeight = showBottomNav ? '[--bottom-nav-h:calc(4rem_+_env(safe-area-inset-bottom))] sm:[--bottom-nav-h:0px]' : '[--bottom-nav-h:0px]';
  return (
    <OfflineSyncProvider>
      <div className={`flex min-h-[100dvh] flex-col bg-background ${navHeight}`}>
        <a href="#main-content" className="skip-link">Skip to main content</a>
        {/* The blue focus ring is too faint on navy, so the ring is white here. */}
        <header className="sticky top-0 z-20 bg-brand text-brand-foreground [--ring:var(--brand-foreground)]">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
            <Link to="/" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
              <img src={sfSeal} alt="City and County of San Francisco seal" width={40} height={40} className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
              <span className="min-w-0"><span className="block truncate text-sm font-semibold tracking-tight sm:text-base">SF Vector Activity and Treatment Tracker</span><span className="block truncate text-xs text-brand-foreground/80">Healthy Housing and Vector Control</span></span>
            </Link>
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <PendingSyncHeaderButton />
              <PlainTooltip label="Settings" side="bottom">
                <Link to="/settings" aria-label="Settings" aria-current={section === 'settings' ? 'page' : undefined} className={`grid h-11 w-11 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-foreground ${section === 'settings' ? 'bg-brand-soft text-secondary-foreground' : 'hover:bg-brand-foreground/10'}`}>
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
          <PrimaryHeaderNav items={DESKTOP_NAV_ITEMS.filter(canOpen)} section={section} waiting={waiting} />
        </header>
        <OfflineStatusBanner />
        <main
          id="main-content"
          tabIndex={-1}
          className={`mx-auto w-full max-w-[1440px] flex-1 px-4 pt-4 pb-[calc(1.75rem_+_var(--bottom-nav-h,0px))] focus:outline-none ${
            pathname === '/' ? 'sm:px-5 sm:py-4' : 'sm:px-8 sm:py-8'
          }`}
        >
          <Outlet />
        </main>
        <footer className="hidden border-t bg-card/70 sm:block"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-8"><span>For Healthy Housing and Vector Control staff · Complainant names and contact details are not included</span><span className="inline-flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" aria-hidden="true" />Only supervisors send requests to Pestec</span></div></footer>
        {showBottomNav && (
          <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Mobile">
            <ul className="grid h-16 grid-cols-5">
              {MOBILE_NAV_ITEMS.map(item => (
                <li key={item.to} className="flex">
                  <Link to={item.to} aria-current={section === item.section ? 'page' : undefined} className={mobileNavClass(section === item.section)}>
                    <span className={mobileIconClass(section === item.section)}>{item.icon}</span>
                    {item.label}
                  </Link>
                </li>
              ))}
              <li className="flex">
                <DropdownMenu>
                  <DropdownMenuTrigger className={`relative ${mobileNavClass(moreActive)}`}>
                    <span className={mobileIconClass(moreActive)}><MoreHorizontal className="h-5 w-5" aria-hidden="true" /></span>
                    More
                    {/* A dot, not the number: the bar is on every page, and the number sits beside Review inside the menu. */}
                    <WaitingCount count={waiting} on="Review" dot className="absolute left-1/2 top-1.5 ml-2.5" />
                  </DropdownMenuTrigger>
                  {/* Radix names the menu after its trigger, which would read the count twice. */}
                  <DropdownMenuContent side="top" align="end" className="min-w-56" aria-label="More" aria-labelledby={undefined}>
                    {MORE_NAV_ITEMS.filter(canOpen).map(item => (
                      <DropdownMenuItem key={item.to} asChild className={`min-h-12 gap-3 px-3 text-base focus:bg-muted focus:text-foreground ${section === item.section ? 'bg-primary/10 font-semibold text-primary' : ''}`}>
                        <Link to={item.to} aria-current={section === item.section ? 'page' : undefined}>{item.icon}{item.label}{item.section === 'review' && <WaitingCount count={waiting} className="ml-auto" />}</Link>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            </ul>
          </nav>
        )}
      </div>
    </OfflineSyncProvider>
  );
}

const topNavItemClass = (active: boolean) => `inline-flex min-h-tap shrink-0 items-center gap-sm whitespace-nowrap rounded px-sm font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-brand lg:px-md ${active ? 'bg-brand-soft text-on-brand-soft' : 'text-on-brand hover:bg-primary'}`;

function PrimaryHeaderNav({ items, section, waiting }: { items: Array<{ to: NavTarget; section: Section; label: string; icon: ReactNode }>; section: Section; waiting: number }) {
  const sizerRef = useRef<HTMLDivElement>(null);
  const moreSizerRef = useRef<HTMLSpanElement>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);
  const itemKey = items.map(item => item.to).join('|');

  useIsomorphicLayoutEffect(() => {
    const sizer = sizerRef.current;
    const moreSizer = moreSizerRef.current;
    if (!sizer || !moreSizer) return undefined;

    const measure = () => {
      const available = Math.floor(sizer.getBoundingClientRect().width);
      if (available <= 0) return;
      const widths = Array.from(sizer.querySelectorAll<HTMLElement>('[data-nav-item]'), el => Math.ceil(el.getBoundingClientRect().width));
      const moreWidth = Math.ceil(moreSizer.getBoundingClientRect().width);
      const gap = parseFloat(window.getComputedStyle(sizer).columnGap) || 4;
      const next = fitNavItems(available, widths, moreWidth, gap);
      setVisibleCount(prev => (prev === next ? prev : next));
    };

    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(sizer);

    let active = true;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) measure();
      });
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [itemKey, waiting, section]);

  const clampedCount = Math.min(visibleCount, items.length);
  const visibleItems = items.slice(0, clampedCount);
  const overflowItems = items.slice(clampedCount);
  const overflowActive = overflowItems.some(item => item.section === section);
  const overflowHasReview = overflowItems.some(item => item.section === 'review');

  return (
    <nav className="relative mx-auto hidden max-w-[1440px] px-4 pb-md sm:block sm:px-6 lg:px-xl" aria-label="Primary">
      {/* Hidden measurement row keeps one non-wrapping row and avoids duplicate interactive links for assistive tech. */}
      <div ref={sizerRef} aria-hidden="true" className="pointer-events-none invisible absolute inset-x-4 top-0 flex items-center gap-xs overflow-hidden sm:inset-x-6 lg:inset-x-xl">
        {items.map(item => (
          <span key={item.to} data-nav-item className={topNavItemClass(false)}>
            <span className="hidden lg:block">{item.icon}</span>
            <span>{item.label}{item.section === 'review' && <WaitingCount count={waiting} quiet={section !== 'review'} className="ml-1.5 align-top" />}</span>
          </span>
        ))}
        <span ref={moreSizerRef} className={topNavItemClass(false)}>
          More
          {waiting > 0 && <WaitingCount count={waiting} on="Review" dot className="ml-0.5" />}
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </span>
      </div>
      <div className="flex flex-nowrap items-center gap-xs">
        {visibleItems.map(item => (
          <TopNavLink key={item.to} to={item.to} active={section === item.section} icon={item.icon}>
            {item.label}
            {item.section === 'review' && <WaitingCount count={waiting} quiet={section !== 'review'} className="ml-1.5 align-top" />}
          </TopNavLink>
        ))}
        {overflowItems.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger type="button" className={topNavItemClass(overflowActive)}>
              More
              {overflowHasReview && <WaitingCount count={waiting} on="Review" dot className="ml-0.5" />}
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56" aria-label="More" aria-labelledby={undefined}>
              {overflowItems.map(item => (
                <DropdownMenuItem key={item.to} asChild className={`min-h-tap gap-3 px-3 text-base focus:bg-muted focus:text-foreground ${section === item.section ? 'bg-primary/10 font-semibold text-primary' : ''}`}>
                  <Link to={item.to} aria-current={section === item.section ? 'page' : undefined}>
                    {item.icon}
                    {item.label}
                    {item.section === 'review' && <WaitingCount count={waiting} className="ml-auto" />}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </nav>
  );
}

function TopNavLink({ to, active, icon, children }: { to: NavTarget; active: boolean; icon: ReactNode; children: ReactNode }) {
  return <Link to={to} aria-current={active ? 'page' : undefined} className={topNavItemClass(active)}><span className="hidden lg:block">{icon}</span><span>{children}</span></Link>;
}
