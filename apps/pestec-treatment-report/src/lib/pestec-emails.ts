import type { SewerBaitingRequestsRecordType } from 'zitejs/db';
import { formatFullDay } from './dates';
import { emailButton, emailClosing, emailPage, factRows, itemCard, keyPanel, paragraph, placeLines, sectionTitle, withLinkColor } from './email-layout';
import { mapLines, spotInWords } from './email-map';
import { mosquitoFound, OTHER_PRODUCT, structureLabel, type Submission } from './pestec-form';

// The two emails staff get when Pestec sends a report. Only the place and the findings: never complaint details.

type EmailRequest = Pick<SewerBaitingRequestsRecordType, 'id' | 'locationOfSewer' | 'crossStreet' | 'zipCode' | 'latitude' | 'longitude'>;
type Loc = Submission['locations'][number];

export const INTERNAL_APP_ID = '4zm1c9duzo';
/** Opens one baiting request in the staff app. Staff sign in first. */
const staffButton = (requestId: string) => emailButton(`https://${INTERNAL_APP_ID}.zite.so/baiting-requests/${encodeURIComponent(requestId)}`, 'Open this request');

/**
 * Where the map links go. Each place uses its own pin, or the request's when it has none. When every place has the
 * same pin, the panel shows it once and the cards leave it out. The request's own corner is never shown: Pestec may
 * have found something at another one, and each card says where.
 */
function mapsFor(request: EmailRequest, locations: readonly Loc[]) {
  const { locationOfSewer: location, crossStreet, zipCode } = request;
  const pins = locations.map(loc => (loc.latitude !== null && loc.longitude !== null
    ? { latitude: loc.latitude, longitude: loc.longitude, location: loc.location }
    : { latitude: request.latitude, longitude: request.longitude, location }));
  const shared = pins.every(pin => pin.latitude === pins[0]?.latitude && pin.longitude === pins[0]?.longitude);
  const { latitude, longitude } = shared && pins[0] ? pins[0] : request;
  return {
    panel: placeLines({ location, crossStreet, zipCode, latitude, longitude }),
    cards: pins.map(pin => ({ html: shared ? '' : withLinkColor(mapLines(pin.latitude, pin.longitude, pin.location)) })),
  };
}

const count = (total: number, word: string) => `${total} ${word}${total === 1 ? '' : 's'}`;
const placeTitle = (loc: Loc) => `${structureLabel(loc.structureType)}: ${spotInWords(loc.location)}${loc.structureId ? ` (${loc.structureId})` : ''}`;

function baitText(loc: Loc) {
  if (loc.treated !== 'Baited') return 'Not baited';
  return [
    loc.baitProduct === OTHER_PRODUCT ? `Other: ${loc.baitProductOther}` : loc.baitProduct,
    loc.baitPlaced !== null ? `placed ${loc.baitPlaced} ${loc.baitUnit ?? ''}`.trim() : '',
    loc.baitConsumed !== null ? `consumed ${loc.baitConsumed} ${loc.baitUnit ?? ''}`.trim() : '',
  ].filter(Boolean).join(', ');
}

const locationCard = (loc: Loc, index: number, map: { html: string }) => itemCard({
  title: `${index + 1}. ${placeTitle(loc)}`,
  rows: [
    ['Bait', baitText(loc)],
    ['Bait eaten', loc.treated === 'Baited' ? loc.baitEaten ?? '' : ''],
    ['Activity', loc.evidence.join(', ')],
    ['Obstructed', loc.obstructed ? `${loc.obstructionTypes.join(', ')}${loc.obstructionNotes ? ` (${loc.obstructionNotes})` : ''}` : ''],
    ['Missing', loc.missingHardware.length && !loc.missingHardware.includes('None') ? `${loc.missingHardware.join(', ')}${loc.hardwareReplaced ? ' (replaced)' : ''}` : ''],
    ['Standing water', loc.standingWater ?? 'Not answered'],
    ['Mosquitoes', mosquitoFound(loc) ? loc.mosquitoesSeen ?? '' : ''],
    ['Mosquito level', mosquitoFound(loc) ? loc.mosquitoLevel ?? '' : ''],
    ['Notes', loc.notes ?? ''],
    ['Map', map],
  ],
});

