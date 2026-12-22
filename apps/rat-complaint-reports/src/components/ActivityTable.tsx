import type { ReactNode } from 'react';
import { Badge } from '@project/components/ui/badge';
import { gpsText, type ActivityRow } from '../lib/activity-row';
import { formatDay } from '../lib/dates';
import { treatmentPointLabel } from '../lib/locations';
import { activityLevelBadgeClass, googleMapsUrl } from '../lib/map-pins';

export type ActivityTableRow = ActivityRow & {
  id: string;
  technicianName: string;
  /** Shown to staff only. */
  staffNote?: string;
  tag?: string;
  /** What Pestec should treat at this pin. */
  treat?: string;
};

const treatText = (point = '') => (point === 'None' ? 'Nothing' : treatmentPointLabel(point) || '-');

/** Everything technicians logged for a request, one pin per row. */
export function ActivityTable({ label, rows, include, treat }: {
  label: string;
  rows: ActivityTableRow[];
  include?: (row: ActivityTableRow) => ReactNode;
  /** Replaces the Treat text, for rows where it can be changed. */
  treat?: (row: ActivityTableRow) => ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b bg-muted text-xs text-muted-foreground">
          <tr>
            {include && <th scope="col" className="sticky left-0 bg-muted px-3 py-2 font-medium">Include</th>}
            {['Date', 'Time', 'Activity', 'Severity', 'Treat', 'GPS', 'Address', 'Logged by'].map(heading => <th key={heading} scope="col" className="px-3 py-2 font-medium">{heading}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map(row => (
            <tr key={row.id} className="align-top">
              {include && <td className="sticky left-0 bg-card px-3 py-1">{include(row)}</td>}
              <td className="whitespace-nowrap px-3 py-2.5">{formatDay(row.date) || '-'}</td>
              <td className="whitespace-nowrap px-3 py-2.5">{row.time || '-'}</td>
              <td className="min-w-[10rem] px-3 py-2.5">
                {row.activity}
                {row.staffNote && <span className="mt-1 block whitespace-pre-line text-xs text-muted-foreground">Staff note: {row.staffNote}</span>}
              </td>
              <td className="px-3 py-2.5">{row.severity ? <Badge className={activityLevelBadgeClass(row.severity)}>{row.severity}</Badge> : <span className="whitespace-nowrap text-muted-foreground">Not recorded</span>}</td>
              <td className="whitespace-nowrap px-3 py-1.5">{treat?.(row) ?? <span className="inline-block py-1">{treatText(row.treat)}</span>}</td>
              <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">
                {row.latitude !== null && row.longitude !== null
                  ? <a href={googleMapsUrl(row.latitude, row.longitude)} target="_blank" rel="noopener noreferrer" className="text-link underline underline-offset-2">{gpsText(row)}</a>
                  : '-'}
              </td>
              <td className="min-w-[10rem] px-3 py-2.5">
                {row.address}
                {row.tag && <span className="mt-1 block w-fit whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs">{row.tag}</span>}
              </td>
              <td className="px-3 py-2.5">{row.technicianName}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
