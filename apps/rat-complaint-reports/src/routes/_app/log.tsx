import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { MAP, useGoBack } from '../../components/BackLink';
import { LogActivityForm } from '../../components/LogActivityForm';
import { locationChoicesQuery } from '../../components/LocationChoice';

export const Route = createFileRoute('/_app/log')({
  head: () => ({ meta: [{ title: 'Log activity · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context }) => context.queryClient.query(locationChoicesQuery).catch(() => undefined),
  component: LogPage,
});

function LogPage() {
  const navigate = useNavigate();
  const { goBack, label } = useGoBack('/log', MAP);
  return <LogActivityForm backLabel={label} onCancel={goBack} onDone={waiting => { if (!waiting) void navigate({ to: '/map', search: { view: 'pins' } }); }} />;
}
