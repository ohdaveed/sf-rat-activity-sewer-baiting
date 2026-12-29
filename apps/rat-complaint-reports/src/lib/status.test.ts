/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { BADGE_TONES, PILL_BASE, PILL_DOTS, PILL_TONES, isPillTone, type BadgeTone } from '@project/components/lib/badge-tones';
import { BAIT_EATEN_ORDER, UNRATED } from './pestec-dashboard.types';
import {
  ACTION_ORDER, ACTIVITY_BADGES, BACKDATED_BADGE, BAIT_EATEN_CHART_SERIES, DELIVERY_BADGES, MAX_PILLS, NEEDS_FOLLOW_UP_BADGE, PESTEC_BADGES, PUR_BADGES, arrangeBadges,
  baitEatenBadge, baitEatenLevel, complaintStatusTone, deliveryStatus, levelTone,
  pestecBadge, pestecStatus, pestecStatusLabel, pestecTone, requestStatusTone, someBaited, treatedTone,
} from './status';

const pillKeys = (family: Record<string, { tone: BadgeTone }>) => Object.entries(family).filter(([, spec]) => isPillTone(spec.tone)).map(([key]) => key).sort();

describe('pills and text', () => {
  it('draws a pill for four tones only, and text for the rest', () => {
    expect([...PILL_TONES]).toEqual(['danger', 'caution', 'info', 'test']);
    for (const [tone, cls] of Object.entries(BADGE_TONES)) expect(cls.startsWith(PILL_BASE)).toBe(isPillTone(tone as BadgeTone));
  });
  it('makes a pill white with an outline, on one line, with a dot only when it asks for action', () => {
    for (const cls of ['inline-flex', 'whitespace-nowrap', 'rounded-full', 'border', 'bg-pill', 'text-pill-foreground', 'font-label', 'text-label-md']) expect(PILL_BASE.split(' ')).toContain(cls);
    // Urgent and warning pills have a dot. A label (Backdated) and a test pill have none.
    expect(Object.keys(PILL_DOTS).sort()).toEqual(['caution', 'danger']);
    expect(new Set(Object.values(PILL_DOTS)).size).toBe(2);
    // Every pill has the same solid outline.
    for (const tone of PILL_TONES) expect(BADGE_TONES[tone]).not.toContain('border-dashed');
  });
  it('gives a text status no fill, outline or padding', () => {
    for (const tone of ['plain', 'strong', 'quiet'] as const) expect(BADGE_TONES[tone]).not.toMatch(/(^| )(bg-|border|rounded|px-|py-)/);
    expect(BADGE_TONES.quiet).toContain('text-muted-foreground');
    expect(BADGE_TONES.strong).toContain('font-semibold');
  });
  it('keeps pills for exceptions: wrong, late, or off the normal path', () => {
    expect(pillKeys(DELIVERY_BADGES)).toEqual(['needs_resend', 'test_send']);
    expect(pillKeys(PESTEC_BADGES)).toEqual(['could_not_treat', 'not_confirmed', 'not_finished', 'overdue', 'test_send']);
    expect(pillKeys(PUR_BADGES)).toEqual(['blocked', 'needs_updating', 'pending']);
    expect(pillKeys(ACTIVITY_BADGES)).toEqual([]);
  });
  it('shows a normal status as plain text and a finished one in gray', () => {
    expect([DELIVERY_BADGES.not_sent, DELIVERY_BADGES.sent, PESTEC_BADGES.awaiting, PESTEC_BADGES.to_review].map(spec => spec.tone)).toEqual(['plain', 'plain', 'plain', 'plain']);
    expect([PESTEC_BADGES.completed, PESTEC_BADGES.closed, PUR_BADGES.added].map(spec => spec.tone)).toEqual(['quiet', 'quiet', 'quiet']);
  });
});

describe('delivery', () => {
  const sentAt = '2026-12-23T18:00:00Z';
  it('reads the stored status', () => {
    expect(deliveryStatus({ status: 'Not sent' })).toBe('not_sent');
    expect(deliveryStatus({ status: 'Sent to Pestec', sentToPestecAt: sentAt })).toBe('sent');
  });
  it('shows a test send only while nothing has reached Pestec', () => {
    expect(deliveryStatus({ status: 'Not sent', demoSentAt: sentAt, sentToPestecAt: '' })).toBe('test_send');
    expect(deliveryStatus({ status: 'Sent to Pestec', demoSentAt: sentAt, sentToPestecAt: sentAt })).toBe('sent');
  });
  it('puts a resend first, whatever was sent before', () => {
    expect(deliveryStatus({ status: 'Sent to Pestec', sentToPestecAt: sentAt, needsResend: true })).toBe('needs_resend');
  });
  it('uses the labels staff already filter by', () => {
    expect(Object.values(DELIVERY_BADGES).map(spec => spec.label)).toEqual(['Not sent', 'Sent to Pestec', 'Needs resend', 'Test send']);
  });
});

