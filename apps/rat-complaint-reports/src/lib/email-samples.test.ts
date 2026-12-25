import { describe, expect, it } from 'bun:test';
import { emailSamples, SAMPLE_IDS, samplePage } from './email-samples';

const samples = emailSamples(new Date('2026-12-20T20:00:00Z'));
const sample = (id: string) => samples.find(item => item.id === id)!;

describe('the email samples', () => {
  it('shows the two staff notices without Pestec’s buttons', () => {
    expect(sample('staff-sent').subject).toContain('Baiting request sent to Pestec');
    expect(sample('staff-confirmed').subject).toContain('Pestec confirmed receipt');
    for (const id of ['staff-sent', 'staff-confirmed']) expect(sample(id).html).not.toContain('Report treatment results');
  });
  it('gives Pestec the office phone, address and website, and leaves them off staff emails', () => {
    for (const { id, to, html } of samples) {
      const has = ['or call', 'href="tel:+14152523800"', '415-252-3800', 'Office: 49 South Van Ness Ave, Suite 600, San Francisco, CA 94103', 'href="https://www.sf.gov/department-healthy-housing-and-vector-control"', '>sf.gov/hhvc</a>'].filter(part => html.includes(part)).length;
      expect([id, has]).toEqual([id, to === 'Pestec' ? 6 : 0]);
    }
  });
  it('has one filled sample for each id, with no gaps in the text', () => {
    expect(samples.map(item => item.id)).toEqual([...SAMPLE_IDS]);
    for (const { id, subject, html } of samples) {
      expect(`${subject} ${html}`).not.toMatch(/undefined|null|NaN|Invalid Date|\[object/);
      // The weekday summary is counts only, with no place in it.
      if (id === 'waiting-summary') continue;
      // The monthly report covers many places, so its subject names the month.
      const where = id === 'baiting-intersection' ? 'Sample St & Example Ave' : '100 Sample St';
      expect(subject).toContain(id === 'pesticide-report' ? 'November 2026' : where);
      expect(html).toContain(where.replace('&', '&amp;'));
    }
  });
  it('shows what changed in the repeat request', () => {
    for (const part of ['What’s different this time', 'The problem was fixed', 'This is a second request for']) expect(sample('baiting-repeat').html).toContain(part);
    expect(sample('baiting-request').html).not.toContain('What’s different this time');
  });
  it('gives each catch basin at an intersection its own row', () => {
    const { html } = sample('baiting-intersection');
    expect(html).toContain('We found rodent activity at the locations below.');
    expect(html).toContain('3 catch basins');
    for (const part of ['Where to treat (3)', '3. Catch basin', 'Northwest corner', 'Northeast corner', 'Southwest corner']) expect(html).toContain(part);
  });
  it('shows each version of the mosquito email', () => {
    expect(sample('mosquito-applied').html).toContain('Applied Dec 19, 2026, 10:45 AM');
    expect(sample('mosquito-applied').html).not.toContain('Action needed');
    expect(sample('mosquito-action').html).toContain('Action needed');
    expect(sample('mosquito-info').html).toContain('for your information');
    expect(sample('mosquito-info').html).not.toContain('Action needed');
  });
  it('shows the EPA number, time and repeat strip in the notices to Pestec', () => {
    for (const part of ['EPA Reg. No. 00000-0-SAMPLE', 'Applied Dec 19, 2026, 10:45 AM']) expect(sample('failure-notice').html).toContain(part);
    for (const part of ['Repeat catch basin — Southwest corner', 'Backdated Entry', '>None<']) expect(sample('failure-repeat').html).toContain(part);
  });
  it('turns off every link in the preview and keeps the words', () => {
    for (const { id, html } of samples) {
      const page = samplePage(html);
      expect(page).not.toMatch(/<a\b[^>]*\shref=/);
      if (id !== 'pesticide-report' && id !== 'waiting-summary') expect(page).toContain('Google Maps');
    }
  });
  it('shows the weekday summary with every line and the overlap note', () => {
    expect(sample('waiting-summary').subject).toBe('7 items waiting - SF Vector Activity and Treatment Tracker');
    for (const part of ['Activity to review', 'Treatment failures to send', 'Overdue: no report', 'Not confirmed by Pestec', 'Pestec could not treat', 'Partly treated: places not baited', 'counts once']) expect(sample('waiting-summary').html).toContain(part);
  });
  it('counts the places in the Pestec emails', () => {
    expect(sample('pestec-report').html).toContain('2 locations checked, 1 baited');
    expect(sample('pestec-mosquito').html).toContain('Mosquitoes detected at 1 location');
  });
});