/** What the subject says: the address, or the request number when there is none. */
const subjectPlace = (request: EmailRequest, number: string) => (request.locationOfSewer ? [request.locationOfSewer, request.zipCode].filter(Boolean).join(', ') : number);
export const treatmentReportSubject = (request: EmailRequest, number: string, { visit }: Submission, update: boolean) =>
  `${update ? 'Updated ' : ''}Pestec ${visit.visitType.toLowerCase()} report - ${subjectPlace(request, number)}`;
export const pestecMosquitoSubject = (request: EmailRequest, number: string) => `Mosquito activity reported by Pestec - ${subjectPlace(request, number)}`;

export function treatmentReportEmail(request: EmailRequest, number: string, { visit, locations }: Submission): string {
  const maps = mapsFor(request, locations);
  const baited = locations.filter(loc => loc.treated === 'Baited').length;
  const photoCount = visit.photos.length + locations.reduce((sum, loc) => sum + loc.photos.length, 0);
  const headline = `${count(locations.length, 'location')} checked, ${baited} baited`;
  return emailPage({
    preview: `${headline} on ${formatFullDay(visit.dateResponded)} for ${number}.`,
    title: 'Pestec treatment report',
    body: paragraph('Hello,')
      + paragraph(`Pestec sent a treatment report for ${number}${request.locationOfSewer ? ` at ${request.locationOfSewer}` : ''}. Please open the request to review it. It stays marked Unreviewed until someone does.`)
      + keyPanel({
        label: `${visit.visitType} visit on ${formatFullDay(visit.dateResponded)}`,
        headline,
        lines: [locations.some(mosquitoFound) ? 'Pestec also reported mosquito activity.' : '', maps.panel],
      })
      + staffButton(request.id)
      + sectionTitle('What Pestec did')
      + locations.map((loc, index) => locationCard(loc, index, maps.cards[index]!)).join('')
      + sectionTitle('About this visit')
      + factRows([
        ['Request number', number],
        ['Pestec technician', visit.pestecTechnician],
        ['Notes', visit.overallNotes ?? ''],
        ['Photos', photoCount ? `${photoCount} attached in the app` : 'None'],
      ])
      + emailClosing('Thank you.'),
  });
}

export function pestecMosquitoEmail(request: EmailRequest, number: string, { visit, locations }: Submission): string {
  const found = locations.filter(mosquitoFound);
  const maps = mapsFor(request, found);
  const day = formatFullDay(visit.dateResponded);
  return emailPage({
    preview: `Pestec saw mosquitoes at ${count(found.length, 'location')} on ${day}.`,
    title: 'Mosquito activity reported by Pestec',
    body: paragraph('Hello,')
      + paragraph(`${visit.pestecTechnician} from Pestec found mosquito activity during a visit on ${day}, for ${number}.`)
      + keyPanel({
        label: `Seen on ${day}`,
        headline: `Mosquitoes at ${count(found.length, 'location')}`,
        lines: [maps.panel],
      })
      + staffButton(request.id)
      + sectionTitle('What Pestec saw')
      + found.map((loc, index) => itemCard({
        title: `${index + 1}. ${placeTitle(loc)}`,
        rows: [
          ['Found', loc.mosquitoesSeen ?? ''],
          ['Mosquito level', loc.mosquitoLevel ?? ''],
          ['Standing water', loc.standingWater ?? 'Not answered'],
          ['Map', maps.cards[index]!],
        ],
      })).join('')
      + sectionTitle('About this visit')
      + factRows([['Request number', number], ['Pestec technician', visit.pestecTechnician]])
      + emailClosing('Thank you.'),
  });
}