describe('Pestec status', () => {
  it('says whether an unfinished request was partly treated', () => {
    expect(pestecStatusLabel('Responded', someBaited([{ locations: [{ treated: 'Not baited' }, { treated: 'Baited' }] }]))).toBe('Partly treated');
    expect(pestecStatusLabel('Responded', someBaited([{ locations: [{ treated: 'Not baited' }] }]))).toBe('Not finished');
  });
  it('leaves the other statuses alone', () => {
    expect(pestecStatusLabel('Could not treat')).toBe('Could not treat');
    expect(pestecStatusLabel('Treated', true)).toBe('Treated');
  });
  it('has a key for every state the app works out', () => {
    for (const state of ['Overdue', 'Not confirmed', 'Awaiting Pestec', 'Could not treat', 'Responded', 'Treated', 'Closed', 'Test send']) expect(pestecStatus(state)).not.toBeNull();
  });
  it('keeps the words on screen for stored values', () => {
    expect(pestecBadge('Responded')).toMatchObject({ label: 'Not finished', tone: 'caution' });
    expect(pestecBadge('Responded', true)).toMatchObject({ label: 'Partly treated', tone: 'caution' });
    expect(pestecBadge('Treated')).toMatchObject({ label: 'Treated', tone: 'quiet' });
    expect(pestecBadge('Awaiting Pestec')).toMatchObject({ label: 'Awaiting Pestec', tone: 'plain' });
  });
  it('marks late and failed work in the danger tone, and a test send in the test tone', () => {
    for (const state of ['Overdue', 'Could not treat']) expect(pestecTone(state)).toBe('danger');
    // Not confirmed is a warning. It turns into Overdue, which is urgent, once the deadline passes.
    expect(pestecTone('Not confirmed')).toBe('caution');
    expect(pestecTone('Test send')).toBe('test');
  });
  it('draws a state it doesn’t know as gray text', () => expect(pestecTone('Something new')).toBe('quiet'));
  it('flags a point Pestec did not bait, and lets a baited one rest', () => {
    expect(treatedTone('Not baited')).toBe('caution');
    expect(treatedTone('Baited')).toBe('quiet');
  });
});

