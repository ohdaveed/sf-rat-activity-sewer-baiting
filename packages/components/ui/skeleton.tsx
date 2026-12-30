import { cn } from '../lib/utils';

/** One gray block in place of something that is loading. Give it a height, and put it inside `Loading`. */
function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-primary/10', className)}
      {...props}
    />
  );
}

export { Skeleton };
