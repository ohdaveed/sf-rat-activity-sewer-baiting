import { describe, expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as actualRouter from '@tanstack/react-router';
import type { ComplaintSummary } from '../lib/reports.types';

// The form asks before unsaved changes are left, which needs the app's router. Nothing here moves between pages.
mock.module('@tanstack/react-router', () => ({ ...actualRouter, useBlocker: () => ({ status: 'idle' }) }));

const { ComplaintEditForm, editProblem } = await import('./ComplaintEditForm');

const complaint = {
  id: 'c-1', complaintId: 'HHVC-1', caseNumber: '', locationId: '', dateReceived: '2026-12-20', locationType: '',
  complaintType: '', methodReceived: '', address: '100 Market St', crossStreet: '', unitNumber: '', blockLot: '',
  zipCode: '', censusTract: '', latitude: null, longitude: null, facilityName: '', facilityWebsite: '',
  facilityOwnership: '', facilityContactName: '', facilityContactPhone: '', facilityContactEmail: '',
  complaintDetails: 'Rats by the bins.',
} as unknown as ComplaintSummary;

const answers = { address: '100 Market St', locationType: 'Park', complaintDetails: 'Rats by the bins.' };

describe('Edit complaint', () => {
  test('does not pick a location type nobody gave', () => {
    const html = renderToStaticMarkup(createElement(ComplaintEditForm, { complaint, onCancel: () => {}, onSaved: () => {} }));
    expect(html).toContain('<option value="" selected="">Select location type</option>');
    expect(html).not.toContain('<option value="Residential" selected="">');
  });

  test('names the first answer still needed, and the field to go to', () => {
    expect(editProblem(answers)).toBeNull();
    expect(editProblem({ ...answers, address: ' ' })).toEqual({ field: 'edit-address', message: 'Enter the complaint street address or intersection.' });
    expect(editProblem({ ...answers, locationType: '' })).toEqual({ field: 'edit-location-type', message: 'Choose a location type.' });
    expect(editProblem({ ...answers, complaintDetails: '' })).toEqual({ field: 'edit-details', message: 'Enter complaint details.' });
  });
});