describe('bait eaten', () => {
  it('has a level for every answer Pestec can pick', () => {
    for (const answer of BAIT_EATEN_ORDER) expect(BAIT_EATEN_CHART_SERIES).toContain(baitEatenLevel(answer));
  });
  it('counts the three answers that say nothing about take as unrated', () => {
    for (const answer of UNRATED) expect(baitEatenLevel(answer)).toBe('unrated');
    expect(baitEatenLevel('')).toBe('unrated');
  });
  it('gives 76-100% and All gone their own words, both bold as heavy bait take', () => {
    expect(baitEatenBadge('76-100%')).toEqual({ label: '76–100% eaten', tone: 'strong' });
    expect(baitEatenBadge('All gone - station empty')).toEqual({ label: 'All gone', tone: 'strong' });
    expect(baitEatenBadge('51-75%').tone).toBe('strong');
    expect(baitEatenBadge('26-50%').tone).toBe('plain');
  });
  it('lists each chart level once, with a fill and an outline', () => {
    expect([...BAIT_EATEN_CHART_SERIES].sort() as string[]).toEqual(Object.keys(ACTIVITY_BADGES).sort());
    for (const spec of Object.values(ACTIVITY_BADGES)) {
      expect(spec.fillHex).toMatch(/^#[0-9a-f]{6}$/);
      expect(spec.strokeHex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(new Set(Object.values(ACTIVITY_BADGES).map(spec => spec.fillHex)).size).toBe(6);
  });
});

describe('levels and complaints', () => {
  it('shows a level as text, with only High in bold', () => {
    expect(['Low', 'Moderate', 'High', ''].map(levelTone)).toEqual(['plain', 'plain', 'strong', 'quiet']);
  });
  it('shows a complaint that is on its way as plain text and one that is over in gray', () => {
    expect(['Open', 'Inspected', 'Request Sent', 'Closed', 'No Activity'].map(status => complaintStatusTone(status))).toEqual(['plain', 'plain', 'plain', 'quiet', 'quiet']);
    expect(complaintStatusTone('Open', true)).toBe('quiet');
  });
  it('keeps a request with no activity gray', () => {
    expect(requestStatusTone('Not sent', false)).toBe('quiet');
    expect(requestStatusTone('Sent to Pestec', true)).toBe('plain');
  });
});

describe('status tiers', () => {
  it('puts each status in the tier from David’s sheet', () => {
    expect([DELIVERY_BADGES.needs_resend, PESTEC_BADGES.overdue, PESTEC_BADGES.could_not_treat, NEEDS_FOLLOW_UP_BADGE].map(spec => spec.tone)).toEqual(['danger', 'danger', 'danger', 'danger']);
    expect([PUR_BADGES.pending, PUR_BADGES.needs_updating, PESTEC_BADGES.not_confirmed, PESTEC_BADGES.not_finished, pestecBadge('Responded', true)].map(spec => spec.tone)).toEqual(['caution', 'caution', 'caution', 'caution', 'caution']);
    expect(BACKDATED_BADGE).toEqual({ label: 'Backdated', tone: 'info' });
    expect([DELIVERY_BADGES.test_send.tone, PESTEC_BADGES.test_send.tone]).toEqual(['test', 'test']);
  });
});

describe('arrangeBadges: the order on one record, and at most two pills', () => {
  const pill = (label: string, tone: BadgeTone) => ({ label, tone });
  const [test, overdue, partly, resend, noLink, backdated, added] = [
    PESTEC_BADGES.test_send, PESTEC_BADGES.overdue, pill('Partly treated', 'caution'), pill('Edited: resend', 'danger'), pill('No link: resend', 'danger'), BACKDATED_BADGE, PUR_BADGES.added,
  ];
  const labels = (specs: Parameters<typeof arrangeBadges>[0]) => { const { pills, text } = arrangeBadges(specs); return [pills.map(spec => spec.label), text.map(spec => spec.label)]; };

  it('never shows more than two pills', () => {
    expect(MAX_PILLS).toBe(2);
    expect(arrangeBadges([test, overdue, partly, resend, backdated]).pills).toHaveLength(2);
  });
  it('shows two actions when there is no test pill, the more pressing first', () => {
    expect(labels([partly, overdue])).toEqual([['Overdue', 'Partly treated'], []]);
  });
  it('puts a test pill first and never hides it, leaving room for one action', () => {
    expect(labels([overdue, partly, test])).toEqual([['Test send', 'Overdue'], ['Partly treated']]);
    expect(labels([resend, overdue, test])).toEqual([['Test send', 'Edited: resend'], ['Overdue']]);
  });
  it('follows the order: resend, could not treat, overdue, follow-up, then the yellow ones', () => {
    expect([...ACTION_ORDER]).toEqual(['Needs resend', 'Edited: resend', 'No link: resend', 'May be sent: resend', 'Could not treat', 'Overdue', 'Needs follow-up', 'Not finished', 'PUR needs updating', 'Not in PUR yet', 'Needs updating', 'Partly treated', 'Not confirmed', 'Mosquito larvae']);
    const all = [PESTEC_BADGES.not_confirmed, partly, PUR_BADGES.pending, PUR_BADGES.needs_updating, PESTEC_BADGES.not_finished, NEEDS_FOLLOW_UP_BADGE, overdue, PESTEC_BADGES.could_not_treat, noLink];
    const order = (specs: typeof all): string[] => (specs.length ? [arrangeBadges(specs).pills[0].label, ...order(specs.filter(spec => spec !== arrangeBadges(specs).pills[0]))] : []);
    expect(order(all)).toEqual(['No link: resend', 'Could not treat', 'Overdue', 'Needs follow-up', 'Not finished', 'PUR needs updating', 'Not in PUR yet', 'Partly treated', 'Not confirmed']);
  });
  it('puts any red status ahead of any yellow one, listed or not', () => {
    expect(labels([PUR_BADGES.needs_updating, pill('Something new and red', 'danger')])[0]).toEqual(['Something new and red', 'PUR needs updating']);
  });
  it('makes Backdated a pill only when no action is shown', () => {
    expect(labels([backdated, added])).toEqual([['Backdated'], ['Added to PUR']]);
    expect(labels([test, backdated])).toEqual([['Test send', 'Backdated'], []]);
    expect(labels([PUR_BADGES.pending, backdated])).toEqual([['Not in PUR yet'], ['Backdated']]);
  });
  it('turns what does not fit into plain text, after the text that was there, and keeps its other fields', () => {
    const { pills, text } = arrangeBadges([{ ...added, state: 'added' }, { ...test, state: 'test' }, { ...overdue, state: 'late' }, { ...partly, state: 'partly' }]);
    expect(pills.map(spec => spec.state)).toEqual(['test', 'late']);
    expect(text).toEqual([{ label: 'Added to PUR', tone: 'quiet', state: 'added' }, { label: 'Partly treated', tone: 'plain', state: 'partly' }]);
  });
  it('skips empty entries', () => expect(labels([null, false, undefined, overdue])).toEqual([['Overdue'], []]));
});
