import type { ReactNode } from 'react';
import { tableHeadClass } from '@project/components/lib/choice-styles';
import { Badge } from '@project/components/ui/badge';
import { NativeSelect } from '@project/components/ui/native-select';
import { gpsText, type ActivityRow } from '../lib/activity-row';
import { formatDay } from '../lib/dates';
import { TREATMENT_POINTS, treatmentPointLabel, type TreatmentPoint } from '../lib/locations';
import { directionsFromHere } from '../lib/directions-from-here';
import { directionsUrl, googleMapsUrl } from '../lib/map-pins';
import { levelTone } from '../lib/status';

export type ActivityTableRow = ActivityRow & {
  id: string;
  technicianName: string;
  /** What was recorded about mosquitoes, cockroaches or another pest. Shown to staff only. */
  pestDetails?: readonly string[];
  /** Shown to staff only. */
  staffNote?: string;
  /** What Pestec would be missing here. Shown to staff only. */
  gaps?: string;
  tag?: string;
  /** What Pestec should treat at this pin. */
  treat?: string;
};

const treatText = (point = '') => (point === 'None' ? 'Nothing' : treatmentPointLabel(point) || 'Not chosen');

/** Lets a supervisor change what Pestec treats at a pin that hasn't been sent. */
export function TreatmentPointSelect({ label, value, onChange }: { label: string; value: string; onChange: (point: TreatmentPoint) => void }) {
  return (
    <NativeSelect aria-label={label} className="md:min-w-[9.5rem]" value={value} onChange={event => onChange(event.target.value as TreatmentPoint)}>
      <option value="" disabled>Choose…</option>
      {TREATMENT_POINTS.map(point => <option key={point} value={point}>{point === 'None' ? 'Nothing' : treatmentPointLabel(point)}</option>)}
    </NativeSelect>
  );
}

const PhoneLabel = ({ children }: { children: ReactNode }) => <span className="shrink-0 text-xs text-muted-foreground md:hidden">{children}</span>;

/** What was found, with the details under it. */
const activityLine = (row: ActivityTableRow) => (
  <>
    {row.activity}
    {row.pestDetails?.map(line => <span key={line} className="mt-1 block text-xs">{line}</span>)}
    {row.staffNote && <span className="mt-1 block whitespace-pre-line text-xs text-muted-foreground">Staff note: {row.staffNote}</span>}
    {row.gaps && <span className="mt-1 block w-fit rounded bg-warning px-1.5 text-xs font-medium text-warning-foreground">{row.gaps}</span>}
    {row.technicianName && <span className="mt-1 block text-xs text-muted-foreground">Logged by {row.technicianName}</span>}
  </>
);

/** Everything technicians logged for a request, one pin per row. On phones each pin is a block, so nothing is off screen. */
export function ActivityTable({ label, rows, include, treat, edits }: {
  label: string;
  rows: ActivityTableRow[];
  include?: (row: ActivityTableRow) => ReactNode;
  /** Replaces the Treat text, for rows where it can be changed. */
  treat?: (row: ActivityTableRow) => ReactNode;
  /** Puts the edit pencil beside what was found, and past edits under it. Shown to staff only. */
  edits?: (row: ActivityTableRow, line: ReactNode) => ReactNode;
}) {
  const cell = 'md:table-cell md:px-3 md:py-2.5';
  return (
    <div className="overflow-x-auto rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="region" aria-label={label} tabIndex={0}>
      <table className="block w-full text-left text-sm md:table">
        <thead className="hidden md:table-header-group">
          <tr className={tableHeadClass}>
            {include && <th scope="col" className="px-3 py-2 font-medium">Include</th>}
            {['Date', 'Activity', 'Severity', 'Treat', 'Address'].map(heading => <th key={heading} scope="col" className="px-3 py-2 font-medium">{heading}</th>)}
          </tr>
        </thead>
        <tbody className="block divide-y md:table-row-group">
          {rows.map(row => (
            <tr key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3 md:table-row md:align-top">
              {include && <td className="empty:hidden md:table-cell md:px-3 md:py-1 md:empty:table-cell">{include(row)}</td>}
              <td className={`whitespace-nowrap ${cell}`}><span className="font-medium md:block md:font-normal">{formatDay(row.date) || 'No date'}</span><span className="ml-3 md:ml-0 md:block md:text-xs md:text-muted-foreground">{row.time}</span></td>
              <td className={`order-1 min-w-0 basis-full ${cell}`}>
                {edits ? edits(row, activityLine(row)) : activityLine(row)}
              </td>
              <td className={`ml-auto ${cell}`}>{row.severity ? <Badge tone={levelTone(row.severity)}>{row.severity}</Badge> : <span className="text-muted-foreground">{row.pestDetails?.length ? 'No level' : 'Not recorded'}</span>}</td>
              <td className="order-1 flex basis-full items-center gap-2 md:table-cell md:px-3 md:py-1.5"><PhoneLabel>Treat</PhoneLabel>{treat?.(row) ?? <span className="inline-block py-1 font-medium md:font-normal">{treatText(row.treat)}</span>}</td>
              <td className={`order-2 min-w-0 basis-full ${cell}`}>
                {row.exactSpot && <span className="block font-medium">{row.exactSpot}</span>}
                {row.address}
                {row.latitude !== null && row.longitude !== null && <a href={googleMapsUrl(row.latitude, row.longitude)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 w-fit items-center whitespace-nowrap font-mono text-xs text-link underline underline-offset-2 md:mt-1 md:min-h-0">{gpsText(row)}</a>}
                {row.latitude !== null && row.longitude !== null && <a href={directionsUrl(row.latitude, row.longitude)} onClick={directionsFromHere} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${gpsText(row)}`} className="flex min-h-11 w-fit items-center whitespace-nowrap text-xs text-link underline underline-offset-2 md:mt-1 md:min-h-0">Get directions</a>}
                {row.tag && <span className="mt-1 block text-xs text-muted-foreground">{row.tag}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
