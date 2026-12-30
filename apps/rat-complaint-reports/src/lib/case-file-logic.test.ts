import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  ACTIVITY_LOCATION_TYPES,
  activityLocationType,
  buildPrintableCaseFileSections,
  complaintNeedsPin,
  detailsForNewPin,
  geocodeStatusForCoords,
  noRequestReason,
} from './case-file-logic';
import { generateComplaintFormPdf } from './complaint-print-pdf';
import type { ActivityView, AttachmentRef, ComplaintSummary, NoteView, RequestView } from './reports.types';

const SAMPLE_COMPLAINT: ComplaintSummary = {
  id: 'cmp_1',
  complaintId: '9-200123',
  caseNumber: '101009998888',
  locationId: '51000',
      locationRecordId: '',
  dateReceived: '2026-12-10',
  locationType: 'Residential',
  address: '525 Market St San Francisco CA 94105',
  crossStreet: '1st St',
  unitNumber: '3B',
  blockLot: '3708/001',
  censusTract: '0117.00',
  zipCode: '94105',
  latitude: 37.7897,
  longitude: -122.4014,
  complaintType: 'Animals and Pests / Rats',
  methodReceived: '311',
  facilityName: 'Market Apartments',
  facilityWebsite: '',
  facilityOwnership: 'Market Owner LLC',
  facilityContactName: 'Jordan Lee',
  facilityContactPhone: '415-555-0100',
  facilityContactEmail: 'manager@example.com',
  assignedProgram: 'Healthy Housing and Vector Control',
  assignedInspector: ['u1'],
  dateAssigned: '2026-12-11',
  complaintDetails: 'Active rodent burrows observed near tree wells and refuse bins.',
  status: 'Inspected',
  dateClosed: '',
  geocodeStatus: 'Mapped',
  sourceDocuments: [],
  archived: false,
  createdAt: '2026-12-10T18:00:00Z',
};

const SAMPLE_PHOTOS: AttachmentRef[] = [
  { url: 'https://uploads.zite.com/p1.jpg', filename: 'burrow-1.jpg' },
  { url: 'https://uploads.zite.com/p2.jpg', filename: 'burrow-2.jpg' },
  { url: 'https://uploads.zite.com/p3.jpg', filename: 'droppings.jpg' },
  { url: 'https://uploads.zite.com/p4.jpg', filename: 'toter.jpg' },
];

const SAMPLE_AREA: ActivityView = {
  id: 'area_1',
  location: 'Market St & 1st St (SE tree well)',
  crossStreet: '1st St',
  locationType: 'Street / Sidewalk',
  zipCode: '94105',
  latitude: 37.7895,
  longitude: -122.4011,
  details: 'Two active burrows beside storm drain.',
  pests: ['Rats', 'Mosquitoes'],
  pestDetails: ['Mosquitoes: larvae · High · Water in: Bucket · No pesticide applied'],
  otherPestsOnly: false,
  editCount: 0,
  signsObserved: ['Burrows', 'Droppings'],
  signLevels: { Burrows: 'Low', Droppings: 'High' },
  activityLevel: 'High',
  photos: SAMPLE_PHOTOS,
  createdAt: '2026-12-12T10:00:00Z',
  loggedAt: '2026-12-12T10:00:00Z',
  noActivityObserved: false, treatmentPoint: '', exactSpot: '',
};

describe('Needs Pin & geocodeStatus helpers', () => {
  it('flags missing coordinates, (0, 0), or explicit Needs Pin status', () => {
    assert.equal(complaintNeedsPin({ latitude: null, longitude: null, geocodeStatus: '' }), true);
    assert.equal(complaintNeedsPin({ latitude: 0, longitude: 0, geocodeStatus: 'Mapped' }), true);
    assert.equal(complaintNeedsPin({ latitude: 37.78, longitude: -122.41, geocodeStatus: 'Needs Pin' }), true);
    assert.equal(complaintNeedsPin({ latitude: 37.78, longitude: -122.41, geocodeStatus: 'Mapped' }), false);
    assert.equal(geocodeStatusForCoords(37.7897, -122.4014), 'Mapped');
    assert.equal(geocodeStatusForCoords(null, null), 'Needs Pin');
  });
});

