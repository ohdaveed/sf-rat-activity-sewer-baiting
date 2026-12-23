import type { ReactNode } from 'react';
import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { loginHref } from 'zitejs/start';
import { Activity, BarChart3, Bug, ClipboardList, FilePlus2, FlaskConical, ListChecks, Map as MapIcon, MapPin, PlusCircle, Send, Settings2 } from 'lucide-react';
import { useDemoMode } from '../components/queue-pestec';
import { OfflineStatusBanner, OfflineSyncProvider, PendingSyncHeaderButton } from '../components/PendingSyncDrawer';
import { getMyAccess } from '../lib/reports.functions';
import sfSeal from '../assets/sf-seal-white.webp';

// Shared shell for every screen: header, navigation and footer.
export const Route = createFileRoute('/_app')({
  ssr: 'data-only',
  // Internal app: the platform signs staff in first, so this guard only narrows the type for pages below.
  beforeLoad: ({ context, location }) => {
    if (!context.user) throw redirect({ href: loginHref(location.href), reloadDocument: true });
    return { user: context.user };
  },
  component: AppLayout,
});

type NavTarget = '/' | '/map' | '/mosquito-reports' | '/complaints/new' | '/baiting-requests' | '/log' | '/review' | '/locations' | '/pestec' | '/settings';
type Section = 'complaints' | 'map' | 'mosquito' | 'new' | 'baiting' | 'log' | 'review' | 'locations' | 'pestec' | 'settings';

const DESKTOP_NAV_ITEMS: Array<{ to: NavTarget; section: Section; label: string; icon: ReactNode }> = [
  { to: '/', section: 'complaints', label: 'Complaints', icon: <ClipboardList className="h-4 w-4" aria-hidden="true" /> },
  { to: '/map', section: 'map', label: 'Map', icon: <MapIcon className="h-4 w-4" aria-hidden="true" /> },
  { to: '/log', section: 'log', label: 'Log activity', icon: <PlusCircle className="h-4 w-4" aria-hidden="true" /> },
  { to: '/review', section: 'review', label: 'Review', icon: <ListChecks className="h-4 w-4" aria-hidden="true" /> },
  { to: '/locations', section: 'locations', label: 'Locations', icon: <MapPin className="h-4 w-4" aria-hidden="true" /> },
  { to: '/complaints/new', section: 'new', label: 'New complaint', icon: <FilePlus2 className="h-4 w-4" aria-hidden="true" /> },
  { to: '/baiting-requests', section: 'baiting', label: 'Requests', icon: <Send className="h-4 w-4" aria-hidden="true" /> },
  { to: '/pestec', section: 'pestec', label: 'Pestec results', icon: <BarChart3 className="h-4 w-4" aria-hidden="true" /> },
  { to: '/mosquito-reports', section: 'mosquito', label: 'Mosquito reports', icon: <Bug className="h-4 w-4" aria-hidden="true" /> },
  { to: '/settings', section: 'settings', label: 'Settings', icon: <Settings2 className="h-4 w-4" aria-hidden="true" /> },
];

const MOBILE_NAV_ITEMS: Array<{ to: NavTarget; section: Section; label: string; icon: ReactNode }> = [
  { to: '/', section: 'complaints', label: 'Complaints', icon: <ClipboardList className="h-5 w-5" aria-hidden="true" /> },
  { to: '/map', section: 'map', label: 'Map', icon: <MapIcon className="h-5 w-5" aria-hidden="true" /> },
  { to: '/log', section: 'log', label: 'Log', icon: <PlusCircle className="h-5 w-5" aria-hidden="true" /> },
  { to: '/baiting-requests', section: 'baiting', label: 'Requests', icon: <Send className="h-5 w-5" aria-hidden="true" /> },
  { to: '/pestec', section: 'pestec', label: 'Pestec', icon: <BarChart3 className="h-5 w-5" aria-hidden="true" /> },
];

/** Form pages have their own sticky save bar, so the phone bottom nav steps aside there. */
const hidesBottomNav = (pathname: string) =>
  pathname === '/complaints/new'
  || pathname === '/log'
  || /^\/complaints\/[^/]+\/inspect\/?$/.test(pathname);

