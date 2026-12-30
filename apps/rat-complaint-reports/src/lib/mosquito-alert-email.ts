import { APP_URL } from './app-id';
import { sfDateTime } from './activity-row';
import { formatFullDay } from './dates';
import { banner, emailButtons, emailPage, escapeEmail, html, infoGrid, levelPill, pill, placeCells, small, strong } from './email-layout';
import { spotInWords } from './email-map';
import type { PestDetails } from './pest-details';
import { sfDayOf } from './pestec-timing';
import { isTreatmentFailure } from './pesticide';

export type MosquitoAlert = {
  requestId: string;
  requestNumber: string;
  /** What the technician recorded. Left out when only the catch basin switch was used. */
  found?: Omit<PestDetails, 'otherPest' | 'cockroachLocation'>;
  /** Set when larvae or pupae keep coming back to this catch basin. */
  repeats?: string[];
  /** The corner or side of the street, such as "NW corner". */
  exactSpot?: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  /** The signed map picture for the pin, from emailMapImage. */
  mapImage?: string | null;
  dateObserved: string;
  observedAt?: string;
  appliedAt?: string;
  requesterName: string;
  photos: Array<{ url: string; filename: string }>;
};

/** The email staff get when a technician logs mosquitoes (design 3). The technician's notes stay in the app. `toStaffLists` is false when it goes to the fallback address. */
export function mosquitoAlertEmail(args: MosquitoAlert, toStaffLists: boolean): { subject: string; html: string } {
  const stages = args.found?.mosquitoLifeStage ?? [];
  const source = args.found?.standingWaterSource ?? '';
  // Phones with the older form send no life stage, only that a catch basin had larvae.
  const inBasin = !stages.length || source.includes('Catch basin');
  const waits = !stages.length || isTreatmentFailure(source, stages);
  const level = args.found?.mosquitoLevel ?? '';
  // Not "treated": that is Pestec's work, and a catch basin still needs a supervisor after we apply pesticide.
  const pesticide = args.found?.pesticide ?? '';
  const repeats = args.repeats ?? [];
  const found = new Intl.ListFormat('en-US').format(stages.length ? stages.map(stage => stage.toLowerCase()) : ['larvae']);
  const headline = `${found.charAt(0).toUpperCase()}${found.slice(1)} found${inBasin ? ' in a catch basin' : ''}`;
  const reportType = args.found?.mosquitoReportType ?? '';
  const backdated = reportType === 'Backdated report';
  const seen = sfDateTime(args.observedAt) || formatFullDay(args.dateObserved);
  const applied = sfDateTime(args.appliedAt);
  const where = [args.location.trim(), spotInWords(args.exactSpot)].filter(Boolean).join(', ');
  const subjectLocation = args.location.replace(/[\r\n]+/g, ' ').trim().slice(0, 48);
  // Amber only when someone has to act, or the catch basin is a repeat.
  const warnings = [
    waits && !pesticide ? 'Action needed: No pesticide was applied. A supervisor needs to review this report.' : '',
    ...repeats.map(line => `Repeat catch basin — ${spotInWords(line)}`),
  ].filter(Boolean);
  return {
    subject: `${inBasin ? 'Catch basin mosquito report' : 'Mosquito activity report'}${level ? ` (${level})` : ''} - ${subjectLocation}${pesticide ? ' - pesticide applied' : waits ? ' - action needed' : ''}`,
    html: emailPage({
      preview: `${headline}${seen ? ` on ${seen}` : ''}.${waits ? ' Waiting in Review for a supervisor.' : ''}`,
      title: `${repeats.length ? 'Repeat mosquito' : 'Mosquito'} activity${inBasin ? ' in a catch basin' : ''}${where ? ` at ${where}` : ''}`,
      subtitle: `${headline}. ${waits ? 'This report is waiting in Review for a supervisor.' : 'This report is for your information.'}`,
      banner: banner(html(warnings.map(line => `<strong>&#9888; ${escapeEmail(line)}</strong>`).join('<br>')), 'amber'),
      body: infoGrid([
        ...placeCells(args),
        ['Date Observed', html([seen && strong(seen), backdated && `${pill('Backdated Entry')}<br>${small(`Received ${formatFullDay(sfDayOf(new Date()))}`)}`].filter(Boolean).join('<br>'))],
        // One product on each line.
        ['Pesticide Applied', pesticide ? html([...pesticide.split('; ').map(strong), applied && small(`Applied ${applied}`)].filter(Boolean).join('<br>')) : 'None'],
        ['Life Stages Observed', html([strong(stages.length ? stages.join(', ') : 'Larvae'), levelPill(level)].filter(Boolean).join('<br>'))],
        source ? ['Standing Water In', source] : ['Standing Water', args.found?.mosquitoStandingWater ?? ''],
        ['Reported By', args.requesterName],
        ['Photos', args.photos.length ? `${args.photos.length} attached` : 'None'],
        ['Request Number', args.requestNumber],
      ])
        // Only supervisors can open Review, and technicians get this email too, so the report has its own button.
        + emailButtons([
          ...(waits ? [{ href: `${APP_URL}/review#treatment-failures`, label: 'Open Review' }] : []),
          // The PUR Log page doesn't list records from the older form.
          { href: `${APP_URL}/mosquito-reports${reportType ? `?report=${encodeURIComponent(args.requestId)}` : ''}`, label: reportType ? 'View this report' : 'Open PUR Log', look: waits ? 'quiet' : 'main' },
        ]),
      footer: ['For staff only.', toStaffLists ? 'You get this email because you are a supervisor, or on the Mosquito alerts or Technician emails list in Settings.' : ''],
    }),
  };
}
