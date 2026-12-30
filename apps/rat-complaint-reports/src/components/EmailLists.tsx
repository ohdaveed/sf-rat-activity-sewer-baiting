import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Disclosure } from '@project/components/ui/disclosure';
import { Loading } from '@project/components/ui/loading';
import { Skeleton } from '@project/components/ui/skeleton';
import { addDphContact, listDphContacts, removeDphContact } from '../lib/pestec-staff.functions';
import type { DphContactType } from '../lib/pestec-staff.server';
import { DEMO_INBOX_DOMAIN, isAllowedPestecRecipient, isTestRecipient, PESTEC_DOMAIN, RECIPIENT_RULE, STAFF_DOMAIN } from '../lib/pestec-recipients';
import { addPestecRecipient, listPestecRecipients, removePestecRecipient } from '../lib/reports.functions';
import type { DphContact, PestecRecipient } from '../lib/reports.types';
import type { EmailListId } from '../lib/settings-sections';
import { AddAddress, RemoveAddress, staffAddressProblem } from './AddressForms';
import { LoadProblem, type ListQuery } from './LoadProblem';
import { RichTooltip } from './RichTooltip';
import { SettingsSection } from './SettingsSection';

const recipientsKey = ['pestec', 'recipients'] as const;
const contactsKey = ['emailRecipients', 'dph'] as const;
const recipientProblem = (email: string) => (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? 'Enter a valid email address.' : isAllowedPestecRecipient(email) ? '' : RECIPIENT_RULE);

/** Every list of addresses the app emails, one row each. */
export function EmailLists({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: recipientsKey, queryFn: () => listPestecRecipients(), staleTime: 30_000 });
  const contacts = useQuery({ queryKey: contactsKey, queryFn: () => listDphContacts(), staleTime: 30_000 });
  const removeRecipient = useMutation({
    mutationFn: (id: string) => removePestecRecipient({ data: { id } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: recipientsKey }); toast.success('Recipient removed.'); },
    onError: err => toast.error(err instanceof Error ? err.message : 'Could not remove the recipient.'),
  });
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
  const testing = (recipients.data ?? []).some((item: PestecRecipient) => isTestRecipient(item.email));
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
          id="pestec-recipients"
          title="Pestec recipients"
          description="Get each baiting request when a supervisor sends it."
          query={recipients}
          empty="No address yet. Baiting requests stay “Not sent” until you add one."
          warning={testing && 'While a test address is listed, requests go only to test addresses, never to Pestec.'}
          add={canEdit && (
            <AddAddress
              id="pestec-recipients-email"
              name="Add to Pestec recipients"
              label={`Email address (@${PESTEC_DOMAIN})`}
              hint={`For testing, use an @${STAFF_DOMAIN} or @${DEMO_INBOX_DOMAIN} address. While one is listed, nothing goes to Pestec.`}
              problem={recipientProblem}
              save={async email => { await addPestecRecipient({ data: { email } }); await queryClient.invalidateQueries({ queryKey: recipientsKey }); }}
              saved="Pestec recipient saved."
            />
          )}
        >
          {(recipients.data ?? []).map((item: PestecRecipient) => (
            <Address key={item.id} email={item.email} badge={isTestRecipient(item.email) && <Badge tone="test" className="shrink-0">Test address</Badge>}>
              {canEdit && <RemoveAddress email={item.email} what="recipient" pending={removeRecipient.isPending} onRemove={() => removeRecipient.mutate(item.id)}>New baiting requests will no longer be sent to {item.email}.</RemoveAddress>}
            </Address>
          ))}
        </EmailList>
        <EmailList
          id="pestec-replies"
          title="Pestec replies"
          description="One address. Gets Pestec’s replies and a copy of every treatment report."
          more="The supervisor who sent the request, the technicians who logged the activity and the Technician emails list get each treatment report too."
          query={contacts}
          empty="No address yet. Replies go to david.arrizon@sfdph.org until one is added."
          // Until the list has loaded, the saved address isn't known, and a new one would replace it without anyone being asked.
          add={canEdit && Boolean(contacts.data) && (
            <AddAddress id="pestec-replies-email" name={replies ? 'Change the Pestec replies address' : 'Add to Pestec replies'} label="Email address (@sfdph.org)" problem={staffAddressProblem} save={saveContact('Pestec replies')} saved="Address saved." replaces={replies?.email} />
          )}
        >
          {on('Pestec replies').map(item => <Address key={item.id} email={item.email} />)}
        </EmailList>
        <EmailList
          id="mosquito-alerts"
          title="Mosquito alerts"
          description="Told when a technician or Pestec reports mosquitoes."
          more="The alert has the location and photos, and no complaint details. The Technician emails list gets it too, and so does the supervisor who sent the request, or every supervisor when a technician reports it."
          query={contacts}
          empty="No address yet. Alerts go only to supervisors and the Technician emails list."
          add={addContact('Mosquito alerts', 'mosquito-alerts')}
        >
          {on('Mosquito alerts').map(contactRow)}
        </EmailList>
        <EmailList
          id="technician-emails"
          title="Technician emails"
          description="Told when a request goes to Pestec, when Pestec confirms it or reports treatment, and when mosquitoes are found."
          query={contacts}
          empty="No address yet. Only supervisors, and technicians who logged the activity, are told."
          add={addContact('Technician emails', 'technician-emails')}
        >
          {on('Technician emails').map(contactRow)}
        </EmailList>
      </div>
      <Disclosure look="plain" className="mt-md" bodyClassName="max-w-prose font-body text-body-sm text-muted-foreground" label="How delivery works">
        Technicians log activity, and nothing is emailed to Pestec until a supervisor sends a baiting request. The email has the activity details, up to 3 photos and a “Report treatment results” button. Pestec uses that button to send back bait, obstruction and mosquito details for that one request. It does not include complainant identity or contact details. A supervisor can send a request that was saved before an address was added from the request’s own page.
      </Disclosure>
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
