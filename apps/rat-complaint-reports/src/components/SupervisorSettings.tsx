import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ShieldCheck, UserRound } from 'lucide-react';
import { addSupervisor, listSupervisors, removeSupervisor } from '../lib/pestec-staff.functions';
import { staffAddressProblem } from '../lib/address-problems';
import { AddAddress, RemoveAddress } from './AddressForms';
import { LoadProblem } from './LoadProblem';
import { SettingsSection } from './SettingsSection';

const supervisorsKey = ['supervisors', 'list'] as const;

/** Supervisors list (spec 4.10). Everyone sees it; only supervisors change it; the last one stays. */
export function SupervisorSettings({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const supervisors = useQuery({ queryKey: supervisorsKey, queryFn: () => listSupervisors(), staleTime: 30_000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['supervisors'] });
  const remove = useMutation({
    mutationFn: (id: string) => removeSupervisor({ data: { id } }),
    onSuccess: async () => { await refresh(); toast.success('Supervisor removed.'); },
    onError: err => toast.error(err.message),
  });
  const items = supervisors.data ?? [];
  const lastOne = items.length <= 1;
  return (
    <SettingsSection id="supervisors" icon={<ShieldCheck />} title="Supervisors" description="Supervisors archive and restore complaints, reassign any complaint, and change the lists on this page.">
      {supervisors.isPending ? <Loading label="Loading supervisors" className="mt-lg"><Skeleton className="h-12" /></Loading>
        : supervisors.isLoadingError ? <LoadProblem query={supervisors} />
          : !items.length ? <p className="mt-5 rounded-lg bg-muted/50 px-4 py-4 font-body text-body-sm text-muted-foreground">No supervisors yet. A workspace editor adds the first one in the Supervisors table of the database.</p>
            : (
              <ul className="divide-y border-y border-border">
                {items.map(item => (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 font-body text-body-sm"><span className="block">{item.name || item.email}</span>{item.name && <span className="block break-all font-label text-label-sm text-muted-foreground">{item.email}</span>}</span>
                    {canEdit && (lastOne
                      ? <span className="shrink-0 font-label text-label-sm text-muted-foreground">Last supervisor</span>
                      : (
                        <RemoveAddress email={item.email} what="supervisor" pending={remove.isPending} onRemove={() => remove.mutate(item.id)}>{item.email} keeps their technician access but can no longer archive complaints or change Settings.</RemoveAddress>
                      ))}
                  </li>
                ))}
              </ul>
            )}
      {canEdit && (
        <div className="mt-sm">
          <AddAddress id="supervisor-email" name="Add a supervisor" label="Email address (@sfdph.org)" problem={staffAddressProblem} save={async email => { await addSupervisor({ data: { email } }); await refresh(); }} saved="Supervisor added." />
        </div>
      )}
    </SettingsSection>
  );
}
