import { pestecMosquitoEmail, pestecMosquitoSubject, receiptEmail, receiptSubject, treatmentReportEmail, treatmentReportSubject } from '../../../pestec-treatment-report/src/lib/pestec-emails';
import { baitingRequestEmail, requestRows, type RequestSpot } from './baiting-request-email';
import { requestSentEmail } from './request-sent-email';
import { formatFullDay } from './dates';
import { failureNoticeEmail, type NoticeDetails } from './failure-notice-email';
import { mosquitoAlertEmail, type MosquitoAlert } from './mosquito-alert-email';
import { addDays, PESTEC_RESPONSE_TARGET_DAYS, sfDayOf } from './pestec-timing';

// Every email the two apps send, filled with made-up details. Each one is built by the same code as the real email,
// so a change to an email shows up here too. Nothing here is saved, looked up or sent.

export const SAMPLE_IDS = ['baiting-request', 'baiting-intersection', 'baiting-update', 'baiting-repeat', 'staff-sent', 'staff-confirmed', 'failure-notice', 'failure-repeat', 'mosquito-applied', 'mosquito-action', 'mosquito-info', 'pestec-report', 'pestec-mosquito'] as const;
export type SampleId = (typeof SAMPLE_IDS)[number];
export type EmailSample = { id: SampleId; name: string; to: 'Pestec' | 'Staff'; when: string; subject: string; html: string };

export const SAMPLE_PLACE = { location: '100 Sample St', crossStreet: 'Example Ave', zipCode: '94110', exactSpot: 'SW corner', latitude: 37.7528, longitude: -122.4091 };
const INTERSECTION = 'Sample St & Example Ave';
const SPOT_ADDRESS = '100 Sample St, near Example Ave, 94110';
const RECORD_ID = '00000000-0000-4000-8000-000000000000';
const NUMBER = 'SBR-SAMPLE';

const PLACE = SAMPLE_PLACE;

/** A grey box in place of a real photo. The Email samples tab draws it; a real email shows the uploaded photo. */
const SAMPLE_PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="540" height="405"><rect width="540" height="405" fill="#d3dae4"/><text x="270" y="212" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" fill="#4a5261">Sample photo</text></svg>')}`;
const samplePhotos = (count: number) => Array.from({ length: count }, () => ({ url: SAMPLE_PHOTO }));

