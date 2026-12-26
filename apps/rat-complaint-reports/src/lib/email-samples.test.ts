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
      const has = ['or call', 'href="tel:+14152523800"', '415-252-3800', 'Healthy Housing and Vector Control | 49 South Van Ness Ave, Suite 600, San Francisco, CA 94103', 'href="https://www.sf.gov/department-healthy-housing-and-vector-control"', '>sf.gov/hhvc</a>'].filter(part => html.includes(part)).length;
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
    for (const part of ['Repeat detection — Southwest corner catch basin: Live mosquitoes found 2 times in the past 12 months', 'Logged after the visit', '>None<']) expect(sample('failure-repeat').html).toContain(part);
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
    for (const part of ['Activity to review', 'Treatment failure notices to send', 'Overdue: no Pestec report', 'Not confirmed by Pestec', 'Pestec could not treat', 'Partly treated: locations not baited', 'The total counts it once.']) expect(sample('waiting-summary').html).toContain(part);
  });
  it('names the font on every table cell, which Outlook does not hand down from the page', () => {
    for (const { id, html } of samples) {
      const bare = (html.match(/<t[dh]\b[^>]*>/g) ?? []).filter(cell => !cell.includes("font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"));
      expect([id, bare]).toEqual([id, []]);
    }
  });
  it('sets its own white behind the text, so a dark mail app cannot put dark text on a dark page', () => {
    for (const { id, html } of samples) {
      const body = html.match(/<td class="hhvc-pad hhvc-bg hhvc-text"[^>]*>/)?.[0] ?? '';
      expect([id, body.includes('bgcolor="#ffffff"') && body.includes('background-color:#ffffff') && body.includes('color:#0b0c0c')]).toEqual([id, true]);
    }
  });
  it('has dark colors for every class it uses, and uses every class it has', () => {
    for (const { id, html } of samples) {
      const style = html.slice(html.indexOf('<style'), html.indexOf('</style>'));
      expect(style).toContain('@media (prefers-color-scheme:dark){');
      const defined = new Set(style.match(/\.hhvc-[a-z]+/g));
      const used = new Set((html.slice(html.indexOf('</style>')).match(/class="[^"]*"/g) ?? []).flatMap(item => item.match(/hhvc-[a-z]+/g) ?? []).map(name => `.${name}`));
      expect([id, [...used].filter(name => !defined.has(name))]).toEqual([id, []]);
    }
    const everyClass = new Set(samples.flatMap(({ html }) => html.slice(html.indexOf('</style>')).match(/hhvc-[a-z]+/g) ?? []));
    const style = samples[0].html.slice(samples[0].html.indexOf('<style'), samples[0].html.indexOf('</style>'));
    expect([...new Set(style.match(/hhvc-[a-z]+/g))].filter(name => !everyClass.has(name))).toEqual([]);
  });
  it('gives every text color in the email a dark partner, apart from white text on the navy and blue', () => {
    for (const { id, html } of samples) {
      const lone = (html.slice(html.indexOf('</style>')).match(/<(?!a class="button")[a-z0-9]+\b[^>]*[;"]color:#[0-9a-f]{6}[^>]*>/g) ?? [])
        .filter(tag => !/class="[^"]*hhvc-/.test(tag) && !/[;"]color:(#ffffff|#e9f1fe)/.test(tag));
      expect([id, lone]).toEqual([id, []]);
    }
  });
  it('stays far below the size where Gmail cuts an email off', () => {
    for (const { id, html } of samples) expect([id, html.length < 60_000]).toEqual([id, true]);
  });
  it('shows the sample in a page like the one Zite sends, which says light only', () => {
    expect(samplePage('<p>x</p>')).toContain('<meta name="color-scheme" content="light only">');
  });
  it('counts the places in the Pestec emails', () => {
    expect(sample('pestec-report').html).toContain('2 locations checked, 1 baited');
    expect(sample('pestec-mosquito').html).toContain('Mosquitoes found at 1 location');
  });
});
