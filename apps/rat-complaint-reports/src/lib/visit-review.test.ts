/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { canSetReview, mosquitoesToReview, shownReviewNote, visitReviewSchema } from './visit-review';

const ok = (value: unknown) => visitReviewSchema.safeParse(value).success;

describe('reviewing a Pestec report', () => {
  it('needs a note for follow-up only', () => {
    expect(ok({ visitId: 'v1', status: 'Reviewed' })).toBe(true);
    expect(ok({ visitId: 'v1', status: 'Needs follow-up' })).toBe(false);
    expect(ok({ visitId: 'v1', status: 'Needs follow-up', note: '  ' })).toBe(false);
    expect(ok({ visitId: 'v1', status: 'Needs follow-up', note: 'Call PG&E about the vault' })).toBe(true);
  });
  it('takes a trimmed note of up to 1000 characters', () => {
    const parse = (note: string) => visitReviewSchema.safeParse({ visitId: 'v1', status: 'Needs follow-up', note });
    expect(parse(`  ${'a'.repeat(1000)}  `).data?.note).toBe('a'.repeat(1000));
    expect(parse('a'.repeat(1001)).success).toBe(false);
  });
  it('lets anyone flag, but only a supervisor clear a flag', () => {
    expect(canSetReview('New', 'Needs follow-up', false)).toBe(true);
    expect(canSetReview('New', 'Reviewed', false)).toBe(true);
    expect(canSetReview('Needs follow-up', 'Needs follow-up', false)).toBe(true);
    expect([canSetReview('Needs follow-up', 'Reviewed', false), canSetReview('Needs follow-up', 'New', false)]).toEqual([false, false]);
    expect(canSetReview('Needs follow-up', 'Reviewed', true)).toBe(true);
  });
  it('shows a saved note only while the report is flagged or reviewed', () => {
    expect(shownReviewNote('Needs follow-up', 'Call PG&E')).toBe('Call PG&E');
    expect(shownReviewNote('Reviewed', 'Call PG&E')).toBe('Call PG&E');
    // Pestec editing a reviewed report sets it back to New, with the old note still saved.
    expect(shownReviewNote('New', 'Call PG&E')).toBe('');
    expect(shownReviewNote('Reviewed', null)).toBe('');
  });
});

const visit = (reviewStatus: string, mosquitoesSeen = 'Larvae') => ({ reviewStatus, locations: [{ mosquitoesSeen }] });

describe('the mosquito warning', () => {
  it('drops after review', () => {
    expect(mosquitoesToReview([visit('Reviewed')])).toBe(false);
    expect(mosquitoesToReview([visit('New', 'None')])).toBe(false);
    expect(mosquitoesToReview([visit('New', '')])).toBe(false);
    expect(mosquitoesToReview([visit('New')])).toBe(true);
    expect(mosquitoesToReview([visit('Reviewed'), visit('Needs follow-up')])).toBe(true);
  });
});
