import type { SewerBaitingRequestsRecordType } from 'zitejs/db';
import { formatFullDay } from './dates';
import { APP_URL } from '../../../rat-complaint-reports/src/lib/app-id';
import { banner, emailButton, emailPage, escapeEmail, html, infoGrid, levelPill, pill, placeCard, placeCells, sectionHeading, strong, withLinkColor } from '../../../rat-complaint-reports/src/lib/email-layout';
import { mapLines, spotInWords } from '../../../rat-complaint-reports/src/lib/email-map';
import { idText } from '../../../rat-complaint-reports/src/lib/structure-ids';
import { isBurrow, mosquitoFound, OTHER_PRODUCT, structureLabel, type Submission } from './pestec-form';

// The emails staff get when Pestec confirms receipt or sends a report. Only the place and the findings: never complaint details.

type EmailRequest = Pick<SewerBaitingRequestsRecordType, 'id' | 'locationOfSewer' | 'crossStreet' | 'zipCode' | 'latitude' | 'longitude'>;
type Loc = Submission['locations'][number];

/** Opens one baiting request in the staff app. Staff sign in first. */
const staffButton = (requestId: string) => emailButton(`${APP_URL}/baiting-requests/${encodeURIComponent(requestId)}`, 'Open this request');

/**
 * Where the map links go. Each place uses its own pin, or the request's when it has none. When every place has the
 * same pin, the panel shows it once and the cards leave it out. The request's own corner is never shown: Pestec may
 * have found something at another one, and each card says where.
 */
function pinsFor(request: EmailRequest, locations: readonly Loc[]) {
  const pins = locations.map(loc => (loc.latitude !== null && loc.longitude !== null
    ? { latitude: loc.latitude, longitude: loc.longitude, location: loc.location }
    : { latitude: request.latitude, longitude: request.longitude, location: request.locationOfSewer }));
  const shared = pins.every(pin => pin.latitude === pins[0]?.latitude && pin.longitude === pins[0]?.longitude);
  const { latitude, longitude } = shared && pins[0] ? pins[0] : request;
  return { pins, shared, panel: { latitude, longitude } };
}

/** The pin the top panel shows, and so the one its map picture needs. Pass the same locations the email gets. */
export const panelPin = (request: EmailRequest, locations: readonly Loc[]) => pinsFor(request, locations).panel;

function mapsFor(request: EmailRequest, locations: readonly Loc[], mapImage: string | null) {
  const { locationOfSewer: location, crossStreet, zipCode } = request;
  const { pins, shared, panel: { latitude, longitude } } = pinsFor(request, locations);
  return {
    panel: placeCells({ location, crossStreet, zipCode, latitude, longitude, mapImage }),
    cards: pins.map(pin => ({ html: shared ? '' : withLinkColor(mapLines(pin.latitude, pin.longitude, pin.location)) })),
  };
}

const count = (total: number, word: string) => `${total} ${word}${total === 1 ? '' : 's'}`;
const placeTitle = (loc: Loc) => `${structureLabel(loc.structureType)}: ${spotInWords(loc.location)}${idText(loc) && ` (${idText(loc)})`}`;

function baitText(loc: Loc) {
  if (loc.treated !== 'Baited') return 'Not baited';
  return [
    loc.baitProduct === OTHER_PRODUCT ? `Other: ${loc.baitProductOther}` : loc.baitProduct,
    loc.baitPlaced !== null ? `placed ${loc.baitPlaced} ${loc.baitUnit ?? ''}`.trim() : '',
    loc.baitConsumed !== null ? `${loc.baitConsumed} ${loc.baitUnit ?? ''}`.trim() + ' eaten' : '',
  ].filter(Boolean).join(', ');
}

const mosquitoLine = (loc: Loc) => (loc.mosquitoesSeen ? html(`${strong(loc.mosquitoesSeen)}${loc.mosquitoLevel ? ` ${levelPill(loc.mosquitoLevel, '')}` : ''}`) : '');

const locationCard = (loc: Loc, index: number, map: { html: string }) => placeCard({
  title: `${index + 1}. ${placeTitle(loc)}`,
  rows: [
    ['Bait', baitText(loc)],
    ['Bait eaten', loc.treated === 'Baited' ? loc.baitEaten ?? '' : ''],
    ['Activity', loc.evidence.join(', ')],
    ['Obstructed', loc.obstructed ? `${loc.obstructionTypes.join(', ')}${loc.obstructionNotes ? ` (${loc.obstructionNotes})` : ''}` : ''],
    ['Missing', loc.missingHardware.length && !loc.missingHardware.includes('None') ? `${loc.missingHardware.join(', ')}${loc.hardwareReplaced ? ' (replaced)' : ''}` : ''],
    // Pestec isn't asked about water at a burrow, so the line is left out there.
    ['Standing water', isBurrow(loc.structureType) ? '' : loc.standingWater ?? 'Not answered'],
    ['Mosquitoes', mosquitoFound(loc) ? mosquitoLine(loc) : ''],
    ['Notes', loc.notes ?? ''],
    ['Map', map],
  ],
});

