import type { ReactNode } from 'react';
import { createFileRoute, Link, Outlet, useRouterState } from '@tanstack/react-router';
import { Activity, ClipboardList, FilePlus2, Settings2, ShieldCheck } from 'lucide-react';

// Shared shell for every screen: header, navigation and footer.
export const Route = createFileRoute('/_app')({
  ssr: 'data-only',
  component: AppLayout,
});

function AppLayout() {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const section = pathname === '/complaints/new' ? 'new' : pathname.startsWith('/settings') ? 'settings' : 'reports';
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link to="/" className="flex min-w-0 items-center gap-3 text-left">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"><ShieldCheck className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-bold tracking-tight sm:text-base">Rat Complaint Reports</span><span className="block truncate text-xs text-muted-foreground">Healthy Housing · Field Operations</span></span>
          </Link>
          <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/70 p-1" aria-label="Main navigation">
            <NavLink to="/" active={section === 'reports'} icon={<ClipboardList className="h-4 w-4" />}>Reports</NavLink>
            <NavLink to="/complaints/new" active={section === 'new'} icon={<FilePlus2 className="h-4 w-4" />}>New complaint</NavLink>
            <NavLink to="/settings" active={section === 'settings'} icon={<Settings2 className="h-4 w-4" />}>Settings</NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-7 sm:px-8 sm:py-9">
        <Outlet />
      </main>
      <footer className="border-t bg-card/70"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-8"><span>Internal HHVC workspace · Complainant identity fields are excluded</span><span className="inline-flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" />Field activity is linked to its complaint</span></div></footer>
    </div>
  );
}

function NavLink({ to, active, icon, children }: { to: '/' | '/complaints/new' | '/settings'; active: boolean; icon: ReactNode; children: ReactNode }) {
  return <Link to={to} aria-current={active ? 'page' : undefined} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{icon}<span>{children}</span></Link>;
}
