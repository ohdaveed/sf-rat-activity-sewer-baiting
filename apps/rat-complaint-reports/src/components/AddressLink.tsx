import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { cn } from '@project/components/lib/utils';

/** Pages an address can open. */
type RecordPage = '/locations/$id' | '/complaints/$id' | '/baiting-requests/$id';
/** `row` titles a card or a list row. `table` is the same, but one size smaller where the row is a table row. `inherit` takes the heading's own size. */
type Look = 'row' | 'table' | 'inherit';

const LOOKS: Record<Look, string> = {
  row: 'font-label text-label-lg font-semibold',
  table: 'font-label text-label-lg font-semibold lg:text-label-md',
  inherit: '',
};

/** How an address looks when it names a card or row, linked or not. */
export const addressTextClass = (look: Look = 'row') => cn('break-words', LOOKS[look]);

/** The look of an address that opens something. For a link that `AddressLink` can't make, or for the words inside a row that is one link. */
export const addressLinkClass = (look: Look = 'row') => cn(
  addressTextClass(look),
  'rounded text-link underline underline-offset-2 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
);
/** Grows the place to tap to 44px without moving the words. */
export const TAP_AREA = "relative inline-block before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-[''] lg:before:hidden";
/** The link covers the whole row, so the row needs `relative`. Anything else to tap in it needs `relative z-10`. */
const WHOLE_ROW = "after:absolute after:inset-0 after:content-[''] focus-visible:ring-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring";

/**
 * The address on a card or row. It is always the thing that opens the record, so IDs and numbers near it are plain text.
 * With nothing to open, it is plain text too.
 */
export function AddressLink({ to, recordId, look = 'row', wholeRow = false, newTab = false, also, className, children }: {
  to: RecordPage;
  recordId: string | null | undefined;
  look?: Look;
  wholeRow?: boolean;
  /** For a page with unsaved answers. */
  newTab?: boolean;
  /** What sets this record apart, such as its number. Two records can share an address, and a screen reader's list of links shows only the link's own words. */
  also?: string | null;
  className?: string;
  children: ReactNode;
}) {
  if (!recordId) return <span className={cn(addressTextClass(look), className)}>{children}</span>;
  return (
    <Link to={to} params={{ id: recordId }} {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={cn(addressLinkClass(look), wholeRow ? WHOLE_ROW : TAP_AREA, className)}>
      {children}{also && <span className="sr-only">, {also}</span>}{newTab && <span className="sr-only"> (opens in a new tab)</span>}
    </Link>
  );
}
