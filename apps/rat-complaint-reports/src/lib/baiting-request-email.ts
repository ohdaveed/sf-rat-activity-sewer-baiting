import type { SewerBaitingRequestsRecordType } from 'zitejs/db';
import { parseCatchBasinNotes } from './baiting-logic';
import { formatFullDay } from './dates';
import { actionBlock, banner, emailPage, escapeEmail, factList, html, levelPill, mapLink, noteBox, paragraph, photoGallery, placeBlock, placeCards, ruledHeading, small, strong, type EmailPhoto, type EmailPlace, type Text } from './email-layout';
import { emailPhotos } from './email-photos';
import { spotInWords } from './email-map';
import { groupByDate, needsTreatment, treatmentPointLabel } from './locations';
import { officeContact } from './office-contact';
import { addDays, PESTEC_RESPONSE_TARGET_DAYS, sfDayOf } from './pestec-timing';
import { parseSignLevels, signLabels } from './sign-levels';

type EmailCells = Array<[string, Text]>;
type RequestFields = Partial<SewerBaitingRequestsRecordType>;
/** One place in the email. `treat` is the treatment point, 'None', 'Sent before', or '' when nobody recorded it. */
export type RequestSpot = Pick<EmailPlace, 'exactSpot' | 'latitude' | 'longitude'> & {
  date: string; time?: string; pests: readonly string[]; signs: readonly string[]; severity: string; treat: string;
  /** '' when it is the request's own address, which the title already says. */
  address: string;
};

const sfDay = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
/** The day Pestec should finish a request sent today. */
export const treatBy = () => formatFullDay(addDays(sfDayOf(new Date()), PESTEC_RESPONSE_TARGET_DAYS));
/** "Rats: droppings, rub marks (high)". */
const seenText = (pests: readonly string[], signs: readonly string[]) =>
  (pests.length && signs.length ? `${pests.join(', ')}: ${signs.join(', ').toLowerCase()}` : [...pests, ...signs].join(', '));

/** Every fact Pestec is told about a request, apart from its list of places. Nothing about complaints belongs in here. */
export function requestRows(request: RequestFields, { requestNumber, location, supporting, mapImage, spots }: {
  requestNumber: string; location: { locationId: string; nearbyAddresses: string[] } | null | undefined; supporting: string;
  /** The signed map picture for the request's pin, from emailMapImage. */
  mapImage?: string | null;
  spots: readonly RequestSpot[];
}): { where: EmailPlace; found: EmailCells; details: EmailCells; photos: EmailPhoto[]; fileCount: number } {
  const catchBasin = parseCatchBasinNotes(request.otherActivity);
  const seen = seenText(request.pestsObserved ?? [], signLabels(request.observedRodentActivity ?? [], parseSignLevels(request.signLevels)));
  // Each place says its own severity and corner, so these are only said here when no place does.
  const severity = spots.some(spot => spot.severity) ? '' : levelPill(request.activityLevel, 'severity');
  const corner = spotInWords(request.exactSpot);
  const cornerListed = spots.some(spot => spotInWords(spot.exactSpot) === corner);
  return {
    where: { location: request.locationOfSewer, crossStreet: request.crossStreet, zipCode: request.zipCode, exactSpot: cornerListed ? '' : request.exactSpot, latitude: request.latitude, longitude: request.longitude, mapImage },
    found: [
      ['Pests and signs', html([seen && strong(seen), severity].filter(Boolean).join('<br>'))],
      ['Date observed', formatFullDay(request.dateActivityObserved)],
      ['Supporting activity', supporting],
      ['Catch basin observations', catchBasin.cockroachesInCatchBasin ? 'Cockroaches in catch basin' : ''],
      ['Tree wells with activity', String(request.treeWellsWithActivity ?? '')],
      ['Catch basins with activity', String(request.catchBasinsWithActivity ?? '')],
      ['Food or garbage sources', request.foodAndGarbageSources ?? ''],
      ['Harborage sites', request.harborageSitesObserved ?? ''],
      ['Other activity', catchBasin.otherActivityNote],
      ['Additional information', request.additionalInformation ?? ''],
    ],
    details: [
      ['Request number', requestNumber],
      // Filled in by baitingRequestEmail, which knows who sends it.
      ['Requested by', ''],
      ['Location ID', location?.locationId ?? ''],
      ['Nearby addresses', location?.nearbyAddresses.join('; ') ?? ''],
    ],
    // The email shows the ones a mail app can draw. Every file is attached as well.
    photos: emailPhotos(request.photosOrMaps ?? []),
    fileCount: request.photosOrMaps?.length ?? 0,
  };
}

