import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { MAP, useGoBack } from '../../components/BackLink';
import { LogActivityForm } from '../../components/LogActivityForm';

export const Route = createFileRoute('/_app/log')({
  head: () => ({ meta: [{ title: 'Log activity · SF Vector Activity and Treatment Tracker' }] }),
  component: LogPage,
});

function LogPage() {
  const navigate = useNavigate();
  const { goBack, label } = useGoBack('/log', MAP);
  return <LogActivityForm backLabel={label} onCancel={goBack} onDone={waiting => { if (!waiting) void navigate({ to: '/map', search: { view: 'pins' } }); }} />;
}