function AppLayout() {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const section: Section =
    pathname === '/complaints/new'
      ? 'new'
      : pathname.startsWith('/map')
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
                  : 'complaints';
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const showBottomNav = !hidesBottomNav(pathname);
  const { demoMode } = useDemoMode();
  // Contract for other pages: --bottom-nav-h is the height the phone bottom nav covers (0px at sm+ and when hidden).
  // Sticky bars use bottom-[var(--bottom-nav-h,0px)] so they sit just above it.
  const navHeight = showBottomNav ? '[--bottom-nav-h:calc(4rem_+_env(safe-area-inset-bottom))] sm:[--bottom-nav-h:0px]' : '[--bottom-nav-h:0px]';
  return (
    <OfflineSyncProvider>
      <div className={`flex min-h-[100dvh] flex-col bg-background ${navHeight}`}>
        <a href="#main-content" className="skip-link">Skip to main content</a>
        <header className="sticky top-0 z-20 bg-brand text-brand-foreground">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2.5 sm:flex-wrap sm:px-8 sm:py-3">
            <Link to="/" className="flex min-h-11 min-w-0 items-center gap-3 text-left">
              <img src={sfSeal} alt="City and County of San Francisco seal" width={40} height={40} className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
              <span className="min-w-0"><span className="block truncate text-sm font-bold tracking-tight sm:text-base">SF Vector Activity and Treatment Tracker</span><span className="block truncate text-xs text-brand-foreground/80">Healthy Housing · Field Operations</span></span>
            </Link>
            <div className="flex shrink-0 items-center gap-2 sm:min-w-0 sm:shrink sm:gap-3">
              <PendingSyncHeaderButton />
              <Link to="/settings" aria-label="Settings" aria-current={section === 'settings' ? 'page' : undefined} className="grid h-11 w-11 place-items-center rounded-md hover:bg-brand-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-foreground sm:hidden">
                <Settings2 className="h-5 w-5" aria-hidden="true" />
              </Link>
              {demoMode && (
                <Link to="/settings" title="Baiting request emails go to a test address, not to Pestec" className="inline-flex min-h-11 shrink-0 items-center sm:min-h-0">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />Test mode</span>
                </Link>
              )}
              <nav className="hidden flex-wrap items-center gap-1 rounded-xl bg-brand-foreground/10 p-1 sm:flex" aria-label="Primary">
                {DESKTOP_NAV_ITEMS.filter(item => item.section !== 'review' || access.data?.isSupervisor).map(item => <TopNavLink key={item.to} to={item.to} active={section === item.section} icon={item.icon}>{item.label}</TopNavLink>)}
              </nav>
            </div>
          </div>
        </header>
        <OfflineStatusBanner />
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-4 pb-[calc(1.75rem_+_var(--bottom-nav-h,0px))] focus:outline-none sm:px-8 sm:py-9">
          <Outlet />
        </main>
        <footer className="hidden border-t bg-card/70 sm:block"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-8"><span>Internal HHVC workspace · Complainant identity fields are excluded</span><span className="inline-flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" aria-hidden="true" />Only supervisors send requests to Pestec</span></div></footer>
        {showBottomNav && (
          <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-card/90 sm:hidden" aria-label="Mobile">
            <ul className="grid h-16 grid-cols-5">
              {MOBILE_NAV_ITEMS.map(item => (
                <li key={item.to} className="flex">
                  <Link to={item.to} aria-current={section === item.section ? 'page' : undefined} className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors active:bg-muted/60 ${section === item.section ? 'text-primary' : 'text-muted-foreground'}`}>
                    <span className={`grid h-7 w-11 place-items-center rounded-full ${section === item.section ? 'bg-primary/10' : ''}`}>{item.icon}</span>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </OfflineSyncProvider>
  );
}

function TopNavLink({ to, active, icon, children }: { to: NavTarget; active: boolean; icon: ReactNode; children: ReactNode }) {
  return <Link to={to} aria-current={active ? 'page' : undefined} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${active ? 'bg-brand-soft text-secondary-foreground' : 'text-brand-foreground/85 hover:bg-brand-foreground/10 hover:text-brand-foreground'}`}>{icon}<span>{children}</span></Link>;
}
