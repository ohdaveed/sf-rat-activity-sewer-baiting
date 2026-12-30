import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bug, CalendarDays, Eye, EyeOff, Mail, Map as MapIcon, Package, Plus, Reply, Trash2 } from 'lucide-react';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { TextField } from '@project/components/ui/text-field';
import { addBaitProduct, addDphContact, listBaitProducts, listDphContacts, removeDphContact, setBaitProductActive } from '../lib/pestec-staff.functions';
import type { DphContactType } from '../lib/pestec-staff.server';
import type { BaitProduct, DphContact } from '../lib/reports.types';
import type { SettingsSectionId } from '../lib/settings-sections';
import { LoadProblem, type ListQuery } from './LoadProblem';
import { MapLinkSettings } from './MapLinkSettings';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';

const contactsKey = ['emailRecipients', 'dph'] as const;
const productsKey = ['pestecOptions', 'bait'] as const;

/** Where Pestec's treatment reports, mosquito alerts and the daily summary go, and the bait products on Pestec's form. */
export function PestecSettings({ canEdit }: { canEdit: boolean }) {
  const contacts = useQuery({ queryKey: contactsKey, queryFn: () => listDphContacts(), staleTime: 30_000 });
  const replies = (contacts.data ?? []).filter((item: DphContact) => item.type === 'Pestec replies');
  const mosquito = (contacts.data ?? []).filter((item: DphContact) => item.type === 'Mosquito alerts');
  const technicians = (contacts.data ?? []).filter((item: DphContact) => item.type === 'Technician emails');
  const summary = (contacts.data ?? []).filter((item: DphContact) => item.type === 'Daily summary');
  return (
    <>
      <Section id="pestec-replies" icon={<Reply className="h-5 w-5" />} title="Pestec replies and report copies" description="Replies to Pestec emails, and a copy of every treatment report Pestec sends, go to this one @sfdph.org address. The supervisor who sent the request and the technicians who logged the activity are copied too, and so is the Technician emails list.">
        {canEdit && <ContactForm type="Pestec replies" buttonLabel="Replace address" replaces={replies[0]?.email} ready={Boolean(contacts.data)} />}
        <ContactList query={contacts} items={replies} empty="No address set. Replies go to david.arrizon@sfdph.org until one is added." removable={false} />
      </Section>
      <Section id="mosquito-alerts" icon={<Bug className="h-5 w-5" />} title="Mosquito alerts" description="When a technician or Pestec reports mosquitoes, these @sfdph.org addresses get an alert with the location and photos. The Technician emails list gets it too, and so does the supervisor who sent the request, or every supervisor when a technician reports it. No complaint details are included.">
        {canEdit && <ContactForm type="Mosquito alerts" buttonLabel="Add address" />}
        <ContactList query={contacts} items={mosquito} empty="No address set. Alerts go only to supervisors and the Technician emails list." removable={canEdit} />
      </Section>
      <Section id="technician-emails" icon={<Mail className="h-5 w-5" />} title="Technician emails" description="These @sfdph.org addresses are told when a baiting request goes to Pestec, when Pestec confirms receipt, when Pestec reports treatment, and when mosquitoes are found.">
        {canEdit && <ContactForm type="Technician emails" buttonLabel="Add address" />}
        <ContactList query={contacts} items={technicians} empty="No address set. Only supervisors, and technicians who logged the activity, are told." removable={canEdit} />
      </Section>
      <Section
        id="daily-summary"
        icon={<CalendarDays className="h-5 w-5" />}
        title="Daily summary"
        tooltip={<RichTooltip title="Who gets the summary" description="Weekday morning email of waiting work. If left empty, every supervisor receives it; Review links require supervisor access." label="About daily summary" />}
        description="Who gets the weekday morning email about waiting work. Add one person who checks each day and one backup. They should be supervisors, because the Review links open only for them."
      >
        {canEdit && <ContactForm type="Daily summary" buttonLabel="Add address" />}
        <ContactList query={contacts} items={summary} empty="No address set. Every supervisor gets it." removable={canEdit} />
      </Section>
      <BaitProducts canEdit={canEdit} />
      {canEdit && (
        <Section id="map-link" icon={<MapIcon className="h-5 w-5" />} title="Pestec map link" description="Opens a map of catch basins with mosquito larvae and of baiting requests sent to Pestec. No sign-in is needed, so anyone with the link can see it. It never shows complaints, residents or staff names.">
          <MapLinkSettings />
        </Section>
      )}
    </>
  );
}

function Section({ id, icon, title, tooltip, description, children }: { id: SettingsSectionId; icon: React.ReactNode; title: string; tooltip?: React.ReactNode; description: string; children: React.ReactNode }) {
  return (
    <section id={id} className="rounded-lg border border-border bg-surface p-5 sm:p-7">
      <div className="mb-5 flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-on-secondary">{icon}</div><div className="min-w-0"><h2 className="flex items-center gap-1.5 font-headline text-headline-sm"><span>{title}</span>{tooltip}</h2><p className="mt-1 font-body text-body-sm text-muted-foreground">{description}</p></div></div>
      {children}
    </section>
  );
}

/**
 * Adds an address. With `replaces`, the list holds one address, so a new one asks before it takes over. Until `ready`,
 * the saved address isn't known, and the server would replace it without anyone being asked.
 */
