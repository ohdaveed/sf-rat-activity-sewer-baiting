import type { SewerBaitingRequestsRecordType } from 'zitejs/db';
import { parseCatchBasinNotes } from './baiting-logic';
import { formatFullDay } from './dates';
import { banner, emailButtons, emailPage, escapeEmail, fineNote, html, infoGrid, levelPill, mapLink, placeCard, placeCells, sectionHeading, small, strong, type EmailPlace, type Text } from './email-layout';
import { spotInWords } from './email-map';
import { groupByDate, treatmentPointLabel } from './locations';
import { PESTEC_RESPONSE_TARGET_DAYS } from './pestec-timing';
import { parseSignLevels, signLabels } from './sign-levels';

type EmailCells = Array<[string, Text]>;
type RequestSpot = EmailPlace & { date: string; time?: string; activity: string; severity: string; treat: string; address: string };
type RequestFields = Partial<SewerBaitingRequestsRecordType>;

const sfDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
const treatBy = () => sfDay(new Date(Date.now() + PESTEC_RESPONSE_TARGET_DAYS * 86_400_000).toISOString());

/** Every fact Pestec is told about a request. Nothing about complaints belongs in here. */
export function requestRows(request: RequestFields, { requestNumber, treat, location, supporting, mapImage }: {
  requestNumber: string; treat: string; location: { locationId: string; nearbyAddresses: string[] } | null | undefined; supporting: string;
  /** The signed map picture for the request's pin, from emailMapImage. */
  mapImage?: string | null;
}): { found: EmailCells; about: EmailCells } {
  const catchBasin = parseCatchBasinNotes(request.otherActivity);
  const severity = request.activityLevel ?? '';
  const seen = [(request.pestsObserved ?? []).join(', '), signLabels(request.observedRodentActivity ?? [], parseSignLevels(request.signLevels)).join(', ')].filter(Boolean).join(' · ');
  const found: EmailCells = [
    ['What’s Different This Time', request.whatSDifferent ?? ''],
    ['Pests & Signs Observed', html([seen && strong(seen), levelPill(severity, 'severity')].filter(Boolean).join('<br>'))],
    ['Date Observed', formatFullDay(request.dateActivityObserved)],
    ['Supporting Activity', supporting],
    ['Catch Basin Observations', catchBasin.cockroachesInCatchBasin ? 'Cockroaches in catch basin' : ''],
    ['Tree Wells With Activity', String(request.treeWellsWithActivity ?? '')],
    ['Catch Basins With Activity', String(request.catchBasinsWithActivity ?? '')],
    ['Food or Garbage Sources', request.foodAndGarbageSources ?? ''],
    ['Harborage Sites', request.harborageSitesObserved ?? ''],
    ['Other Activity', catchBasin.otherActivityNote],
    ['Additional Information', request.additionalInformation ?? ''],
  ];
  // Every fact Pestec is sent is said once, with its own label.
  const about: EmailCells = [
    ...placeCells({ ...request, location: request.locationOfSewer, mapImage }),
    ['Request Number', requestNumber],
    // Filled in by baitingRequestEmail, which knows who sends it.
    ['Requested By', ''],
    ['Apply Pesticide At', treat],
    ['Photos', request.photosOrMaps?.length ? `${request.photosOrMaps.length} attached` : 'None'],
    ['Location ID', location?.locationId ?? ''],
    ['Nearby Addresses', location?.nearbyAddresses.join('; ') ?? ''],
  ];
  return { found, about };
}