/** What the subject says: the address, or the request number when there is none. */
const subjectPlace = (request: EmailRequest, number: string) => (request.locationOfSewer ? [request.locationOfSewer, request.zipCode].filter(Boolean).join(', ') : number);
export const treatmentReportSubject = (request: EmailRequest, number: string, { visit }: Submission, update: boolean) =>
  `${update ? 'Updated ' : ''}Pestec ${visit.visitType.toLowerCase()} report - ${subjectPlace(request, number)}`;
export const pestecMosquitoSubject = (request: EmailRequest, number: string) => `Mosquito activity reported by Pestec - ${subjectPlace(request, number)}`;

export const receiptSubject = (request: EmailRequest, number: string) => `Pestec confirmed receipt - ${subjectPlace(request, number)}`;

/** `due` is the day Pestec should report by, or '' when the request was never sent for real. */
export function receiptEmail(request: EmailRequest, number: string, due: string): string {
  return emailPage({
    preview: `Pestec has ${number}${due ? ` and should report by ${due}` : ''}.`,
    title: 'Pestec confirmed receipt',
    subtitle: 'You will get another email when Pestec reports the treatment.',
    banner: banner(html(`<strong>Pestec has this request.</strong>${due ? ` They should treat and report by ${strong(due)}.` : ''}`)),
    body: infoGrid([
      ...placeCells({ location: request.locationOfSewer, crossStreet: request.crossStreet, zipCode: request.zipCode, latitude: request.latitude, longitude: request.longitude }),
      ['Request Number', number],
    ]) + staffButton(request.id),
    footer: ['For staff only.', 'You get this email because you sent the request or are on the Technician emails list in Settings.'],
  });
}

/** `mapImage` is the signed map picture for panelPin(request, locations), from emailMapImage. */
export function treatmentReportEmail(request: EmailRequest, number: string, { visit, locations }: Submission, mapImage: string | null = null, update = false): string {
  const maps = mapsFor(request, locations, mapImage);
  const baited = locations.filter(loc => loc.treated === 'Baited').length;
  const photoCount = visit.photos.length + locations.reduce((sum, loc) => sum + loc.photos.length, 0);
  const headline = `${count(locations.length, 'location')} checked, ${baited} baited`;
  const day = formatFullDay(visit.dateResponded);
  return emailPage({
    preview: `${headline} on ${day} for ${number}.`,
    title: treatmentReportSubject(request, number, { visit, locations }, update),
    subtitle: `Pestec ${update ? 'changed its' : 'sent a'} report for this request. Please open the request and review it. It stays Unreviewed until someone does.`,
    banner: banner(html(`<strong>${escapeEmail(`${visit.visitType} visit on ${day}`)}</strong> — ${escapeEmail(headline)}.`
      + (locations.some(mosquitoFound) ? '<br><strong>&#9888; Pestec also reported mosquito activity.</strong>' : ''))),
    body: infoGrid([
      ...maps.panel,
      ['Request Number', html(`${strong(number)}<br>${pill('Unreviewed', 'info')}`)],
      ['Pestec Technician', visit.pestecTechnician],
      ['Visit Type', `${visit.visitType} visit`],
      ['Photos', photoCount ? `${count(photoCount, 'photo')} in the app` : 'None'],
      ['Visit Notes', visit.overallNotes ?? ''],
    ])
      + sectionHeading('What Pestec did')
      + locations.map((loc, index) => locationCard(loc, index, maps.cards[index]!)).join('')
      + staffButton(request.id),
    footer: [`Request ${number} | ${visit.visitType} visit on ${day}`],
  });
}

/** `mapImage` is the signed map picture for panelPin(request, only the places with mosquitoes), from emailMapImage. */
export function pestecMosquitoEmail(request: EmailRequest, number: string, { visit, locations }: Submission, mapImage: string | null = null): string {
  const found = locations.filter(mosquitoFound);
  const maps = mapsFor(request, found, mapImage);
  const day = formatFullDay(visit.dateResponded);
  const where = [request.locationOfSewer, request.zipCode].filter(Boolean).join(', ');
  return emailPage({
    preview: `Pestec saw mosquitoes at ${count(found.length, 'location')} on ${day}.`,
    title: 'Mosquito activity reported by Pestec',
    subtitle: `${visit.pestecTechnician} from Pestec found mosquito activity during a visit on ${day}, for ${number}. This is for your information.`,
    banner: banner(html(`<strong>Mosquitoes found at ${count(found.length, 'location')}</strong> — Seen on ${escapeEmail(day)}${where ? ` at ${escapeEmail(where)}` : ''}.`), 'amber'),
    body: infoGrid([...maps.panel, ['Request Number', number], ['Pestec Technician', visit.pestecTechnician]])
      + sectionHeading('What Pestec saw')
      + found.map((loc, index) => placeCard({
        title: `${index + 1}. ${placeTitle(loc)}`,
        rows: [
          ['Found', loc.mosquitoesSeen ?? ''],
          ['Standing water', loc.standingWater ?? 'Not answered'],
          ['Mosquito level', loc.mosquitoLevel ? (/^high/i.test(loc.mosquitoLevel) ? html(levelPill(loc.mosquitoLevel)) : loc.mosquitoLevel) : ''],
          ['Map', maps.cards[index]!],
        ],
      })).join('')
      + staffButton(request.id),
    footer: [`Request ${number} | Seen on ${day}`],
  });
}
