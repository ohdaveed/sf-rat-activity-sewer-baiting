import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, ExternalLink, Link2, Link2Off, RefreshCw } from 'lucide-react';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { Banner } from '@project/components/ui/banner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { getPestecMapLink, renewPestecMapLink, turnOffPestecMapLink } from '../lib/pestec-map-link.functions';
import { RichTooltip } from './RichTooltip';

const linkKey = ['pestec', 'map-link'] as const;

/** The one link Pestec opens the activity map with. Shown to supervisors only. */
export function MapLinkSettings() {
  const queryClient = useQueryClient();
  const link = useQuery({ queryKey: linkKey, queryFn: () => getPestecMapLink(), staleTime: 30_000 });
  const saved = (message: string) => ({
    onSuccess: (next: Awaited<ReturnType<typeof getPestecMapLink>>) => { queryClient.setQueryData(linkKey, next); toast.success(message); },
    onError: (error: Error) => { toast.error(error.message); },
  });
  const make = useMutation({ mutationFn: () => renewPestecMapLink(), ...saved('Map link is ready to copy.') });
  const replace = useMutation({ mutationFn: () => renewPestecMapLink(), ...saved('New link made. The old one no longer works.') });
  const turnOff = useMutation({ mutationFn: () => turnOffPestecMapLink(), ...saved('Map link turned off.') });
  const busy = make.isPending || replace.isPending || turnOff.isPending;

  if (link.isPending) return <Loading label="Loading the map link"><Skeleton className="h-12" /></Loading>;
  if (link.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 font-body text-body-sm">
        Could not load the map link.
        <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={() => void link.refetch()}>Try again</Button>
      </div>
    );
  }
  const { ready, url } = link.data;
  if (!ready) return <Banner>The secret ZITE_PESTEC_LINK_SECRET isn’t set in Zite, so the link can’t be made.</Banner>;
  if (!url) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-body text-body-sm text-muted-foreground">The map is off. No link works.</p>
        <Button type="button" className="min-h-tap font-label text-label-md" disabled={busy} onClick={() => make.mutate()}><Link2 className="mr-2 h-4 w-4" aria-hidden="true" />{make.isPending ? 'Making link…' : 'Create link'}</Button>
      </div>
    );
  }
  const copy = () => navigator.clipboard.writeText(url).then(() => toast.success('Link copied.'), () => toast.error('Could not copy. Select the link and copy it.'));
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center gap-1.5">
          <Label htmlFor="pestecMapLink" className="font-label text-label-md">Map link</Label>
          <RichTooltip title="Public link visibility" description="No sign-in required—anyone with this link sees larvae catch basins and sent requests. Complaints, residents, and staff names are hidden." label="About public map link" />
        </div>
        <Input id="pestecMapLink" readOnly value={url} className="min-h-tap rounded bg-surface font-body text-body-md sm:text-body-sm" onFocus={event => event.target.select()} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-tap font-label text-label-md" onClick={() => void copy()}><Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copy link</Button>
        <Button asChild variant="outline" className="min-h-tap font-label text-label-md"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />Open map</a></Button>
        <Confirm icon={<RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />} label="Replace link" title="Replace the map link?" text="The link Pestec has now stops working at once. You’ll need to send them the new one." disabled={busy} onConfirm={() => replace.mutate()} />
        <Confirm icon={<Link2Off className="mr-2 h-4 w-4" aria-hidden="true" />} label="Turn off" title="Turn off the map link?" text="Pestec can’t open the map until you create a new link and send it to them." disabled={busy} onConfirm={() => turnOff.mutate()} />
      </div>
    </div>
  );
}

function Confirm({ icon, label, title, text, disabled, onConfirm }: { icon: React.ReactNode; label: string; title: string; text: string; disabled: boolean; onConfirm: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button type="button" variant="outline" className="min-h-tap font-label text-label-md" disabled={disabled}>{icon}{label}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{text}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep link</AlertDialogCancel><AlertDialogAction onClick={onConfirm}>{label}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
