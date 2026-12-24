/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { BADGE_BASE, BADGE_TONES } from '@project/components/lib/badge-tones';
import { BAIT_EATEN_ORDER, UNRATED } from './pestec-dashboard.types';
import {
  ACTIVITY_BADGES, BAIT_EATEN_CHART_SERIES, DELIVERY_BADGES, PESTEC_BADGES, PUR_BADGES,
  baitEatenBadge, baitEatenLevel, complaintStatusClass, complaintStatusTone, deliveryStatus, levelTone,
  pestecBadge, pestecStatus, pestecStatusClass, pestecStatusLabel, pestecTone, requestStatusClass, someBaited,
} from './status';

describe('badge shape', () => {
  it('gives every badge the same bordered pill that never wraps', () => {
    for (const cls of ['inline-flex', 'whitespace-nowrap', 'rounded-full', 'border', 'text-xs', 'font-semibold']) expect(BADGE_BASE.split(' ')).toContain(cls);
    for (const family of [DELIVERY_BADGES, PESTEC_BADGES, PUR_BADGES, ACTIVITY_BADGES]) {
      for (const spec of Object.values(family)) expect(spec.className).toBe(`${BADGE_BASE} ${BADGE_TONES[spec.tone]}`);
    }
  });
  it('gives every tone an outline, a fill and a text color from the tone tokens', () => {
    for (const tone of Object.values(BADGE_TONES)) {
      expect(tone).toMatch(/(^| )border-tone-\S+/);
      expect(tone).toMatch(/(^| )bg-(tone-\S+|card)( |$)/);
      expect(tone).toMatch(/(^| )text-tone-\S+/);
    }
  });
  it('keeps the dashed outline for a test send and for an answer that can’t be rated, and nothing else', () => {
    const dashed = Object.entries(BADGE_TONES).filter(([, cls]) => cls.includes('border-dashed')).map(([tone]) => tone);
    expect(dashed.sort()).toEqual(['test', 'unknown']);
    expect(DELIVERY_BADGES.test_send.tone).toBe('test');
    expect(PESTEC_BADGES.test_send.tone).toBe('test');
    expect(ACTIVITY_BADGES.unrated.tone).toBe('unknown');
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
    expect(pestecBadge('Treated')).toMatchObject({ label: 'Treated', tone: 'done' });
    expect(pestecBadge('Awaiting Pestec')).toMatchObject({ label: 'Awaiting Pestec', tone: 'outline' });
  });
  it('marks late and failed work in the danger tone, and a test send dashed', () => {
    for (const state of ['Overdue', 'Not confirmed', 'Could not treat']) expect(pestecTone(state)).toBe('danger');
    expect(pestecStatusClass('Test send')).toContain('border-dashed');
  });
  it('draws a state it doesn’t know as a plain tag', () => expect(pestecTone('Something new')).toBe('neutral'));
});

describe('bait eaten', () => {
  it('has a level for every answer Pestec can pick', () => {
    for (const answer of BAIT_EATEN_ORDER) expect(BAIT_EATEN_CHART_SERIES).toContain(baitEatenLevel(answer));
  });
  it('counts the three answers that say nothing about take as unrated', () => {
    for (const answer of UNRATED) expect(baitEatenLevel(answer)).toBe('unrated');
    expect(baitEatenLevel('')).toBe('unrated');
  });
  it('gives 76-100% and All gone one color but their own words', () => {
    expect(baitEatenBadge('76-100%')).toMatchObject({ label: '76–100% eaten', tone: 'critical' });
    expect(baitEatenBadge('All gone - station empty')).toMatchObject({ label: 'All gone', tone: 'critical' });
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
  it('runs Low, Moderate, High from cool to warm', () => {
    expect(['Low', 'Moderate', 'High', ''].map(levelTone)).toEqual(['low', 'caution', 'elevated', 'neutral']);
  });
  it('colors a complaint by who has to act next', () => {
    expect(['Open', 'Inspected', 'Request Sent', 'Closed', 'No Activity'].map(status => complaintStatusTone(status))).toEqual(['outline', 'review', 'info', 'neutral', 'neutral']);
    expect(complaintStatusClass('Open', true)).toBe(BADGE_TONES.neutral);
  });
  it('keeps a request with no activity as a plain tag', () => {
    expect(requestStatusClass('Not sent', false)).toBe(BADGE_TONES.neutral);
    expect(requestStatusClass('Sent to Pestec', true)).toBe(BADGE_TONES.info);
  });
});
