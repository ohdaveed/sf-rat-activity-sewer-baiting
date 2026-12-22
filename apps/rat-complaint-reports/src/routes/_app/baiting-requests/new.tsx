import { createFileRoute, redirect } from '@tanstack/react-router';

/** Old bookmark: every request now starts from logged activity. */
export const Route = createFileRoute('/_app/baiting-requests/new')({
  beforeLoad: () => { throw redirect({ to: '/review' }); },
});
