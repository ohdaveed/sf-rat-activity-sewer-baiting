import { describe, expect, mock, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as actualRouter from '@tanstack/react-router';
import type { ComplaintSummary } from '../lib/reports.types';

mock.module('@tanstack/react-router', () => ({
  ...actualRouter,
  Link: ({ children, className }: { children?: ReactNode; className?: string }) =>
    createElement('a', { href: '#', className }, children),
}));

const { ReportsPage } = await import('./ComplaintsQueueView');

const SAMPLE_REPORT: ComplaintSummary = {
  id: 'c-1',
  complaintId: 'HHVC-20261222-001842',
  caseNumber: '18940211',
  locationId: 'LOC-1',
  locationRecordId: 'loc-1',
  dateReceived: '2026-12-22',
  dateClosed: '',
  locationType: 'Residential',
  address: '1420 Mission St',
  crossStreet: '10th St',
  unitNumber: '',
  blockLot: '',
  censusTract: '',
  zipCode: '94103',
  latitude: 37.7752,
  longitude: -122.4165,
  complaintType: 'Animals and Pests / Rats',
  methodReceived: '311',
  facilityName: '',
  facilityWebsite: '',
  facilityOwnership: '',
  facilityContactName: '',
  facilityContactPhone: '',
  facilityContactEmail: '',
  assignedProgram: 'Healthy Housing and Vector Control',
  assignedInspector: ['u-other'],
  dateAssigned: '2026-12-22',
  complaintDetails: 'Test details',
  status: 'Open',
  geocodeStatus: 'Mapped',
  sourceDocuments: [],
  archived: false,
  createdAt: '2026-12-22T00:00:00.000Z',
  pestec: null,
};

function renderQueue(overrides: Partial<Parameters<typeof ReportsPage>[0]> = {}) {
  return renderToStaticMarkup(
    <ReportsPage
      reports={[SAMPLE_REPORT]}
      total={1248}
      page={0}
      pageSize={25}
      loading={false}
      refreshing={false}
      error=""
      search=""
      status="Needs attention"
      statusOptions={['Active', 'Needs attention', 'Open', 'Closed']}
      activeSort={{ sortBy: 'dateReceived', sortDir: 'desc' }}
      who="all"
      inspectorId=""
      dateRange="all"
      needsPinOnly={false}
      userId="u-tech"
      technicians={[{ id: 'u-tech', name: 'Ana Morales', email: 'ana@sfdph.org' }]}
      inspectorNames={new Map([['u-tech', 'Ana Morales']])}
      isSupervisor={false}
      canSelectRows
      selectablePageIds={['c-1']}
      selectedIds={new Set(['c-1'])}
      closeableSelectedCount={0}
      skippedCloseAlreadyClosedCount={0}
      skippedCloseUnauthorizedCount={1}
      reassigning={false}
      closing={false}
      deliveryOff={false}
      withoutComplaint={0}
      countFailed={false}
      checkingCount={false}
      onCheckAgain={() => {}}
      demoMode={false}
      exportingCsv={false}
      exportingSelectedCsv={false}
      onSettings={() => {}}
      onExportCsv={() => {}}
      onExportSelectedCsv={() => {}}
      onImportCsv={() => {}}
      setSearch={() => {}}
      setStatus={() => {}}
      onSortChange={() => {}}
      onSortColumn={() => {}}
      mapView={null}
      setMapView={() => {}}
      setWho={() => {}}
      setInspectorId={() => {}}
      setDateRange={() => {}}
      setNeedsPinOnly={() => {}}
      resetControls={() => {}}
      setPage={() => {}}
      onToggleRow={() => {}}
      onToggleAll={() => {}}
      onClearSelection={() => {}}
      onChooseBulkAssign={() => {}}
      onRequestBulkClose={() => {}}
      onOpen={() => {}}
      onNew={() => {}}
      {...overrides}
    />,
  );
}

describe('Complaints ReportsPage markup', () => {
  test('never puts truncate on the h1 Complaints heading when count chip is wide', () => {
    const html = renderQueue();
    const h1Tag = /<h1[^>]*>Complaints<\/h1>/.exec(html)?.[0] ?? '';
    expect(h1Tag).toContain('font-sans');
    expect(h1Tag).not.toContain('truncate');
    expect(html).toContain('1248 matching');
  });

  test('renders a visible explanation in the bulk bar when Mark closed is disabled for touch and keyboard users', () => {
    const unauthorizedHtml = renderQueue({
      closeableSelectedCount: 0,
      skippedCloseAlreadyClosedCount: 0,
      skippedCloseUnauthorizedCount: 1,
    });
    expect(unauthorizedHtml).toContain('(Assigned inspector only)');

    const alreadyClosedHtml = renderQueue({
      closeableSelectedCount: 0,
      skippedCloseAlreadyClosedCount: 1,
      skippedCloseUnauthorizedCount: 0,
    });
    expect(alreadyClosedHtml).toContain('(Already closed)');
  });
});
