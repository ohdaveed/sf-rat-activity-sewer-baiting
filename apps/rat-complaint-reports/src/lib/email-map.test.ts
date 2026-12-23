import { describe, expect, it } from 'bun:test';
import { basinPlace, mapLines, spotInWords } from './email-map';

const link = '<a href="https://www.google.com/maps/search/?api=1&amp;query=37.75,-122.42">Open in Google Maps</a>';

describe('the map part of an email', () => {
  it('gives the link, then the street address, then the coordinates', () => {
    expect(mapLines(37.75, -122.42, '2800 24th St')).toBe(`${link}<br>2800 24th St<br>37.75, -122.42`);
  });
  it('leaves out the address at a corner, and everything without a pin', () => {
    expect(mapLines(37.75, -122.42, '20th St and Valencia St')).toBe(`${link}<br>37.75, -122.42`);
    expect(mapLines(null, null, '2800 24th St')).toBe('');
  });
});

describe('the corner in an email', () => {
  it('spells the corner out', () => {
    expect(spotInWords('NW corner, by the bus stop')).toBe('Northwest corner, by the bus stop');
    expect(spotInWords('in front of the bus stop')).toBe('In front of the bus stop');
  });
  it('puts it in the sentence, and still says where when none was recorded', () => {
    expect(basinPlace('SE corner', '20th St and Valencia St')).toBe('a catch basin at the southeast corner of 20th St and Valencia St');
    expect(basinPlace('NW corner, NE corner', '100 Test St')).toBe('catch basins at the northwest corner and the northeast corner near 100 Test St');
    expect(basinPlace('East side', '100 Test St')).toBe('a catch basin at the east side near 100 Test St');
    expect(basinPlace('', '100 Test St')).toBe('a catch basin near 100 Test St');
    expect(basinPlace('', '')).toBe('a catch basin');
  });
});
