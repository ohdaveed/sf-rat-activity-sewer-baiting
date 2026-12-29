import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { FieldError, TextField } from '@project/components/ui/text-field';
import { addPestecRecipient, getMyAccess, listPestecRecipients, removePestecRecipient } from '../lib/reports.functions';
import { getMyWorkPhone, saveMyWorkPhone } from '../lib/baiting.functions';
import { FlaskConical, Lock, Mail, Phone, Plus, Trash2 } from 'lucide-react';
import { getEmailTestMode } from '../lib/pestec-staff.functions';
import { toast } from 'sonner';
import type { PestecRecipient } from '../lib/reports.types';
import { settingsSections } from '../lib/settings-sections';
import { LoadProblem } from './LoadProblem';
import { PestecSettings } from './PestecSettings';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import { SupervisorSettings } from './SupervisorSettings';
import { DEMO_INBOX_DOMAIN, isAllowedPestecRecipient, isTestRecipient, PESTEC_DOMAIN, RECIPIENT_RULE, STAFF_DOMAIN } from '../lib/pestec-recipients';

const recipientSchema = z.object({ email: z.string().email('Enter a valid email address.').refine(isAllowedPestecRecipient, RECIPIENT_RULE) });
export function SettingsPanel() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [workPhone, setWorkPhone] = useState('');
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients(), staleTime: 30_000 });
  const emailMode = useQuery({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode(), staleTime: 30_000 });
  const profilePhone = useQuery({ queryKey: ['profile', 'work-phone'], queryFn: () => getMyWorkPhone(), staleTime: 30_000 });
  useEffect(() => {
    if (profilePhone.data) setWorkPhone(profilePhone.data.workPhone);
  }, [profilePhone.data]);
  const savePhone = useMutation({
    mutationFn: () => saveMyWorkPhone({ data: { workPhone } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile', 'work-phone'] });
      toast.success('Work phone saved.');
    },
    onError: err => toast.error(err instanceof Error ? err.message : 'Could not save your work phone.'),
  });
  // Only supervisors change these lists (spec 2); the server refuses anyone else.
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const canEdit = Boolean(access.data?.isSupervisor);
  const add = useMutation({ mutationFn: () => addPestecRecipient({ data: { email } }), onSuccess: async () => { setEmail(''); setError(''); await queryClient.invalidateQueries({ queryKey: ['pestec', 'recipients'] }); toast.success('Pestec recipient saved.'); }, onError: err => toast.error(err instanceof Error ? err.message : 'Could not save the recipient.') });
  const remove = useMutation({ mutationFn: (id: string) => removePestecRecipient({ data: { id } }), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['pestec', 'recipients'] }); toast.success('Recipient removed.'); }, onError: err => toast.error(err instanceof Error ? err.message : 'Could not remove the recipient.') });
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const checked = recipientSchema.safeParse({ email });
    if (!checked.success) { setError(checked.error.issues[0]?.message ?? 'Check the email address.'); return; }
    setError(''); add.mutate();
  };
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div><h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Settings</h1><p className="mt-2 max-w-2xl font-body text-body-sm text-muted-foreground">Your work phone, who gets Pestec emails, where Pestec’s replies and reports go, and the bait products on Pestec’s form.</p></div>
      {emailMode.data?.testMode && <div role="status" className="flex items-start gap-3 rounded-lg border border-warning-foreground/20 bg-warning p-4 font-body text-body-sm leading-6 text-on-warning"><FlaskConical className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><div><p className="font-semibold">Email test mode is on</p><p>Every email goes to the Pestec replies address below until test mode is turned off. Nothing reaches Pestec, and requests stay “Not sent”.</p></div></div>}
      {/* From 840px the section links stay at the left while the sections scroll. */}
      <div className="space-y-6 min-[840px]:grid min-[840px]:grid-cols-[11rem_minmax(0,1fr)] min-[840px]:items-start min-[840px]:gap-xl min-[840px]:space-y-0">
      <nav aria-label="Settings sections" className="min-[840px]:sticky min-[840px]:top-24">
        <ul className="flex flex-wrap gap-x-5 border-y border-border font-label text-label-md min-[840px]:flex-col min-[840px]:border-y-0">
          {settingsSections(canEdit).map(section => <li key={section.id}><a href={`#${section.id}`} className="inline-flex min-h-tap items-center rounded text-link underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{section.label}</a></li>)}
        </ul>
      </nav>
      <div className="min-w-0 space-y-6">
      <section id="my-profile" className="rounded-lg border border-border bg-surface p-5 sm:p-7">
        <div className="mb-4 flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-on-secondary"><Phone className="h-5 w-5" aria-hidden="true" /></div>
          <div>
            <h2 className="font-headline text-headline-sm">My profile</h2>
            <p className="mt-1 font-body text-body-sm text-muted-foreground">Every technician can set their work phone here. It is included on baiting requests you file.</p>
          </div>
        </div>
        <form
          onSubmit={event => {
            event.preventDefault();
            savePhone.mutate();
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <TextField label="Work phone" htmlFor="myWorkPhone" className="min-w-0 flex-1 sm:max-w-xs">
            <Input
              id="myWorkPhone"
              type="tel"
              autoComplete="tel"
              className="min-h-tap rounded bg-surface font-body text-body-md placeholder:text-muted-foreground/80 sm:text-body-sm"
              value={workPhone}
              onChange={event => setWorkPhone(event.target.value)}
              placeholder="e.g. (415) 555-0100"
            />
          </TextField>
          <Button type="submit" className="min-h-tap cursor-pointer font-label text-label-md" disabled={savePhone.isPending}>
            {savePhone.isPending ? 'Saving...' : 'Save work phone'}
          </Button>
        </form>
      </section>
      {access.isSuccess && !canEdit && <div role="status" className="flex items-start gap-3 rounded-lg border border-border bg-muted/60 p-4 font-body text-body-sm leading-6"><Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><p>You can see these settings. Only supervisors can change them.</p></div>}
      <section id="pestec-recipients" className="rounded-lg border border-border bg-surface p-5 sm:p-7">
        <div className="mb-5 flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-on-secondary"><Mail className="h-5 w-5" /></div><div><h2 className="font-headline text-headline-sm">Pestec email recipients</h2><p className="mt-1 font-body text-body-sm text-muted-foreground">Addresses at @{PESTEC_DOMAIN}. For testing, add an @{STAFF_DOMAIN} or @{DEMO_INBOX_DOMAIN} address. While a test address is listed, requests go only to test addresses, never to Pestec.</p></div></div>
        {canEdit && <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end"><div className="min-w-0 flex-1 space-y-2"><div className="flex items-center gap-1.5"><Label htmlFor="recipientEmail" className="font-label text-label-md">Pestec email address (@{PESTEC_DOMAIN})</Label><RichTooltip title="Test routing override" description="While any @sfdph.org or demo inbox address is listed, all requests go only to test addresses and never reach Pestec." label="About test routing override" /></div><Input className="min-h-tap rounded bg-surface font-body text-body-md placeholder:text-muted-foreground/80 sm:text-body-sm" id="recipientEmail" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="e.g. name@example.com" autoComplete="email" aria-invalid={Boolean(error)} aria-describedby={error ? 'recipient-error' : undefined} />{error && <FieldError id="recipient-error">{error}</FieldError>}</div><Button type="submit" className="min-h-tap font-label text-label-md" disabled={add.isPending}><Plus className="mr-2 h-4 w-4" />{add.isPending ? 'Saving…' : 'Add recipient'}</Button></form>}
        <div className="mt-6 border-t border-border pt-5"><h3 className="font-label text-label-md font-semibold">Configured addresses</h3>{recipients.isPending ? <div className="mt-3 h-14 animate-pulse rounded-lg bg-muted" /> : recipients.isLoadingError ? <LoadProblem query={recipients} /> : (recipients.data?.length ?? 0) === 0 ? <p className="mt-3 rounded-lg bg-muted/50 px-4 py-5 font-body text-body-sm text-muted-foreground">No Pestec addresses configured. Baiting requests stay “Not sent” until you add one.</p> : <ul className="mt-3 divide-y">{recipients.data?.map((recipient: PestecRecipient) => <li key={recipient.id} className="flex items-center gap-3 py-3"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 break-all font-body text-body-sm">{recipient.email}</span>{isTestRecipient(recipient.email) && <Badge tone="test" className="shrink-0">Test address</Badge>}{canEdit && <AlertDialog><PlainTooltip label="Remove recipient"><AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="min-h-tap w-tap shrink-0" aria-label={`Remove ${recipient.email}`}><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger></PlainTooltip><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this recipient?</AlertDialogTitle><AlertDialogDescription>New baiting requests will no longer be sent to {recipient.email}.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep recipient</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate(recipient.id)}>Remove recipient</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>}</li>)}</ul>}</div>
      </section>
      <PestecSettings canEdit={canEdit} />
      <SupervisorSettings canEdit={canEdit} />
      <div className="rounded-lg border border-accent-foreground/10 bg-accent/40 p-4 font-body text-body-sm leading-6 text-on-accent"><strong>How delivery works:</strong> technicians log activity, and nothing is emailed until a supervisor sends a baiting request. The email has the activity details, up to 3 photos and a “Report treatment results” button. Pestec uses that button to send back bait, obstruction and mosquito details for that one request. It does not include complainant identity or contact details. A supervisor can send a request that was saved before an address was added from the request’s own page.</div>
      </div>
      </div>
    </div>
  );
}