/** The places to treat, then the ones Pestec should leave alone, numbered straight through. Newest first in each list. */
function placeLists(spots: readonly RequestSpot[]): string {
  const pick = (keep: (treat: string) => boolean) => groupByDate(spots.filter(spot => keep(spot.treat))).flatMap(({ rows }) => rows);
  const treat = pick(needsTreatment);
  let number = 0;
  const list = (heading: string, rows: readonly RequestSpot[]) => placeCards(heading, rows.map(spot => {
    number += 1;
    const corner = spotInWords(spot.exactSpot);
    return {
      title: [`${number}. ${needsTreatment(spot.treat) ? treatmentPointLabel(spot.treat) : 'Activity'}`, corner].filter(Boolean).join(', '),
      lines: [spot.address],
      found: `${seenText(spot.pests, spot.signs) || 'Rodent activity nearby'}.`,
      severity: spot.severity,
      // One line, with the time zone, so nobody has to guess whose clock it is.
      observed: spot.date ? [[formatFullDay(spot.date), spot.time && `${spot.time} PT`].filter(Boolean).join(', ')] : ['Date not recorded'],
      map: html(mapLink(spot, 'Open map', `Open map for location ${number}${corner ? `, ${corner}` : ''}`) || 'No pin recorded'),
    };
  }));
  const others: Array<[string, string, RequestSpot[]]> = [
    ['Nothing to treat', 'For your information only. No treatment is needed here.', pick(point => point === 'None')],
    ['Sent before', 'This activity was on an earlier request. It is not part of this one.', pick(point => point === 'Sent before')],
    ['Activity', 'We found activity here.', pick(point => point !== 'None' && point !== 'Sent before' && !needsTreatment(point))],
  ];
  return (treat.length ? ruledHeading(`Where to treat (${treat.length})`, false) + list('Treat', treat) : '')
    + others.map(([heading, note, rows]) => (rows.length ? paragraph(note) + list(heading, rows) : '')).join('');
}

export type BaitingRequestEmail = {
  isUpdate: boolean;
  /** The address and ZIP, or '' when none was recorded. */
  address: string;
  /** Such as "1 burrow, 2 catch basins", or '' when there is nothing to count. */
  treat: string;
  /** What to do for an area request, which has no list of places. */
  instruction: string;
  /** Why Pestec is asked again. '' on a first request. */
  different: string;
  link: { url: string; expiresAt: string } | null | undefined;
  /** These three come from `requestRows`. */
  where: EmailPlace;
  found: EmailCells;
  details: EmailCells;
  /** The photos to show as small pictures, and how many files are attached in all. Both come from `requestRows`. */
  photos: readonly EmailPhoto[];
  fileCount: number;
  spots: readonly RequestSpot[];
  /** False when the only place is one a supervisor put on the map. */
  hasActivity: boolean;
  requester: { name: string; email?: string; workPhone: string };
};