/** `mapImage` is the signed map picture for SAMPLE_PLACE, or null to show the emails without one. */
export function emailSamples(now = new Date(), mapImage: string | null = null): EmailSample[] {
  const today = sfDayOf(now);
  const seen = addDays(today, -1);
  const pin = { latitude: PLACE.latitude, longitude: PLACE.longitude };

  const atAddress: { place: string; treat: string; location: { locationId: string; nearbyAddresses: string[] }; spots: RequestSpot[] } = {
    place: `${PLACE.location}, ${PLACE.zipCode}`, treat: '1 sewer manhole', location: { locationId: 'L-SAMPLE', nearbyAddresses: ['102 Sample St', '104 Sample St'] },
    spots: [
      { ...pin, date: seen, time: '10:20 AM', pests: ['Rats'], signs: ['Droppings', 'Burrows'], severity: 'High', treat: 'Sewer manhole', address: '', exactSpot: 'SW corner' },
      { ...pin, date: seen, time: '10:35 AM', pests: ['Rats'], signs: ['Rub Marks'], severity: 'Low', treat: 'None', address: '', exactSpot: 'NE corner' },
    ],
  };
  const corner = (time: string, exactSpot: string, signs: string[], severity: string, latitude: number, longitude: number): RequestSpot =>
    ({ date: seen, time, pests: ['Rats'], signs, severity, treat: 'Sewer manhole', address: '', exactSpot, latitude, longitude });
  const atIntersection: typeof atAddress = {
    place: `${INTERSECTION}, ${PLACE.zipCode}`, treat: '3 sewer manholes', location: { locationId: 'L-SAMPLE', nearbyAddresses: ['98 Sample St', '100 Sample St'] },
    spots: [
      corner('10:20 AM', 'NW corner', ['Droppings'], 'High', 37.7529, -122.4092),
      corner('10:24 AM', 'NE corner', ['Rub Marks'], 'Moderate', 37.7529, -122.409),
      corner('10:31 AM', 'SW corner', ['Droppings', 'Rub Marks'], 'High', 37.7527, -122.4092),
    ],
  };

  const baiting = (isUpdate: boolean, change: Parameters<typeof requestRows>[0] = {}, { place, treat, location, spots } = atAddress) => {
    const request = {
      ...PLACE, locationOfSewer: PLACE.location, pestsObserved: ['Rats'], observedRodentActivity: ['Droppings', 'Burrows'], activityLevel: 'High',
      dateActivityObserved: seen, foodAndGarbageSources: 'Open trash bin by the curb', ...change,
    } as Parameters<typeof requestRows>[0];
    return baitingRequestEmail({
      isUpdate, address: place, treat, instruction: '', different: request.whatSDifferent ?? '',
      link: { url: 'https://example.com/?sample=1', expiresAt: `${addDays(today, 60)}T20:00:00Z` },
      ...requestRows(request, { requestNumber: NUMBER, location, supporting: '', mapImage, spots }),
      photos: samplePhotos(3), fileCount: 3,
      hasActivity: true,
      spots,
      requester: { name: 'Sample Supervisor', email: 'supervisor@example.com', workPhone: '(415) 555-0100' },
    });
  };

  const alert = (found: Partial<NonNullable<MosquitoAlert['found']>>) => mosquitoAlertEmail({
    ...PLACE, mapImage, requestId: RECORD_ID, requestNumber: '', dateObserved: seen, observedAt: `${seen}T18:30:00Z`, appliedAt: found.pesticide ? `${seen}T18:45:00Z` : undefined,
    requesterName: 'Sample Technician', photos: [],
    found: { mosquitoReportType: 'Field visit', mosquitoStandingWater: 'Yes', standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae', 'Pupae'], mosquitoLevel: 'High', pesticide: '', ...found },
  }, true);

  const request = { id: RECORD_ID, locationOfSewer: PLACE.location, crossStreet: PLACE.crossStreet, zipCode: PLACE.zipCode, ...pin };
  const visitPlace = {
    structureId: '', pucId: '', baitProductOther: '', obstructed: false, obstructionTypes: [], obstructionNotes: '', missingHardware: [], hardwareReplaced: false, photos: [], notes: '', ...pin,
  };
  const submission: Parameters<typeof treatmentReportEmail>[2] = {
    visit: { visitType: 'Pulse baiting', dateResponded: today, pestecTechnician: 'Sample Pestec Technician', overallNotes: 'Will return in two weeks.', photos: [] },
    locations: [
      {
        ...visitPlace, structureType: 'Sewer manhole', location: `${PLACE.location}, SW corner`, structureId: '100001', pucId: 'N-10001', treated: 'Baited', baitProduct: 'Sample bait', baitPlaced: 8, baitConsumed: 3, baitUnit: 'oz',
        baitEaten: '26-50%', evidence: ['Droppings'], standingWater: 'Yes', mosquitoesSeen: 'Larvae', mosquitoLevel: 'Moderate',
      },
      {
        ...visitPlace, structureType: 'Sewer manhole', location: `${PLACE.location}, NE corner`, treated: 'Not baited', baitProduct: '', baitPlaced: null, baitConsumed: null, baitUnit: null,
        baitEaten: null, evidence: ['None seen'], standingWater: 'No', mosquitoesSeen: 'None', mosquitoLevel: null, obstructed: true, obstructionTypes: ['Parked vehicle'], notes: 'A parked car blocked the lid.',
      },
    ],
  };

  const failure = (change: Partial<Parameters<typeof failureNoticeEmail>[0]>, details: NoticeDetails, repeats: string[]) => failureNoticeEmail({
    ...PLACE, activityId: RECORD_ID, recordId: '', locationRecordId: '', noticeNumber: '', status: 'Waiting', dateObserved: seen, backdated: false, lifeStages: ['Larvae', 'Pupae'], level: 'High', pesticide: '',
    photos: [], photoSkipped: false, technicianName: '', sentDay: '', resolutionNote: '', stillFailure: true, correctedAfterSending: false, ...change,
  }, { ...details, mapImage }, repeats);


  return [
    { id: 'baiting-request', name: 'Baiting request', to: 'Pestec', when: 'A supervisor sends a baiting request.', ...baiting(false) },
    {
      id: 'baiting-intersection', name: 'Baiting request at an intersection', to: 'Pestec', when: 'The same, for an intersection with several sewer manholes.',
      ...baiting(false, { locationOfSewer: INTERSECTION, crossStreet: '', exactSpot: '', observedRodentActivity: ['Droppings', 'Rub Marks'], foodAndGarbageSources: '' }, atIntersection),
    },
    { id: 'baiting-update', name: 'Updated baiting request', to: 'Pestec', when: 'A supervisor changes a request and sends it again.', ...baiting(true) },
    {
      id: 'baiting-repeat', name: 'Second baiting request', to: 'Pestec', when: 'A supervisor asks again about locations Pestec did not bait.',
      ...baiting(false, {
        whatSDifferent: 'The problem was fixed',
        additionalInformation: `This is a second request for SBR-SAMPLE-1. On ${formatFullDay(addDays(today, -14))}, Pestec reported: Sewer manhole, ${SPOT_ADDRESS}: Parked vehicle, a car blocked the lid.`,
      }),
    },
    {
      id: 'staff-sent', name: 'Baiting request sent', to: 'Staff', when: 'A supervisor sends a baiting request.',
      ...requestSentEmail({ requestId: RECORD_ID, requestNumber: NUMBER, address: atAddress.place, where: { ...PLACE, mapImage }, treat: atAddress.treat, instruction: '', sentBy: 'Sample Supervisor', due: formatFullDay(addDays(today, PESTEC_RESPONSE_TARGET_DAYS)), isUpdate: false, different: '' }),
    },
    {
      id: 'staff-confirmed', name: 'Pestec confirmed receipt', to: 'Staff', when: 'Pestec taps Confirm receipt.',
      subject: receiptSubject(request, NUMBER), html: receiptEmail(request, NUMBER, formatFullDay(addDays(today, PESTEC_RESPONSE_TARGET_DAYS))),
    },
    {
      id: 'failure-notice', name: 'Mosquito treatment failure', to: 'Pestec', when: 'A supervisor sends a report from the Review page.',
      ...failure({ photos: [{ url: '', filename: 'photo-1.jpg' }, { url: '', filename: 'photo-2.jpg' }] }, { backdated: false, pesticides: [{ text: 'FourStar Briquet, 1 briquet', registration: '00000-0-SAMPLE', appliedAt: `${seen}T18:45:00Z` }], samplePhotos: samplePhotos(2) }, []),
    },
    {
      id: 'failure-repeat', name: 'Repeat treatment failure', to: 'Pestec', when: 'The same, for a repeat catch basin. This one was logged after the visit, with no pesticide.',
      ...failure({ level: 'Moderate' }, { backdated: true, pesticides: [] }, [`SW corner: found 2 times in 12 months (${formatFullDay(addDays(today, -30))}; ${formatFullDay(seen)})`]),
    },
    { id: 'mosquito-applied', name: 'Mosquitoes, pesticide applied', to: 'Staff', when: 'A technician logs larvae in a catch basin and applies pesticide.', ...alert({ pesticide: 'FourStar Briquet, 1 briquet' }) },
    { id: 'mosquito-action', name: 'Mosquitoes, action needed', to: 'Staff', when: 'A technician logs larvae in a catch basin and applies no pesticide.', ...alert({}) },
    { id: 'mosquito-info', name: 'Mosquitoes, for information', to: 'Staff', when: 'A technician logs only adult mosquitoes.', ...alert({ mosquitoLifeStage: ['Adults'], mosquitoLevel: 'Low' }) },
    { id: 'pestec-report', name: 'Pestec treatment report', to: 'Staff', when: 'Pestec sends a treatment report.', subject: treatmentReportSubject(request, NUMBER, submission, false), html: treatmentReportEmail(request, NUMBER, submission, mapImage) },
    { id: 'pestec-mosquito', name: 'Mosquitoes seen by Pestec', to: 'Staff', when: 'Pestec reports mosquitoes during a visit.', subject: pestecMosquitoSubject(request, NUMBER), html: pestecMosquitoEmail(request, NUMBER, submission, mapImage) },
  ];
}

/**
 * The email in a page of its own, close to the frame Zite adds when it sends: its font and 20px margin, the 640px
 * column, and its "light only" color scheme (read from a test email on Dec 25, 2026). Links lose their address, so a
 * sample can't open anything.
 */
export const samplePage = (html: string) => '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><title>Email sample</title>'
  // The frame is as tall as the email, so it never needs its own scrollbar. One would also narrow the email while it is measured.
  + '<style>html{overflow-y:hidden}body{margin:0;padding:20px;background:#fff;color:#202124;font:14px/1.5 Inter,Helvetica,Arial,sans-serif}.frame{max-width:640px}a.button{display:inline-block;padding:10px 24px;font-size:16px;line-height:24px;font-weight:600;text-decoration:none}</style></head>'
  + `<body><div class="frame">${html.replace(/(<a\b[^>]*?) href="[^"]*"/g, '$1')}</div></body></html>`;
