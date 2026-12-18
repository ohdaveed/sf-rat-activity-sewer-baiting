import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { addRecipient, addSupervisor, listRecipients, listSupervisors, removeRecipient, removeSupervisor, saveWorkPhone } from '../lib/reports.functions';
import { Mail, Plus, Shield, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

type Recipient = { id: string; email: string; name: string; recipientType: string };
type Supervisor = { id: string; email: string; name: string };

export function SettingsPanel({ isSupervisor, workPhone }: { isSupervisor: boolean; workPhone: string }) {
  const [phone, setPhone] = useState(workPhone);
  const [email, setEmail] = useState('');
  const [kind, setKind] = useState<'Pestec' | 'Always copied'>('Pestec');
  const [supervisorEmail, setSupervisorEmail] = useState('');
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: ['settings', 'recipients'], queryFn: () => listRecipients() });
  const supervisors = useQuery({ queryKey: ['settings', 'supervisors'], queryFn: () => listSupervisors(), enabled: isSupervisor });
  useEffect(() => { setPhone(workPhone); }, [workPhone]);
  const refreshSettings = async () => queryClient.invalidateQueries({ queryKey: ['settings'] });
  const savePhone = useMutation({ mutationFn: () => saveWorkPhone({ data: { workPhone: phone } }), onSuccess: () => toast.success('Work phone saved.'), onError: error => toast.error(error.message) });
  const addEmail = useMutation({ mutationFn: () => addRecipient({ data: { email, recipientType: kind } }), onSuccess: async () => { setEmail(''); await refreshSettings(); toast.success('Recipient added.'); }, onError: error => toast.error(error.message) });
  const deleteEmail = useMutation({ mutationFn: (id: string) => removeRecipient({ data: { id } }), onSuccess: refreshSettings, onError: error => toast.error(error.message) });
  const addLead = useMutation({ mutationFn: () => addSupervisor({ data: { email: supervisorEmail } }), onSuccess: async () => { setSupervisorEmail(''); await refreshSettings(); toast.success('Supervisor added.'); }, onError: error => toast.error(error.message) });
  const deleteLead = useMutation({ mutationFn: (id: string) => removeSupervisor({ data: { id } }), onSuccess: refreshSettings, onError: error => toast.error(error.message) });

  return <div className="mx-auto max-w-4xl space-y-6 pb-16">
    <header><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Your settings</p><h1 className="mt-1 text-3xl font-bold">Settings</h1><p className="mt-2 text-sm text-muted-foreground">Manage your work phone and referral delivery. Only supervisors can change team settings.</p></header>
    <section className="space-y-4 rounded-xl border bg-card p-5"><h2 className="font-semibold">My profile</h2><form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={event => { event.preventDefault(); savePhone.mutate(); }}><div className="min-w-0 flex-1 space-y-2"><Label htmlFor="workPhone">Work phone</Label><Input id="workPhone" value={phone} onChange={event => setPhone(event.target.value)} type="tel" autoComplete="tel" placeholder="(415) 555-0123" /></div><Button disabled={savePhone.isPending}>{savePhone.isPending ? 'Saving…' : 'Save phone'}</Button></form></section>
    {isSupervisor ? <>
      <section className="space-y-4 rounded-xl border bg-card p-5"><div><h2 className="font-semibold">Email recipients</h2><p className="mt-1 text-sm text-muted-foreground">Pestec receives each baiting request. Always-copied recipients and the requesting technician are copied on delivery.</p></div>
        <form className="grid gap-3 sm:grid-cols-[1fr_190px_auto] sm:items-end" onSubmit={event => { event.preventDefault(); addEmail.mutate(); }}><div className="space-y-2"><Label htmlFor="recipientEmail">Email address</Label><Input id="recipientEmail" type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder={kind === 'Pestec' ? 'team@pestecipm.com' : 'name@agency.gov'} /></div><div className="space-y-2"><Label htmlFor="recipientType">Recipient list</Label><select id="recipientType" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={kind} onChange={event => setKind(event.target.value as typeof kind)}><option value="Pestec">Pestec</option><option value="Always copied">Always copied</option></select></div><Button disabled={addEmail.isPending}><Plus className="mr-2 h-4 w-4" />Add</Button></form>
        <div className="divide-y">{recipients.data?.map((item: Recipient) => <RecipientRow key={item.id} recipient={item} onRemove={() => deleteEmail.mutate(item.id)} />)}{recipients.isPending && <p className="py-4 text-sm text-muted-foreground">Loading recipients…</p>}{recipients.data?.length === 0 && <p className="py-4 text-sm text-muted-foreground">No email recipients have been set up yet.</p>}</div>
      </section>
      <section className="space-y-4 rounded-xl border bg-card p-5"><div className="flex items-center gap-2"><Shield className="h-4 w-4 text-primary" /><h2 className="font-semibold">Supervisors</h2></div><form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={event => { event.preventDefault(); addLead.mutate(); }}><div className="min-w-0 flex-1 space-y-2"><Label htmlFor="supervisorEmail">Staff email</Label><Input id="supervisorEmail" type="email" required value={supervisorEmail} onChange={event => setSupervisorEmail(event.target.value)} placeholder="firstname.lastname@sfdph.org" /></div><Button disabled={addLead.isPending}><Plus className="mr-2 h-4 w-4" />Add supervisor</Button></form><div className="divide-y">{supervisors.data?.map((item: Supervisor) => <SupervisorRow key={item.id} supervisor={item} onRemove={() => deleteLead.mutate(item.id)} />)}{supervisors.data?.length === 0 && <p className="py-4 text-sm text-muted-foreground">No supervisors are configured. Ask a workspace editor to add the first supervisor in the Supervisors table.</p>}</div><p className="text-xs text-muted-foreground">The app prevents removal of the last supervisor.</p></section>
    </> : <div className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">Team email and supervisor settings are available to supervisors.</div>}
  </div>;
}

function RecipientRow({ recipient, onRemove }: { recipient: Recipient; onRemove: () => void }) {
  return <div className="flex min-w-0 items-center gap-3 py-3"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-sm">{recipient.email}</span><span className="rounded-full bg-muted px-2 py-1 text-xs">{recipient.recipientType}</span><RemoveButton title="Remove recipient?" description={`New requests will no longer be copied to ${recipient.email}.`} onRemove={onRemove} />
  </div>;
}
function SupervisorRow({ supervisor, onRemove }: { supervisor: Supervisor; onRemove: () => void }) {
  return <div className="flex min-w-0 items-center gap-3 py-3"><Shield className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-sm">{supervisor.email}</span><RemoveButton title="Remove supervisor?" description="They will lose supervisor controls. At least one supervisor must remain." onRemove={onRemove} /></div>;
}
function RemoveButton({ title, description, onRemove }: { title: string; description: string; onRemove: () => void }) {
  return <AlertDialog><AlertDialogTrigger asChild><Button size="icon" variant="ghost" aria-label={title}><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={onRemove}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}
