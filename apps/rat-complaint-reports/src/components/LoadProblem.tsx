import { Button } from '@project/components/ui/button';

export type ListQuery = { isPending: boolean; isLoadingError: boolean; refetch: () => unknown };

/** Shown in Settings instead of a list that didn't load, so it can't pass for an empty one. */
export function LoadProblem({ query }: { query: ListQuery }) {
  return (
    <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 font-body text-body-sm">
      <p className="text-destructive">Could not load this list.</p>
      <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={() => void query.refetch()}>Try again</Button>
    </div>
  );
}