describe('Printable EH Complaint Form PDF', () => {
  it('generates a valid multi-section PDF with zero complainant PII', async () => {
    const notes: NoteView[] = [
      { id: 'n1', noteDate: '2026-12-12', note: 'Inspected exterior sidewalk and planter boxes.', noteType: 'Field Note', createdAt: '2026-12-12T10:30:00Z' },
    ];
    const requests: RequestView[] = [
      {
        id: 'req_1',
        requestNumber: 'SBR-2026-00099',
        locationOfSewer: 'Market St & 1st St',
        dateActivityObserved: '2026-12-12',
        observedRodentActivity: ['Burrows'],
        signLevels: { Burrows: 'High' },
        pestsObserved: ['Rats'],
        otherActivity: '',
        treeWellsWithActivity: 2,
        catchBasinsWithActivity: 1,
        activityLevel: 'High',
        foodAndGarbageSources: '',
        harborageSitesObserved: '',
        additionalInformation: '',
        photosOrMaps: [],
        zipCode: '94105',
        latitude: 37.7895,
        longitude: -122.4011,
        status: 'Sent to Pestec',
        pestecStatus: 'Awaiting Pestec',
        sentToPestecAt: '2026-12-12T11:00:00Z',
        demoSentAt: '',
        needsResend: false,
        createdAt: '2026-12-12T10:45:00Z',
        pestecLinkVersion: 1,
        pestecLinkExpiresAt: '',
        firstPestecResponseAt: '',
        lastPestecVisitAt: '',
        emailFirstOpenedAt: '',
        acknowledgedAt: '',
        pestecVisits: [],
      },
    ];

    const sections = buildPrintableCaseFileSections({
      complaint: SAMPLE_COMPLAINT,
      inspectorName: 'Alex Rivera',
      notes,
      activityAreas: [SAMPLE_AREA],
      requests,
    });
    assert.equal(sections.areas.length, 1);
    assert.equal(sections.requests.length, 1);
    assert.equal(sections.notes.length, 1);
    assert.match(sections.areas[0]!.meta, /Seen: Rats, Mosquitoes/);
    assert.match(sections.areas[0]!.details, /^Mosquitoes: larvae .*\nTwo active burrows/);
    assert.match(sections.areas[0]!.meta, /Signs: Burrows \(Low\), Droppings \(High\)/);
    assert.match(sections.requests[0]!.meta, /Signs: Burrows \(High\)/);
    assert.equal(JSON.stringify(sections).toLowerCase().includes('complainantname'), false);

    const pdfBytes = await generateComplaintFormPdf({
      complaint: SAMPLE_COMPLAINT,
      inspectorName: 'Alex Rivera',
      notes,
      activityAreas: [SAMPLE_AREA],
      requests,
    });
    assert.ok(pdfBytes.byteLength > 1000);
    const parsed = await PDFDocument.load(pdfBytes);
    assert.ok(parsed.getPageCount() >= 1);
    assert.equal(parsed.catalog.get(PDFName.of('Lang'))?.toString(), '(en-US)');
  });
  it('writes dates out and leaves out what nobody recorded', () => {
    const { metadata, location, facility } = buildPrintableCaseFileSections({
      complaint: { ...SAMPLE_COMPLAINT, address: '', unitNumber: '', facilityName: '', facilityOwnership: '', facilityContactName: '', facilityContactPhone: '', facilityContactEmail: '' },
      inspectorName: '', notes: [], activityAreas: [], requests: [],
    });
    assert.deepEqual(metadata.find(([label]) => label === 'Date Received'), ['Date Received', 'Dec 10, 2026']);
    assert.equal(metadata.some(([label]) => label === 'Date Closed'), false);
    assert.deepEqual(location[0], ['Address', 'Not recorded']);
    assert.equal(location.some(([label]) => label === 'Unit #'), false);
    assert.deepEqual(facility, []);
  });
});

