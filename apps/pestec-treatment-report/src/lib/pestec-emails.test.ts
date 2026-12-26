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
    expect(html).toMatch(/<h1[^>]*>Pestec [^<]* report - 2800 24th St, 94110<\/h1>/);
    expect(treatmentReportEmail(request, 'SBR-1', submission, null, true)).toMatch(/<h1[^>]*>Updated Pestec /);
    for (const part of ['2 locations checked, 1 baited', 'Pestec also reported mosquito activity.', '1. Catch basin: Southeast corner', 'Example Blox, placed 8 oz, 2 oz eaten', 'Not baited', 'Debris', 'zite.so/baiting-requests/r1', 'Unreviewed']) expect(html).toContain(part);
    expect(html).toContain('Sample &lt;Tech&gt;');
  });
  it('links each place to its own pin, and falls back to the request pin', () => {
    const [first, second] = submission.locations;
    const links = (locations: Submission['locations'], from = request) =>
      [...treatmentReportEmail(from, 'SBR-1', { ...submission, locations }).matchAll(/query=([\d.,-]+)"/g)].map(match => match[1]);
    const own = { ...first!, latitude: 37.76, longitude: -122.41 };
    const none = { ...request, latitude: undefined, longitude: undefined };
    // The panel's link comes first, then one for each place.
    expect(links([own, second!])).toEqual(['37.75281,-122.40912', '37.76,-122.41', '37.75281,-122.40912']);
    expect(links([first!, second!])).toEqual(['37.75281,-122.40912']);
    expect(links([own])).toEqual(['37.76,-122.41']);
    expect(links([own, second!], none)).toEqual(['37.76,-122.41']);
    expect(links([first!, second!], none)).toEqual([]);
    expect(treatmentReportEmail(none, 'SBR-1', submission)).not.toContain('>Map<');
  });
  it('says the photos are in the app, not attached to the email', () => {
    const photos = [{ url: 'https://uploads.zite.com/a/1.jpg' }] as Submission['visit']['photos'];
    const html = treatmentReportEmail(request, 'SBR-1', { ...submission, visit: { ...submission.visit, photos } });
    expect(html).toContain('1 photo in the app');
    expect(html).not.toContain('attached');
  });
  it('says nothing about standing water at a burrow, where Pestec is not asked', () => {
    const card = (structureType: string) => treatmentReportEmail(request, 'SBR-1', { ...submission, locations: [place({ structureType, location: 'Tree well', baitProduct: 'Example Blox' })] });
    expect(card('Burrow')).not.toContain('Standing water');
    expect(card('Catch basin')).toContain('Not answered');
  });
  it('lists only the places with mosquitoes', () => {
    const html = pestecMosquitoEmail(request, 'SBR-1', submission);
    expect(html).toContain('Mosquitoes found at 1 location');
    expect(html).toContain('This is for your information.');
    // The level is said once: the red pill for High, bold for the rest.
    expect(html).toContain('>High level<');
    expect(html).not.toContain('<strong>High</strong>');
    const low = pestecMosquitoEmail(request, 'SBR-1', { ...submission, locations: [{ ...submission.locations[0]!, mosquitoLevel: 'Low' }] });
    expect(low).toContain('<strong>Low</strong>');
    expect(low).not.toContain('Low level');
    expect(html).not.toContain('Northwest corner');
    expect(html.split('Open in Google Maps')).toHaveLength(2);
  });
});