/** What the request is called in its subject and title. A repeat says so, so nobody takes it for a copy of the first one. */
export function requestTitle(isUpdate: boolean, different: string) {
  const name = `${isUpdate ? 'updated ' : ''}${different ? 'repeat ' : ''}baiting request`;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The email that asks Pestec to treat one location. */
export function baitingRequestEmail(item: BaitingRequestEmail): { subject: string; html: string } {
  // "Baiting request", not "Sewer baiting request": a request can be for a tree well burrow alone (David, Dec 25, 2026).
  const title = requestTitle(item.isUpdate, item.different);
  const { name, email, workPhone } = item.requester;
  const requestedBy = html([name && strong(name), ...[email, workPhone].filter(Boolean).map(value => small(value!))].filter(Boolean).join('<br>'));
  const due = item.link ? treatBy() : '';
  const treated = item.spots.filter(spot => needsTreatment(spot.treat));
  const toTreat = treated.length;
  // What the form asks for. Standing water and mosquitoes are asked about catch basins and vaults only, never a tree well burrow.
  const burrowsOnly = toTreat > 0 && treated.every(spot => spot.treat === 'Burrow');
  const toReport = [
    `whether you baited each ${burrowsOnly ? 'burrow' : 'site'}`, 'what bait you applied', 'anything that blocked access',
    ...(burrowsOnly ? [] : ['any standing water or mosquito activity', 'on pulse baiting visits, how much bait was eaten']),
  ];
  const found = !item.treat && !item.instruction
    ? 'We found rodent activity during a field investigation.'
    : item.hasActivity ? `We found rodent activity at the ${item.spots.length === 1 ? 'location' : 'locations'} below.` : 'We found rodent activity nearby.';
  const job = toTreat ? 'treat each site listed under “Where to treat”' : item.instruction ? '' : 'treat this location';
  // The plainer wording David approved on Dec 26, 2026. The headline above gives the day, so it isn't said again here.
  const ask = due
    ? `First, select <strong>Confirm receipt</strong> so we know you have this request.${job ? ` Then ${job}.` : ''}`
    : job ? `Please ${job}.` : '';
  const task = [item.treat ? `Treat ${item.treat}` : item.instruction ? 'Check this area' : due ? 'Treat' : '', due && `by ${due}`].filter(Boolean).join(' ');
  const headline = task && `Action required: ${task}`;
  const facts = (heading: string, cells: EmailCells, after = '') => {
    const list = factList(cells);
    return (list || after) && ruledHeading(heading) + list + after;
  };
  const where = placeBlock(item.where, true);
  const files = `${item.fileCount} ${item.fileCount === 1 ? 'photo or map' : 'photos or maps'}`;
  const photos = photoGallery(item.photos, `Photos (${item.fileCount})`, `${files} from Department staff, also attached to this email.`);
  // With no pictures to show, the count is one more fact.
  const details = item.details.map(([label, value]): [string, Text] => [label, label === 'Requested by' ? requestedBy : value]);
  if (!photos) details.push(['Photos', item.fileCount ? `${item.fileCount} attached` : 'None']);
  return {
    subject: `${title} - ${item.address || 'New report'}`,
    html: emailPage({
      preview: due ? `${headline}. Please confirm receipt.` : `${item.address || 'New report'}.`,
      title,
      place: item.address,
      subtitle: '',
      banner: (item.isUpdate ? banner(html('<strong>We updated this request.</strong> Please use this email, not the earlier one.'), 'amber') : '')
        + actionBlock({
          headline,
          lines: [html(`${found} ${ask}`.trim()), item.instruction && html(strong(item.instruction))],
          // Confirm receipt is first and filled, because the request asks for it first.
          buttons: item.link ? [{ href: `${item.link.url}&confirm=1`, label: 'Confirm receipt' }, { href: item.link.url, label: 'Report treatment results', look: 'outline' }] : [],
          centered: true,
          after: item.different && html(`What’s different this time<br>${strong(item.different)}`),
        }),
      body: placeLists(item.spots)
        + (where && ruledHeading('Location') + where)
        + facts('What we found', item.found)
        + facts('Request details', details, photos)
        + (item.link ? noteBox(html('<div>After each visit, including pulse baiting visits, select <strong>Report treatment results</strong> and tell us:</div>'
          + `<ul style="margin:6px 0 10px;padding:0 0 0 22px;">${toReport.map(line => `<li>${line}</li>`).join('')}</ul>`
          + `<div>Both buttons work through ${escapeEmail(sfDay(item.link.expiresAt))}, for this request only. You don’t need to sign in.</div>`)) : ''),
      footer: officeContact(),
      seal: true,
    }),
  };
}