describe('activityLocationType', () => {
  it('offers exactly the choices the Activity Areas field has', async () => {
    const schema = JSON.stringify(JSON.parse(await readFile(new URL('../../../../zite.schema.json', import.meta.url), 'utf8')));
    // The Activity Areas table's own field, by its id.
    const options = /"id":"fiTTJv7DVqz".*?"options":(\[.*?\])/.exec(schema)![1]!;
    assert.deepEqual(JSON.parse(options).map((option: { label: string }) => option.label), [...ACTIVITY_LOCATION_TYPES]);
  });
  it('stores a complaint’s city property as Other, and leaves the rest alone', () => {
    assert.equal(activityLocationType('City Owned Property'), 'Other');
    assert.equal(activityLocationType('Park'), 'Park');
    assert.equal(activityLocationType(''), null);
    assert.equal(activityLocationType(undefined), null);
  });
});

describe('detailsForNewPin', () => {
  const saved = { crossStreet: '1st St', blockLot: '3708/001', censusTract: '0117.00' };
  const blank = { crossStreet: '', blockLot: '', censusTract: '' };
  it('keeps imported details when the complaint had no pin, however often the new one is moved', () => {
    assert.deepEqual(detailsForNewPin(saved, saved, false, new Set()), saved);
    assert.deepEqual(detailsForNewPin({ ...saved, crossStreet: 'Looked up St' }, saved, false, new Set()), saved);
    // What an earlier try looked up belonged to that pin.
    assert.deepEqual(detailsForNewPin(saved, blank, false, new Set()), blank);
  });
  it('clears what belonged to the old pin, but not what was typed', () => {
    assert.deepEqual(detailsForNewPin(saved, saved, true, new Set()), blank);
    assert.deepEqual(detailsForNewPin({ ...saved, blockLot: '9999/001' }, saved, true, new Set(['blockLot'])), { ...blank, blockLot: '9999/001' });
  });
});

describe('why a complaint has no baiting request', () => {
  const area = (over: Partial<ActivityView> = {}) => ({ state: 'unsent' as const, noActivityObserved: false, otherPestsOnly: false, treatmentPoint: 'Catch basin', coveredBy: null, ...over });
  const covered = { id: 'r', requestNumber: 'BR-0009' };
  const title = (areas: ReturnType<typeof area>[], archived = false) => noRequestReason(areas, { archived, isSupervisor: false }).title;

  it('activity still to be sent waits for a supervisor, whatever else is logged', () => {
    assert.equal(title([area()]), 'Waiting for a supervisor to send this to Pestec');
    assert.equal(title([area({ treatmentPoint: '' })]), 'Waiting for a supervisor to send this to Pestec');
    assert.equal(title([area({ noActivityObserved: true }), area({ coveredBy: covered }), area()]), 'Waiting for a supervisor to send this to Pestec');
  });
  it('tells a technician not to log it again, and a supervisor where to send it', () => {
    assert.match(noRequestReason([area()], { archived: false, isSupervisor: false }).detail, /no need to log it again/);
    assert.match(noRequestReason([area()], { archived: false, isSupervisor: true }).detail, /Check and send/);
  });
  it('does not wait for a supervisor when nothing will be sent', () => {
    assert.equal(title([area({ noActivityObserved: true, treatmentPoint: '' })]), 'No baiting request needed');
    assert.equal(title([area({ treatmentPoint: 'None' })]), 'No baiting request needed');
    assert.equal(title([area({ otherPestsOnly: true, treatmentPoint: '' })]), 'No baiting request needed');
  });
  it('says when another request has it', () => {
    assert.equal(title([area({ coveredBy: covered })]), 'Already on another baiting request');
    assert.equal(title([area({ state: 'in_request' as never })]), 'Already on another baiting request');
  });
  it('an archived complaint has to be restored first', () => {
    assert.equal(title([area()], true), 'Not sent to Pestec');
    assert.match(noRequestReason([area()], { archived: true, isSupervisor: true }).detail, /[Rr]estore/);
  });
});
