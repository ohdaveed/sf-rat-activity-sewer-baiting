/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { BADGE_TONES, PILL_BASE, PILL_DOTS, PILL_TONES, isPillTone, type BadgeTone } from '@project/components/lib/badge-tones';
import { BAIT_EATEN_ORDER, UNRATED } from './pestec-dashboard.types';
import {
  ACTIVITY_BADGES, BAIT_EATEN_CHART_SERIES, DELIVERY_BADGES, PESTEC_BADGES, PUR_BADGES,
  baitEatenBadge, baitEatenLevel, complaintStatusTone, deliveryStatus, levelTone,
  pestecBadge, pestecStatus, pestecStatusLabel, pestecTone, requestStatusTone, someBaited, treatedTone,
} from './status';

const pillKeys = (family: Record<string, { tone: BadgeTone }>) => Object.entries(family).filter(([, spec]) => isPillTone(spec.tone)).map(([key]) => key).sort();

describe('pills and text', () => {
  it('draws a pill for three tones only, and text for the rest', () => {
    expect([...PILL_TONES]).toEqual(['danger', 'caution', 'test']);
    for (const [tone, cls] of Object.entries(BADGE_TONES)) expect(cls.startsWith(PILL_BASE)).toBe(isPillTone(tone as BadgeTone));
  });
  it('makes a pill white with an outline, on one line, with a dot of its own', () => {
    for (const cls of ['inline-flex', 'whitespace-nowrap', 'rounded-full', 'border', 'bg-pill', 'text-pill-foreground', 'text-xs', 'font-semibold']) expect(PILL_BASE.split(' ')).toContain(cls);
    expect(Object.keys(PILL_DOTS).sort()).toEqual([...PILL_TONES].sort());
    expect(new Set(Object.values(PILL_DOTS)).size).toBe(3);
    // Every pill has the same solid outline. Only the dot tells them apart.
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
    expect(pillKeys(PUR_BADGES)).toEqual(['needs_updating']);
    expect(pillKeys(ACTIVITY_BADGES)).toEqual([]);
  });
  it('shows a normal status as plain text and a finished one in gray', () => {
    expect([DELIVERY_BADGES.not_sent, DELIVERY_BADGES.sent, PESTEC_BADGES.awaiting, PESTEC_BADGES.to_review, PUR_BADGES.pending].map(spec => spec.tone)).toEqual(['plain', 'plain', 'plain', 'plain', 'plain']);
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
    for (const state of ['Overdue', 'Not confirmed', 'Could not treat']) expect(pestecTone(state)).toBe('danger');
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
