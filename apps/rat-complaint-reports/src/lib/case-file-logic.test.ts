import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import {
  buildBaitingPrefillFromArea,
  buildPrintableCaseFileSections,
  complaintNeedsPin,
  geocodeStatusForCoords,
  toggleAreaPhotoSelection,
} from './case-file-logic';
import { generateComplaintFormPdf } from './complaint-print-pdf';
import type { ActivityView, AttachmentRef, ComplaintSummary, NoteView, RequestView } from './reports.types';

const SAMPLE_COMPLAINT: ComplaintSummary = {
  id: 'cmp_1',
  complaintId: '9-200123',
  caseNumber: '101009998888',
  locationId: '51000',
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
  signsObserved: ['Burrows', 'Droppings'],
  signLevels: { Burrows: 'Low', Droppings: 'High' },
  activityLevel: 'High',
  photos: SAMPLE_PHOTOS,
  createdAt: '2026-12-12T10:00:00Z',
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

describe('Activity Area to Baiting Request prefill', () => {
  it('prefills location, GPS, signs, level, and selects first 3 photos with swappable cap', () => {
    const prefill = buildBaitingPrefillFromArea(SAMPLE_AREA, SAMPLE_COMPLAINT);
    assert.equal(prefill.areaId, 'area_1');
    assert.equal(prefill.location, 'Market St & 1st St (SE tree well)');
    assert.equal(prefill.latitude, 37.7895);
    assert.deepEqual(prefill.signsObserved, ['Burrows', 'Droppings']);
    assert.deepEqual(prefill.signLevels, { Burrows: 'Low', Droppings: 'High' });
    assert.equal(prefill.activityLevel, 'High');
    assert.equal(prefill.availablePhotos.length, 4);
    assert.equal(prefill.selectedPhotos.length, 3);

    // Trying to add 4th photo hits cap until one is deselected.
    const blocked = toggleAreaPhotoSelection(prefill.selectedPhotos, SAMPLE_PHOTOS[3]!);
    assert.equal(blocked.atLimit, true);
    assert.equal(blocked.next.length, 3);

    const removed = toggleAreaPhotoSelection(prefill.selectedPhotos, SAMPLE_PHOTOS[0]!);
    assert.equal(removed.atLimit, false);
    assert.equal(removed.next.length, 2);

    const swapped = toggleAreaPhotoSelection(removed.next, SAMPLE_PHOTOS[3]!);
    assert.equal(swapped.atLimit, false);
    assert.equal(swapped.next.length, 3);
    assert.equal(swapped.next[2]?.filename, 'toter.jpg');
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
  });
});
