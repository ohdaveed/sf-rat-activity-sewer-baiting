import { createFileRoute } from '@tanstack/react-router';
import { LinkIcon } from 'lucide-react';
import { Card } from '@project/components/ui/card';
import { PageShell } from '../components/PageShell';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Pestec treatment report · SF DPH' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: Home,
});

function Home() {
  return (
    <PageShell>
      <Card asChild className="p-6 text-center">
        <section>
          <LinkIcon className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-3 text-xl font-bold">Open this form from a DPH email</h1>
          <p className="mt-2 text-sm text-muted-foreground">Each baiting request from DPH has its own “Report treatment results” button. Tap it to report bait, obstructions and mosquito activity for that request.</p>
        </section>
      </Card>
    </PageShell>
  );
}
