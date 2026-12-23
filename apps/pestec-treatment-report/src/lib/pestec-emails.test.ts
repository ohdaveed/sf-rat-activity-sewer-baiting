/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { pestecMosquitoEmail, treatmentReportEmail } from './pestec-emails';
import { emptyLocation, type Submission } from './pestec-form';

const request = { id: 'r1', locationOfSewer: '2800 24th St', crossStreet: 'York St', zipCode: '94110', latitude: 37.75281, longitude: -122.40912 } as Parameters<typeof treatmentReportEmail>[0];
const place = (extra: object) => ({ ...emptyLocation(), ...extra }) as Submission['locations'][number];
export const submission = {
  visit: { visitType: 'Initial', dateResponded: '2026-12-23', pestecTechnician: 'Sample <Tech>', overallNotes: 'Made-up example.', photos: [] },
  locations: [
    place({ structureType: 'Catch basin', location: 'SE corner', baitProduct: 'Example Blox', baitPlaced: 8, baitConsumed: 2, baitUnit: 'oz', baitEaten: 'Some', standingWater: 'Yes', mosquitoesSeen: 'Larvae', mosquitoLevel: 'High' }),
    place({ structureType: 'Catch basin', location: 'NW corner', treated: 'Not baited', obstructed: true, obstructionTypes: ['Debris'], standingWater: 'No' }),
  ],
} as unknown as Submission;

describe('the emails staff get from a Pestec report', () => {
  it('leads with how much was done and lists every place', () => {
    const html = treatmentReportEmail(request, 'SBR-1', submission);
    for (const part of ['2 locations checked, 1 baited', 'Pestec also reported mosquito activity.', '1. Catch basin: Southeast corner', 'Example Blox, placed 8 oz, consumed 2 oz', 'Not baited', 'Debris', 'zite.so/baiting-requests/r1', 'Unreviewed']) expect(html).toContain(part);
    expect(html).toContain('Sample &lt;Tech&gt;');
  });
  it('lists only the places with mosquitoes', () => {
    const html = pestecMosquitoEmail(request, 'SBR-1', submission);
    expect(html).toContain('Mosquitoes at 1 location');
    expect(html).not.toContain('Northwest corner');
    expect(html.split('Open in Google Maps')).toHaveLength(2);
  });
});
