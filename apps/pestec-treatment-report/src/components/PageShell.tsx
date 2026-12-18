import type { ReactNode } from 'react';
import { LinkIcon, ShieldCheck } from 'lucide-react';

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><ShieldCheck className="h-5 w-5" /></span>
          <span className="min-w-0"><span className="block truncate text-sm font-bold">Pestec treatment report</span><span className="block truncate text-xs text-muted-foreground">San Francisco DPH · Healthy Housing & Vector Control</span></span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-5 sm:py-8">{children}</main>
      <footer className="border-t"><p className="mx-auto max-w-2xl px-4 py-4 text-xs text-muted-foreground">This form only shows details DPH already sent you for this one request. Reports are public records.</p></footer>
    </div>
  );
}

export function LinkProblem({ kind }: { kind: 'invalid' | 'expired' }) {
  return (
    <section className="rounded-2xl border bg-card p-6 text-center shadow-sm">
      <LinkIcon className="mx-auto h-10 w-10 text-muted-foreground" />
      <h1 className="mt-3 text-xl font-bold">{kind === 'expired' ? 'This link has expired' : 'This link isn’t valid'}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {kind === 'expired'
          ? 'DPH replaced or closed this link. Reply to the referral email and DPH will send a new one.'
          : 'Open the “Report treatment results” button in the DPH referral email. If it still doesn’t work, reply to that email.'}
      </p>
    </section>
  );
}
