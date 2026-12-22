import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { LogActivityForm } from '../../components/LogActivityForm';

export const Route = createFileRoute('/_app/log')({
  head: () => ({ meta: [{ title: 'Log rodent activity · Rat Complaint Reports' }] }),
  component: LogPage,
});

function LogPage() {
  const navigate = useNavigate();
  return <LogActivityForm onCancel={() => navigate({ to: '/map' })} onDone={() => navigate({ to: '/map' })} />;
}
