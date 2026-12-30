import type { ReactNode } from 'react';
import type { SettingsSectionId } from '../lib/settings-sections';

/** One card on the Settings page. */
export function SettingsSection({ id, icon, title, description, children }: { id: SettingsSectionId; icon: ReactNode; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 sm:p-7">
      <div className={`mb-5 flex gap-3 ${description ? 'items-start' : 'items-center'}`}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-on-secondary [&_svg]:size-5" aria-hidden="true">{icon}</div>
        <div className="min-w-0">
          <h2 className="font-headline text-headline-sm">{title}</h2>
          {description && <p className="mt-1 font-body text-body-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
