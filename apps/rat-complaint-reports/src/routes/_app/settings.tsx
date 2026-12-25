import { createFileRoute } from '@tanstack/react-router';
import { SettingsPanel } from '../../components/SettingsPanel';
import { getMyAccess, listPestecRecipients } from '../../lib/reports.functions';
import { getMyWorkPhone } from '../../lib/baiting.functions';
import { getEmailTestMode, listBaitProducts, listDphContacts, listSupervisors } from '../../lib/pestec-staff.functions';
import { getPestecMapLink } from '../../lib/pestec-map-link.functions';

export const Route = createFileRoute('/_app/settings')({
  head: () => ({ meta: [{ title: 'Settings · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context }) => {
    const access = await context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => null);
    const tasks: Array<Promise<unknown>> = [
      context.queryClient.query({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() }),
      context.queryClient.query({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode() }),
      context.queryClient.query({ queryKey: ['profile', 'work-phone'], queryFn: () => getMyWorkPhone() }),
      context.queryClient.query({ queryKey: ['emailRecipients', 'dph'], queryFn: () => listDphContacts() }),
      context.queryClient.query({ queryKey: ['pestecOptions', 'bait'], queryFn: () => listBaitProducts() }),
      context.queryClient.query({ queryKey: ['supervisors', 'list'], queryFn: () => listSupervisors() }),
    ];
    if (access?.isSupervisor) tasks.push(context.queryClient.query({ queryKey: ['pestec', 'map-link'], queryFn: () => getPestecMapLink() }));
    await Promise.all(tasks.map(task => task.catch(() => undefined)));
  },
  component: SettingsPanel,
});
