import type { SewerBaitingRequestsRecordType } from 'zitejs/db';
import { parseCatchBasinNotes } from './baiting-logic';
import { formatFullDay } from './dates';
import { emailButton, emailClosing, emailPage, escapeEmail, factRows, itemCard, keyPanel, paragraph, placeFacts, sectionTitle, type Html } from './email-layout';
import { groupByDate, treatmentPointLabel } from './locations';
import { PESTEC_RESPONSE_TARGET_DAYS } from './pestec-timing';
import { parseSignLevels, signLabels } from './sign-levels';

type EmailRows = Array<[string, string | Html]>;
type RequestSpot = { date: string; time?: string; activity: string; severity: string; treat: string; place: EmailRows };
type RequestFields = Partial<SewerBaitingRequestsRecordType>;

const sfDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
const treatBy = () => sfDay(new Date(Date.now() + PESTEC_RESPONSE_TARGET_DAYS * 86_400_000).toISOString());

/** Every fact Pestec is told about a request. Nothing about complaints belongs in here. */
export function requestRows(request: RequestFields, { requestNumber, treat, hasLink, location, supporting }: {
  requestNumber: string; treat: string; hasLink: boolean; location: { locationId: string; nearbyAddresses: string[] } | null | undefined; supporting: string;
}): { found: Array<[string, string]>; about: EmailRows } {
  const catchBasin = parseCatchBasinNotes(request.otherActivity);
  const found: Array<[string, string]> = [
    ['Pests observed', (request.pestsObserved ?? []).join(', ')],
    ['Signs observed', signLabels(request.observedRodentActivity ?? [], parseSignLevels(request.signLevels)).join(', ')],
    ['Severity', request.activityLevel ?? ''],
    ['Date observed', formatFullDay(request.dateActivityObserved)],
    ['Supporting activity', supporting],
    ['Catch basin observations', catchBasin.cockroachesInCatchBasin ? 'Cockroaches in catch basin' : ''],
    ['Tree wells with activity', String(request.treeWellsWithActivity ?? '')],
    ['Catch basins with activity', String(request.catchBasinsWithActivity ?? '')],
    ['Food or garbage sources', request.foodAndGarbageSources ?? ''],
    ['Harborage sites', request.harborageSitesObserved ?? ''],
    ['Other activity', catchBasin.otherActivityNote],
    ['Additional information', request.additionalInformation ?? ''],
  ];
  // Everything Pestec is sent is written here in full, even what the panel above also shows, so it can be copied or read by a program.
  const about: EmailRows = [
    ['Request number', requestNumber],
    ['Treat by', hasLink ? treatBy() : ''],
    ['Apply pesticide at', treat],
    ['Location ID', location?.locationId ?? ''],
    ...placeFacts({ ...request, location: request.locationOfSewer }),
    ['Nearby addresses', location?.nearbyAddresses.join('; ') ?? ''],
    ['Photos', request.photosOrMaps?.length ? `${request.photosOrMaps.length} attached` : 'None'],
  ];
  return { found, about };
}

/** Each place with activity on its own card, newest first, always with the same labels in the same order. */
export function activityCards(spots: RequestSpot[]) {
  if (!spots.length) return '';
  const ordered = groupByDate(spots).flatMap(({ rows }) => rows);
  return `${sectionTitle(`Activity at this location (${spots.length})`)}${ordered.map((spot, index) => itemCard({
    title: `Place ${index + 1} of ${spots.length}`,
    level: 3,
    rows: [
      ['Treat', spot.treat === 'None' ? 'Nothing to treat' : treatmentPointLabel(spot.treat)],
      ...spot.place,
      ['Activity', spot.activity],
      ['Severity', spot.severity],
      ['Date observed', formatFullDay(spot.date)],
      ['Time', spot.time ?? ''],
    ],
  })).join('')}`;
}

export type BaitingRequestEmail = {
  isUpdate: boolean;
  requestNumber: string;
  /** The address in the subject. */
  address: string;
  treat: string;
  link: { url: string; expiresAt: string } | null | undefined;
  place: Html;
  about: EmailRows;
  found: Array<[string, string]>;
  hasActivity: boolean;
  /** From `activityCards`. */
  activity: string;
  requestedBy: string;
};

/** The email that asks Pestec to treat one location. */
export function baitingRequestEmail(item: BaitingRequestEmail): { subject: string; html: string } {
  const title = item.isUpdate ? 'Updated sewer baiting request' : 'Sewer baiting request';
  // A source placed on the map has no activity cards, so there is no Treat line to point to.
  const askToTreat = item.treat && !item.hasActivity
    ? 'We found rodent activity nearby. Please treat the place described below.'
    : item.treat
    ? 'We found rodent activity at the places below. Please apply pesticide at each burrow, catch basin or PG&E vault listed next to “Treat” below.'
    : 'We found rodent activity during a field investigation.';
  const html = emailPage({
    preview: `${item.link ? `Please treat by ${treatBy()}. ` : ''}${item.address}.`,
    title,
    body: paragraph('Hello Pestec team,')
      + (item.isUpdate ? paragraph('We have updated this request. Please use the details below in place of the earlier email.') : '')
      + paragraph(askToTreat)
      + keyPanel({
        label: item.link ? `Please treat within ${PESTEC_RESPONSE_TARGET_DAYS} days` : 'Request number',
        headline: item.link ? `By ${treatBy()}` : item.requestNumber,
        lines: [item.treat && `Apply pesticide at: ${item.treat}`, item.place],
      })
      + (item.link ? pestecActions(item.link.url, item.link.expiresAt) : '')
      + sectionTitle('Request details') + factRows([...item.about, ['Requested by', item.requestedBy]])
      + sectionTitle('What we found') + factRows(item.found)
      + item.activity
      + emailClosing('Thank you. If you have questions, reply to this email.', 'signed'),
  });
  return { subject: `${title} - ${item.address}`, html };
}

function pestecActions(url: string, expiresAt: string) {
  const step = (html: string) => `<p style="margin:0 0 6px;font-size:16px;line-height:24px;">${html}</p>`;
  return step('<strong>1. Please confirm receipt</strong> so we know you have this request.')
    + emailButton(`${url}&confirm=1`, 'Confirm receipt', 'quiet')
    + step('<strong>2. After you treat</strong>, please report the bait used, any obstructions and any mosquito activity. Please use the same button for every visit, including pulse baiting.')
    + emailButton(url, 'Report treatment results')
    + `<p style="margin:0;font-size:14px;line-height:20px;">Both buttons work until ${escapeEmail(sfDay(expiresAt))} and only for this request. No sign-in is needed.</p>`;
}
