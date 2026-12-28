import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { Label } from '@project/components/ui/label';
import { emailSamples, SAMPLE_IDS, samplePage, type EmailSample, type SampleId } from '../../lib/email-samples';
import { emailImagesZip, type EmailWidth } from '../../lib/email-images';
import { getSampleMapImage, getSamplePictures } from '../../lib/email-samples.functions';
import { saveFile } from '../../lib/csv-file';
import { sfDayOf } from '../../lib/pestec-timing';
import { segmentClass, segmentGroupClass } from '@project/components/lib/choice-styles';
import { PickedCheck } from '@project/components/ui/picked-check';

/** `email` is the sample on screen, so a reviewer can share a link to it. */
const searchSchema = z.object({ email: z.enum(SAMPLE_IDS).optional().catch(undefined) });

export const Route = createFileRoute('/_app/email-samples')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Email samples · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context }) => {
    const now = new Date().toISOString();
    await context.queryClient.query({ queryKey: ['email-sample-map'], queryFn: () => getSampleMapImage(), staleTime: Infinity }).catch(() => undefined);
    return { now };
  },
  component: EmailSamplesPage,
});

const GROUPS = ['Pestec', 'Staff'] as const;
const WIDTHS: EmailWidth[] = ['Phone', 'Computer'];

function EmailSamplesPage() {
  const { email } = Route.useSearch();
  const navigate = useNavigate();
  const { now: nowIso } = Route.useLoaderData();
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  // The samples show without the map picture until its signed address arrives.
  const { data } = useQuery({ queryKey: ['email-sample-map'], queryFn: () => getSampleMapImage(), staleTime: Infinity });
  const samples = useMemo(() => emailSamples(now, data?.url ?? null), [now, data?.url]);
  const [width, setWidth] = useState<EmailWidth>('Computer');
  const shown = samples.find(sample => sample.id === email) ?? samples[0]!;
  return (
    <div className="mx-auto max-w-[1280px] space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Email samples</h1>
          <p className="mt-2 max-w-2xl font-body text-body-sm text-muted-foreground">Every email the apps send, filled with made-up details. Nothing is sent from this page, and the links in the samples are off.</p>
        </div>
        <DownloadAll samples={samples} width={width} />
      </header>
      <div className="md:grid md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[272px_minmax(0,1fr)] gap-xl max-w-[1280px]">
        <div className="mb-4 space-y-2 md:hidden">
          <Label htmlFor="emailSample" className="font-label text-label-md">Email</Label>
          <select
            id="emailSample"
            value={shown.id}
            onChange={event => void navigate({ to: '/email-samples', search: { email: event.target.value as SampleId }, replace: true })}
            className="min-h-tap w-full rounded border border-input bg-surface px-3 font-body text-body-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {GROUPS.map(to => <optgroup key={to} label={`To ${to}`}>{samples.filter(sample => sample.to === to).map(sample => <option key={sample.id} value={sample.id}>{sample.name}</option>)}</optgroup>)}
          </select>
        </div>
        <nav aria-label="Email samples" className="hidden space-y-5 md:block">
          {GROUPS.map(to => (
            <div key={to}>
              <h2 className="px-3 font-headline text-headline-sm text-muted-foreground">To {to}</h2>
              <ul className="mt-1 space-y-1">
                {samples.filter(sample => sample.to === to).map(sample => (
                  <li key={sample.id}>
                    <Link
                      to="/email-samples"
                      search={{ email: sample.id }}
                      replace
                      aria-current={sample.id === shown.id ? 'page' : undefined}
                      className={`flex min-h-tap items-center rounded px-3 py-2 font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${sample.id === shown.id ? 'bg-secondary text-on-secondary' : 'hover:bg-muted'}`}
                    >{sample.name}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <section aria-labelledby="sampleName" className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border p-4 sm:p-5">
            <div className="min-w-0 flex-1 basis-72">
              <h2 id="sampleName" className="font-headline text-headline-sm">{shown.name}</h2>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 font-body text-body-sm">
                <dt className="font-label text-label-sm text-muted-foreground">Subject</dt><dd className="break-words font-medium">{shown.subject}</dd>
                <dt className="font-label text-label-sm text-muted-foreground">To</dt><dd>{shown.to}</dd>
                <dt className="font-label text-label-sm text-muted-foreground">Sent when</dt><dd>{shown.when}</dd>
              </dl>
            </div>
            {/* On a phone the sample is already phone width. */}
            <div role="group" aria-label="Preview width" className={`hidden sm:flex ${segmentGroupClass}`}>
              {WIDTHS.map(option => <button key={option} type="button" aria-pressed={width === option} className={segmentClass(width === option)} onClick={() => setWidth(option)}><PickedCheck on={width === option} />{option}</button>)}
            </div>
          </div>
          <div className="bg-muted sm:p-5">
            <EmailFrame key={shown.id} name={shown.name} html={shown.html} phone={width === 'Phone'} />
          </div>
        </section>
      </div>
    </div>
  );
}

/** Saves every sample at the preview's width, as WebP pictures in one ZIP. */
function DownloadAll({ samples, width }: { samples: EmailSample[]; width: EmailWidth }) {
  const [done, setDone] = useState<number | null>(null);
  const saving = done !== null;
  const save = async () => {
    if (saving) return;
    setDone(0);
    try {
      const { zip, missing } = await emailImagesZip(samples, width, await getSamplePictures(), setDone);
      saveFile(`email-samples-${width.toLowerCase()}-${sfDayOf(new Date())}.zip`, zip);
      if (missing) toast.warning('Pictures downloaded, but the seal or map is missing from some. Try again in a minute.');
      else toast.success(`${samples.length} emails downloaded as WebP pictures at ${width.toLowerCase()} width.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The pictures couldn’t be made. Try again.');
    } finally { setDone(null); }
  };
  return (
    // Not disabled while saving, so the keyboard keeps its place.
    <Button type="button" className="min-h-tap w-full bg-primary font-label text-label-md tabular-nums text-on-primary sm:w-auto" aria-disabled={saving} onClick={() => void save()}>
      <Download className="h-4 w-4" aria-hidden="true" />
      {saving ? `Making picture ${Math.min(done + 1, samples.length)} of ${samples.length}…` : 'Download all (WebP)'}
    </Button>
  );
}

/** The sandbox blocks scripts and forms. Same-origin access is only for measuring the height, so the page scrolls and not the frame. */
function EmailFrame({ name, html, phone }: { name: string; html: string; phone: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(600);
  const measure = () => {
    const body = frame.current?.contentDocument?.body;
    // Rounded up: a height even a fraction short cuts off the last line.
    const tall = Math.ceil(body?.getBoundingClientRect().height ?? 0);
    if (tall) setHeight(tall);
  };
  // A map picture can finish loading after the page does, and makes the email taller.
  const bodyObserver = useRef<ResizeObserver>(undefined);
  const watchBody = () => {
    measure();
    bodyObserver.current?.disconnect();
    const body = frame.current?.contentDocument?.body;
    if (!body) return;
    bodyObserver.current = new ResizeObserver(measure);
    bodyObserver.current.observe(body);
  };
  useEffect(() => () => bodyObserver.current?.disconnect(), []);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let width = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      measure();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <iframe ref={frame} title={`Sample: ${name}`} sandbox="allow-same-origin" srcDoc={samplePage(html)} onLoad={watchBody} style={{ height }} className={`mx-auto block w-full bg-white ${phone ? 'max-w-[375px]' : 'max-w-[680px]'}`} />;
}
