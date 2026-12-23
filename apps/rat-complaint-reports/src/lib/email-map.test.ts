import { describe, expect, it } from 'bun:test';
import { mapLines } from './email-map';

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
