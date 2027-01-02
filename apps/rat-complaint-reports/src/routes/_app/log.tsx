import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { LogActivityForm } from '../../components/LogActivityForm';
import { locationChoicesQuery } from '../../components/LocationChoice';

export const Route = createFileRoute('/_app/log')({
  head: () => ({ meta: [{ title: 'Log activity · SF Rat Activity and Pesticide Tracker' }] }),
  loader: ({ context }) => context.queryClient.query(locationChoicesQuery).catch(() => undefined),
  component: LogPage,
});

function LogPage() {
  const navigate = useNavigate();
  return <div className="mx-auto w-full max-w-[1320px]"><LogActivityForm backLabel="Back to Pesticide and PUR" onCancel={() => void navigate({ to: '/mosquito-reports' })} onDone={() => undefined} /></div>;
}
