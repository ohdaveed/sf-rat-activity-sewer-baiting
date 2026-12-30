import { useState } from 'react';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { FieldError } from '@project/components/ui/text-field';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { addSupervisor, listSupervisors, removeSupervisor } from '../lib/pestec-staff.functions';
import { LoadProblem } from './LoadProblem';
import { PlainTooltip } from './PlainTooltip';

const supervisorsKey = ['supervisors', 'list'] as const;

/** Supervisors list (spec 4.10). Everyone sees it; only supervisors change it; the last one stays. */
export function SupervisorSettings({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const supervisors = useQuery({ queryKey: supervisorsKey, queryFn: () => listSupervisors(), staleTime: 30_000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['supervisors'] });
  const add = useMutation({
    mutationFn: () => addSupervisor({ data: { email } }),
    onSuccess: async () => { setEmail(''); setError(''); await refresh(); toast.success('Supervisor added.'); },
    onError: err => toast.error(err.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeSupervisor({ data: { id } }),
    onSuccess: async () => { await refresh(); toast.success('Supervisor removed.'); },
    onError: err => toast.error(err.message),
  });
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^[^@\s]+@sfdph\.org$/i.test(email.trim())) { setError('Use an @sfdph.org address.'); return; }
    setError(''); add.mutate();
  };
  const items = supervisors.data ?? [];
  const lastOne = items.length <= 1;
  return (
    <section id="supervisors" className="rounded-lg border border-border bg-surface p-5 sm:p-7">
      <div className="mb-5 flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-on-secondary"><ShieldCheck className="h-5 w-5" /></div>
        <div className="min-w-0"><h2 className="font-headline text-headline-sm">Supervisors</h2><p className="mt-1 font-body text-body-sm text-muted-foreground">Supervisors archive and restore complaints, reassign any complaint, and change the lists on this page.</p></div>
      </div>
      {canEdit && (
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 space-y-2"><Label htmlFor="supervisorEmail" className="font-label text-label-md">Email address (@sfdph.org)</Label><Input id="supervisorEmail" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="e.g. name@example.com" autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? 'supervisor-error' : undefined} className="min-h-tap rounded bg-surface font-body text-body-md placeholder:text-muted-foreground/80 sm:text-body-sm" />{error && <FieldError id="supervisor-error">{error}</FieldError>}</div>
          <Button type="submit" className="min-h-tap font-label text-label-md" disabled={add.isPending}><Plus className="mr-2 h-4 w-4" />{add.isPending ? 'Saving…' : 'Add supervisor'}</Button>
        </form>
      )}
      {supervisors.isPending ? <Loading label="Loading supervisors" className="mt-lg"><Skeleton className="h-12" /></Loading>
        : supervisors.isLoadingError ? <LoadProblem query={supervisors} />
          : !items.length ? <p className="mt-5 rounded-lg bg-muted/50 px-4 py-4 font-body text-body-sm text-muted-foreground">No supervisors yet. A workspace editor adds the first one in the Supervisors table of the database.</p>
            : (
              <ul className="mt-5 divide-y border-t border-border">
                {items.map(item => (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 font-body text-body-sm"><span className="block">{item.name || item.email}</span>{item.name && <span className="block break-all font-label text-label-sm text-muted-foreground">{item.email}</span>}</span>
                    {canEdit && (lastOne
                      ? <span className="shrink-0 font-label text-label-sm text-muted-foreground">Last supervisor</span>
                      : (
                        <AlertDialog>
                          <PlainTooltip label="Remove supervisor">
                            <AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${item.email}`} disabled={remove.isPending}><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger>
                          </PlainTooltip>
                          <AlertDialogContent>
                            <AlertDialogHeader><AlertDialogTitle>Remove this supervisor?</AlertDialogTitle><AlertDialogDescription>{item.email} keeps their technician access but can no longer archive complaints or change Settings.</AlertDialogDescription></AlertDialogHeader>
                            <AlertDialogFooter><AlertDialogCancel>Keep supervisor</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate(item.id)}>Remove supervisor</AlertDialogAction></AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ))}
                  </li>
                ))}
              </ul>
            )}
    </section>
  );
}
