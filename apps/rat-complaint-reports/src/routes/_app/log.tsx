import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { LogActivityForm } from '../../components/LogActivityForm';

export const Route = createFileRoute('/_app/log')({
  head: () => ({ meta: [{ title: 'Log activity · SF Vector Activity and Treatment Tracker' }] }),
  component: LogPage,
});

function LogPage() {
  const navigate = useNavigate();
  return <LogActivityForm onCancel={() => navigate({ to: '/map' })} onDone={() => navigate({ to: '/map' })} />;
}
