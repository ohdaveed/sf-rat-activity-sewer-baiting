import type { ReactNode } from 'react';
import { LinkIcon } from 'lucide-react';
import sfSeal from '../assets/sf-seal-white.webp';

const REQUEST_FOOTER = 'This form only shows details DPH already sent you for this one request. Reports are public records.';

export function PageShell({ children, title = 'Pestec treatment report', footer = REQUEST_FOOTER, wide = false }: { children: ReactNode; title?: string; footer?: string; wide?: boolean | 'computer' }) {
  // 'computer': one narrow column on phones and tablets, two columns from 1024px.
  const width = wide === 'computer' ? 'max-w-2xl lg:max-w-6xl' : wide ? 'max-w-5xl' : 'max-w-2xl';
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="bg-brand text-brand-foreground">
        <div className={`mx-auto flex ${width} items-center gap-3 px-4 py-3 sm:px-6`}>
          <img src={sfSeal} alt="City and County of San Francisco seal" width={40} height={40} className="h-9 w-9 shrink-0" />
          <span className="min-w-0"><span className="block truncate text-sm font-bold">{title}</span><span className="block truncate text-xs text-brand-foreground/80">SF DPH · Healthy Housing and Vector Control</span></span>
        </div>
      </header>
      <main className={`mx-auto w-full ${width} flex-1 px-4 py-5 sm:px-6 sm:py-8`}>{children}</main>
      <footer className="border-t"><p className={`mx-auto ${width} px-4 py-4 text-xs sm:px-6 text-muted-foreground`}>{footer}</p></footer>
    </div>
  );
}

export function LinkProblem({ kind }: { kind: 'invalid' | 'expired' }) {
  return (
    <section className="mx-auto max-w-2xl rounded-2xl border bg-card p-6 text-center shadow-sm">
      <LinkIcon className="mx-auto h-10 w-10 text-muted-foreground" />
      <h1 className="mt-3 text-xl font-bold">{kind === 'expired' ? 'This link has expired' : 'This link isn’t valid'}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {kind === 'expired'
          ? 'DPH replaced or closed this link. Reply to the baiting request email and DPH will send a new one.'
          : 'Open the “Report treatment results” button in the DPH baiting request email. If it still doesn’t work, reply to that email.'}
      </p>
    </section>
  );
}