/** Each place with activity on its own card, newest first, always with the same labels in the same order. */
export function activityCards(spots: RequestSpot[]) {
  if (!spots.length) return '';
  const ordered = groupByDate(spots).flatMap(({ rows }) => rows);
  return `${sectionHeading(`Activity at this location (${spots.length})`)}${ordered.map((spot, index) => {
    const nothing = spot.treat === 'None' ? 'Nothing to treat' : spot.treat === 'Sent before' ? 'Sent before' : '';
    return placeCard({
      eyebrow: `Place ${index + 1} of ${spots.length} · ${nothing || 'Treat'}`,
      title: [nothing ? 'Activity' : treatmentPointLabel(spot.treat), spotInWords(spot.exactSpot)].filter(Boolean).join(' — '),
      rows: [
        ['Address', spot.address],
        ['Activity', spot.activity],
        ['Severity', spot.severity],
        ['Observed', [formatFullDay(spot.date), spot.time ?? ''].filter(Boolean).join(', ')],
        ['', html(mapLink(spot, 'Open spot in Google Maps'))],
      ],
    });
  }).join('')}`;
}

export type BaitingRequestEmail = {
  isUpdate: boolean;
  requestNumber: string;
  /** The address, or '' when none was recorded. */
  place: string;
  /** Already written out, such as "Dec 22, 2026". */
  dateObserved: string;
  treat: string;
  link: { url: string; expiresAt: string } | null | undefined;
  about: EmailCells;
  found: EmailCells;
  hasActivity: boolean;
  /** From `activityCards`. */
  activity: string;
  requester: { name: string; email?: string; workPhone: string };
};

/** The email that asks Pestec to treat one location. */
export function baitingRequestEmail(item: BaitingRequestEmail): { subject: string; html: string } {
  const title = item.isUpdate ? 'Updated sewer baiting request' : 'Sewer baiting request';
  const address = item.place || 'New report';
  const { name, email, workPhone } = item.requester;
  const requestedBy = html([name && strong(name), [email, workPhone].filter(Boolean).map(value => small(value!)).join(' · ')].filter(Boolean).join('<br>'));
  // A source placed on the map has no activity cards, so there is no Treat line to point to.
  const askToTreat = item.treat && !item.hasActivity
    ? 'We found rodent activity nearby. Please treat the location described below.'
    : item.treat
    ? 'We found rodent activity at the locations below. Please apply pesticide at each burrow, catch basin or PG&E vault listed next to “Treat” below.'
    : 'We found rodent activity during a field investigation.';
  const due = item.link ? treatBy() : '';
  const ask = [
    due ? `<strong>Treat within ${PESTEC_RESPONSE_TARGET_DAYS} days — due by ${escapeEmail(due)}.</strong>` : '',
    item.treat ? `Apply pesticide at ${strong(item.treat)}${item.place ? ` (${escapeEmail(item.place)})` : ''}.` : '',
  ].filter(Boolean).join(' ');
  const updated = item.isUpdate ? '<strong>We have updated this request.</strong> Please use the details below in place of the earlier email.' : '';
  return {
    subject: `${title} - ${address}`,
    html: emailPage({
      preview: `${due ? `Please treat by ${due}. ` : ''}${address}.`,
      title,
      subtitle: `${askToTreat}${due ? ` Please confirm receipt and treat by ${due}.` : ''}`,
      banner: banner(html([updated, ask].filter(Boolean).join('<br>')), item.isUpdate ? 'amber' : 'blue'),
      body: (item.link ? pestecActions(item.link.url, item.link.expiresAt) : '')
        + infoGrid(item.about.map(([label, value]): [string, Text] => [label, label === 'Requested By' ? requestedBy : value]))
        + sectionHeading('What we found') + infoGrid(item.found)
        + item.activity,
      footer: [
        [`Request ${item.requestNumber}`, item.dateObserved && `Observed ${item.dateObserved}`].filter(Boolean).join(' | '),
        'Questions? Reply to this email.',
      ],
    }),
  };
}

function pestecActions(url: string, expiresAt: string) {
  return emailButtons([{ href: url, label: 'Report treatment results' }, { href: `${url}&confirm=1`, label: 'Confirm receipt', look: 'quiet' }])
    + fineNote(html(`Please confirm receipt so we know you have this request. After you treat, use <strong>Report treatment results</strong> to tell us the bait used, any obstructions and any mosquito activity. Use it for every visit, including pulse baiting. Both buttons work until ${escapeEmail(sfDay(expiresAt))} and only for this request. No sign-in is needed.`));
}