function ContactForm({ type, buttonLabel, replaces, ready = true }: { type: DphContactType; buttonLabel: string; replaces?: string; ready?: boolean }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const inputId = `contact-${type.replace(/\s+/g, '-').toLowerCase()}`;
  const value = email.trim().toLowerCase();
  const add = useMutation({
    mutationFn: () => addDphContact({ data: { type, email } }),
    onSuccess: async () => { setEmail(''); setError(''); await queryClient.invalidateQueries({ queryKey: contactsKey }); toast.success('Address saved.'); },
    onError: err => toast.error(err.message),
  });
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^[^@\s]+@sfdph\.org$/.test(value)) { setError('Use an @sfdph.org address.'); return; }
    setError('');
    if (replaces && replaces.toLowerCase() !== value) setConfirming(true);
    else add.mutate();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <TextField label="Email address (@sfdph.org)" htmlFor={inputId} error={error} className="min-w-0 flex-1">
        <Input ref={field} className="min-h-tap rounded bg-surface font-body text-body-md placeholder:text-muted-foreground/80 sm:text-body-sm" id={inputId} type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="e.g. name@example.com" autoComplete="email" />
      </TextField>
      <Button type="submit" className="min-h-tap font-label text-label-md" disabled={add.isPending || !ready}><Plus className="mr-2 h-4 w-4" />{add.isPending ? 'Saving…' : buttonLabel}</Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent onCloseAutoFocus={event => { event.preventDefault(); field.current?.focus(); }}>
          <AlertDialogHeader><AlertDialogTitle>Replace this address?</AlertDialogTitle><AlertDialogDescription className="break-words">{value} takes over from {replaces}, which stops getting these emails.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep address</AlertDialogCancel><AlertDialogAction onClick={() => add.mutate()}>Replace address</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

function ContactList({ items, query, empty, removable }: { items: DphContact[]; query: ListQuery; empty: string; removable: boolean }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => removeDphContact({ data: { id } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: contactsKey }); toast.success('Address removed.'); },
    onError: err => toast.error(err.message),
  });
  if (query.isPending) return <Loading label="Loading addresses" className="mt-lg"><Skeleton className="h-12" /></Loading>;
  if (query.isLoadingError) return <LoadProblem query={query} />;
  if (!items.length) return <p className="mt-5 rounded-lg bg-muted/50 px-4 py-4 font-body text-body-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="mt-5 divide-y border-t border-border">
      {items.map(item => (
        <li key={item.id} className="flex items-center gap-3 py-3">
          <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 break-all font-body text-body-sm">{item.email}</span>
          {removable && (
            <AlertDialog>
              <PlainTooltip label="Remove address">
                <AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${item.email}`} disabled={remove.isPending}><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger>
              </PlainTooltip>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Remove this address?</AlertDialogTitle><AlertDialogDescription className="break-words">{item.email} will no longer be on the {item.type} list.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Keep address</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate(item.id)}>Remove address</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </li>
      ))}
    </ul>
  );
}

function BaitProducts({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState('');
  const products = useQuery({ queryKey: productsKey, queryFn: () => listBaitProducts(), staleTime: 30_000 });
  const add = useMutation({
    mutationFn: () => addBaitProduct({ data: { label } }),
    onSuccess: async () => { setLabel(''); await queryClient.invalidateQueries({ queryKey: productsKey }); toast.success('Bait product added.'); },
    onError: err => toast.error(err.message),
  });
  const toggle = useMutation({
    mutationFn: (item: BaitProduct) => setBaitProductActive({ data: { id: item.id, active: !item.active } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productsKey }),
    onError: err => toast.error(err.message),
  });
  return (
    <Section id="bait-products" icon={<Package className="h-5 w-5" />} title="Bait products" description="The products Pestec picks from on the treatment form. “Other” always stays, so Pestec can type a product that isn’t listed.">
      {canEdit && <form onSubmit={event => { event.preventDefault(); if (label.trim()) add.mutate(); }} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-2"><Label htmlFor="baitProduct" className="font-label text-label-md">Product name</Label><Input className="min-h-tap rounded bg-surface font-body text-body-md sm:text-body-sm" id="baitProduct" value={label} maxLength={120} onChange={event => setLabel(event.target.value)} placeholder="Product name as Pestec knows it" /></div>
        <Button type="submit" className="min-h-tap font-label text-label-md" disabled={add.isPending || !label.trim()}><Plus className="mr-2 h-4 w-4" />Add product</Button>
      </form>}
      {products.isPending ? <Loading label="Loading bait products" className="mt-lg"><Skeleton className="h-12" /></Loading> : products.isLoadingError ? <LoadProblem query={products} /> : (
        <ul className="mt-5 divide-y border-t border-border">
          {(products.data ?? []).map((item: BaitProduct) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <span className={`min-w-0 flex-1 truncate font-body text-body-sm ${item.active ? '' : 'text-muted-foreground line-through'}`}>{item.label}</span>
              {canEdit && item.label !== 'Other' && <Button variant="ghost" size="sm" className="min-h-tap font-label text-label-md" disabled={toggle.isPending} onClick={() => toggle.mutate(item)}>{item.active ? <><EyeOff className="mr-1.5 h-4 w-4" />Hide</> : <><Eye className="mr-1.5 h-4 w-4" />Show</>}</Button>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
