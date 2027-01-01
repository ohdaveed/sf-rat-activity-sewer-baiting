import { useEffect } from 'react';
import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { ClipboardCheck, PlusCircle } from 'lucide-react';
import { loginHref } from 'zitejs/start';
import { WaitingCount } from '../components/WaitingCount';
import { OfflineStatusBanner, OfflineSyncProvider, PendingSyncHeaderButton } from '../components/PendingSyncDrawer';
import { getPurTodoCount } from '../lib/mosquito-reports.functions';
import { retryOnlyWithSignal } from '../lib/offline-loads';
import { startOfflineOpen } from '../lib/offline-open';
import sfSeal from '../assets/sf-seal-white.webp';

const purCountQuery = queryOptions({ queryKey: ['pur', 'count'], queryFn: () => getPurTodoCount(), staleTime: 60_000, retry: retryOnlyWithSignal });
const NAV_ITEMS = [
  { to: '/log', label: 'Log activity', shortLabel: 'Log', Icon: PlusCircle },
  { to: '/mosquito-reports', label: 'Pesticide and PUR', shortLabel: 'Pesticide', Icon: ClipboardCheck },
] as const;

export const Route = createFileRoute('/_app')({
  beforeLoad: ({ context, location }) => {
    if (!context.user) throw redirect({ href: loginHref(location.href), reloadDocument: true });
    if (location.pathname !== '/log' && location.pathname !== '/mosquito-reports') throw redirect({ to: '/log' });
    return { user: context.user };
  },
  shouldReload: true,
  loader: ({ context }) => context.queryClient.query(purCountQuery).catch(() => undefined),
  component: AppLayout,
});

function AppLayout() {
  useEffect(startOfflineOpen, []);
  const pathname = useRouterState({ select: state => state.location.pathname });
  const purCount = useQuery(purCountQuery);
  const todo = purCount.isError ? 0 : purCount.data?.count ?? 0;
  return (
    <OfflineSyncProvider>
      <div className="flex min-h-[100dvh] flex-col bg-background">
        <a href="#main-content" className="skip-link">Skip to main content</a>
        <header className="sticky top-0 z-20 bg-brand text-brand-foreground [--ring:var(--brand-foreground)]">
          <div className="flex items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:h-[var(--app-bar-h)] lg:px-6 lg:py-0">
            <Link to="/log" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
              <img src={sfSeal} alt="City and County of San Francisco seal" width={40} height={40} className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
              <span className="min-w-0"><span className="block truncate text-sm font-semibold tracking-tight sm:text-base">SF Rat Activity and Pesticide Tracker</span><span className="block truncate text-xs text-brand-foreground/80">Healthy Housing and Vector Control</span></span>
            </Link>
            <PendingSyncHeaderButton />
          </div>
        </header>
        <div className="flex flex-1">
          <nav aria-label="Primary" className="sticky top-[var(--app-bar-h)] hidden h-[calc(100dvh_-_var(--app-bar-h))] w-[var(--nav-rail-w)] shrink-0 overflow-y-auto bg-surface-container py-3 lg:block">
            <ul className="flex flex-col gap-2">
              {NAV_ITEMS.map(({ to, label, Icon }) => {
                const active = pathname === to;
                return <li key={to}><Link to={to} aria-current={active ? 'page' : undefined} className={`group relative flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-center text-xs font-semibold transition-colors ${active ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'}`}>
                  {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-r bg-primary" />}
                  <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${active ? 'bg-primary text-primary-foreground' : 'group-hover:bg-card'}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  {label}{to === '/mosquito-reports' && <WaitingCount count={todo} />}
                </Link></li>;
              })}
            </ul>
          </nav>
          <div className="flex min-w-0 flex-1 flex-col pb-[max(var(--bottom-nav-h),var(--page-clearance,0px))]">
            <OfflineStatusBanner />
            <main id="main-content" tabIndex={-1} className="w-full flex-1 px-4 pb-7 pt-4 focus:outline-none sm:px-6 sm:py-6">
              <Outlet />
            </main>
            <footer className="hidden border-t bg-card/70 sm:block"><div className="px-4 py-4 text-xs text-muted-foreground sm:px-6">For Healthy Housing and Vector Control staff · Rat activity and pesticide application tracking</div></footer>
          </div>
        </div>
        <nav aria-label="Primary" data-bottom-nav="all" className="fixed inset-x-0 bottom-0 z-30 h-[var(--bottom-nav-h)] border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
          <ul className="mx-auto grid h-full max-w-[640px] grid-cols-2">
            {NAV_ITEMS.map(({ to, label, shortLabel, Icon }) => {
              const active = pathname === to;
              return <li key={to} className="flex"><Link to={to} aria-current={active ? 'page' : undefined} className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${active ? 'text-primary' : 'text-muted-foreground'}`}>
                {active && <span aria-hidden="true" className="absolute inset-x-8 top-0 h-1 rounded-b bg-primary" />}
                <span className={`grid h-7 w-11 place-items-center rounded-full transition-colors ${active ? 'bg-primary text-primary-foreground' : ''}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                {shortLabel}{to === '/mosquito-reports' && <WaitingCount count={todo} className="absolute left-1/2 top-0.5 ml-2" />}
                <span className="sr-only">{label}</span>
              </Link></li>;
            })}
          </ul>
        </nav>
      </div>
    </OfflineSyncProvider>
  );
}
