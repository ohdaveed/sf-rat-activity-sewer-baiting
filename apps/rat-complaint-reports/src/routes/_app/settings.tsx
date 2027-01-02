import { createFileRoute } from '@tanstack/react-router';
import { SettingsPanel } from '../../components/SettingsPanel';
import { getMyAccess } from '../../lib/reports.functions';
import { getMyWorkPhone } from '../../lib/baiting.functions';
import { getEmailTestMode, listDphContacts, listSupervisors } from '../../lib/pestec-staff.functions';

export const Route = createFileRoute('/_app/settings')({
  head: () => ({ meta: [{ title: 'Settings · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => null),
      context.queryClient.query({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['profile', 'work-phone'], queryFn: () => getMyWorkPhone() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['emailRecipients', 'dph'], queryFn: () => listDphContacts() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['supervisors', 'list'], queryFn: () => listSupervisors() }).catch(() => undefined),
    ]);
  },
  component: SettingsPanel,
});
