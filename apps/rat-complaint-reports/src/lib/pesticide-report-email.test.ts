import { describe, expect, it } from 'bun:test';
import { monthBefore, pesticideReportEmail, type ReportedApplication } from './pesticide-report-email';

const item: ReportedApplication = {
  product: 'FourStar Briquet', registrationNumber: '83362-3-AA', amount: 1, unit: 'Briquets', appliedAt: '2026-12-11T03:55:00Z',
  location: '100 Test St', crossStreet: 'Sample Ave', zipCode: '94110',
};
const words = (html: string) => html.replace(/<style.*?<\/style>/s, '').replace(/<br>/g, ' / ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the monthly pesticide report', () => {
  it('covers the calendar month before, across a new year and a leap February', () => {
    expect(monthBefore('2027-01-08')).toEqual({ start: '2026-12-01', end: '2027-01-01', label: 'December 2026' });
    expect(monthBefore('2028-03-08')).toEqual({ start: '2028-02-01', end: '2028-03-01', label: 'February 2028' });
  });
  it('says what was applied, how much, when in San Francisco, and where', () => {
    const { subject, html } = pesticideReportEmail('December 2026', [item]);
    expect(subject).toBe('San Francisco pesticide report - December 2026');
    for (const part of ['1 application recorded', 'Dec 10, 2026, 7:55 PM', 'FourStar Briquet / 1 briquet / EPA Reg. No. 83362-3-AA', '100 Test St / Near Sample Ave / 94110']) expect(words(html)).toContain(part);
    expect(html).toContain('<th scope="col"');
  });
  it('shows what is missing instead of hiding it', () => {
    const { html } = pesticideReportEmail('December 2026', [item, { ...item, registrationNumber: '', amount: null, crossStreet: null, zipCode: null }]);
    for (const part of ['2 applications', 'EPA Reg. No. not recorded', 'Amount not recorded', 'No ZIP recorded']) expect(words(html)).toContain(part);
  });
  it('says that test and demo records are left out', () => {
    expect(words(pesticideReportEmail('December 2026', [item]).html)).toContain('Records at a location named TEST or DEMO are left out.');
    expect(words(pesticideReportEmail('December 2026', [item]).html)).toContain('Records whose ZIP code and map pin are both outside San Francisco are left out.');
  });
  it('still sends when nothing was applied, and escapes what people type', () => {
    expect(words(pesticideReportEmail('December 2026', []).html)).toContain('None were recorded in San Francisco');
    expect(pesticideReportEmail('December 2026', [{ ...item, location: '<img src=x>' }]).html).not.toContain('<img');
  });
});
