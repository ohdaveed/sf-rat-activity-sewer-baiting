import { createFileRoute } from '@tanstack/react-router';
import { SettingsPanel } from '../../components/SettingsPanel';

export const Route = createFileRoute('/_app/settings')({
  head: () => ({ meta: [{ title: 'Settings · Rat Complaint Reports' }] }),
  component: SettingsPanel,
});
