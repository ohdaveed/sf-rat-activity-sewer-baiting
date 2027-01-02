import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { Loading } from '@project/components/ui/loading';
import { Skeleton } from '@project/components/ui/skeleton';
import { addDphContact, listDphContacts, removeDphContact } from '../lib/pestec-staff.functions';
import type { DphContactType } from '../lib/pestec-staff.server';
import { staffAddressProblem } from '../lib/address-problems';
import type { DphContact } from '../lib/reports.types';
import type { EmailListId } from '../lib/settings-sections';
import { AddAddress, RemoveAddress } from './AddressForms';
import { LoadProblem, type ListQuery } from './LoadProblem';
import { RichTooltip } from './RichTooltip';
import { SettingsSection } from './SettingsSection';

const contactsKey = ['emailRecipients', 'dph'] as const;

/** Every list of addresses the app emails, one row each. */
export function EmailLists({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const contacts = useQuery({ queryKey: contactsKey, queryFn: () => listDphContacts(), staleTime: 30_000 });
  const removeContact = useMutation({
    mutationFn: (id: string) => removeDphContact({ data: { id } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: contactsKey }); toast.success('Address removed.'); },
    onError: err => toast.error(err instanceof Error ? err.message : 'Could not remove the address.'),
  });
  const on = (type: DphContactType): DphContact[] => (contacts.data ?? []).filter((item: DphContact) => item.type === type);
  const saveContact = (type: DphContactType) => async (email: string) => {
    await addDphContact({ data: { type, email } });
    await queryClient.invalidateQueries({ queryKey: contactsKey });
  };
  const replies = on('Pestec replies')[0];
  const contactRow = (item: DphContact) => (
    <Address key={item.id} email={item.email}>
      {canEdit && <RemoveAddress email={item.email} what="address" pending={removeContact.isPending} onRemove={() => removeContact.mutate(item.id)}>{item.email} will no longer be on the {item.type} list.</RemoveAddress>}
    </Address>
  );
  const addContact = (type: DphContactType, id: EmailListId) => canEdit && (
    <AddAddress id={`${id}-email`} name={`Add to ${type}`} label="Email address (@sfdph.org)" problem={staffAddressProblem} save={saveContact(type)} saved="Address saved." />
  );

  return (
    <SettingsSection id="emails" icon={<Mail />} title="Who gets which email">
      <div className="divide-y border-y border-border">
        <EmailList
          id="pestec-replies"
          // Stored as "Pestec replies", and email test mode reads it by that name.
          title="Test address"
          description="One address. While email test mode is on, every email goes here."
          query={contacts}
          empty="No address yet. While test mode is on, emails go to the Mailtrap test inbox."
          // Until the list has loaded, the saved address isn't known, and a new one would replace it without anyone being asked.
          add={canEdit && Boolean(contacts.data) && (
            <AddAddress id="pestec-replies-email" name={replies ? 'Change the test address' : 'Add a test address'} label="Email address (@sfdph.org)" problem={staffAddressProblem} save={saveContact('Pestec replies')} saved="Address saved." replaces={replies?.email} />
          )}
        >
          {on('Pestec replies').map(item => <Address key={item.id} email={item.email} />)}
        </EmailList>
        <EmailList
          id="mosquito-alerts"
          title="Mosquito alerts"
          description="Told when a technician reports mosquitoes."
          more="The alert has the location and photos, and no complaint details. The Technician emails list and every supervisor get it too."
          query={contacts}
          empty="No address yet. Alerts go only to supervisors and the Technician emails list."
          add={addContact('Mosquito alerts', 'mosquito-alerts')}
        >
          {on('Mosquito alerts').map(contactRow)}
        </EmailList>
        <EmailList
          id="technician-emails"
          title="Technician emails"
          description="Told when mosquitoes are found."
          query={contacts}
          empty="No address yet. Only supervisors and the Mosquito alerts list are told."
          add={addContact('Technician emails', 'technician-emails')}
        >
          {on('Technician emails').map(contactRow)}
        </EmailList>
      </div>
    </SettingsSection>
  );
}

/** One list: what it is for, who is on it, and the button to add someone. */
function EmailList({ id, title, description, more, query, empty, warning, add, children }: {
  id: EmailListId;
  title: string;
  description: string;
  /** Who else gets the same email. */
  more?: string;
  query: ListQuery;
  empty: string;
  warning?: ReactNode;
  add: ReactNode;
  children: ReactNode[];
}) {
  return (
    <article id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 py-lg">
      <div className="flex items-center gap-xs">
        <h3 id={`${id}-title`} className="font-label text-label-lg font-semibold">{title}</h3>
        {more && <RichTooltip title="Who else gets it" description={more} label={`Who else gets ${title}`} />}
      </div>
      <p className="font-body text-body-sm text-muted-foreground">{description}</p>
      {query.isPending ? <Loading label={`Loading ${title}`} className="mt-sm"><Skeleton className="h-11" /></Loading>
        : query.isLoadingError ? <LoadProblem query={query} />
          : children.length ? <ul className="mt-sm">{children}</ul>
            : <p className="mt-sm font-body text-body-sm">{empty}</p>}
      {warning && <p className="mt-xs font-body text-body-sm font-medium text-accent-foreground">{warning}</p>}
      {add && <div className="mt-sm">{add}</div>}
    </article>
  );
}

function Address({ email, badge, children }: { email: string; badge?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex min-h-tap items-center gap-sm">
      <span className="min-w-0 flex-1 break-all font-body text-body-sm font-medium">{email}</span>
      {badge}
      {children}
    </li>
  );
}
