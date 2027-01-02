import { describe, expect, it } from 'bun:test';
import { spotInWords } from './email-map';

const link = '<a href="https://www.google.com/maps/search/?api=1&amp;query=37.75,-122.42">Open in Google Maps</a>';

describe('the corner in an email', () => {
  it('spells the corner out', () => {
    expect(spotInWords('NW corner, by the bus stop')).toBe('Northwest corner, by the bus stop');
    expect(spotInWords('in front of the bus stop')).toBe('In front of the bus stop');
  });
});
