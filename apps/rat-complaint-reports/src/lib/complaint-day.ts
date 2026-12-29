import { z } from 'zod';

const MESSAGE = 'Enter a date like 12/26/2026.';

/** A real calendar day written YYYY-MM-DD, from 1900 on, like the date box. */
export const isComplaintDay = (value: string) => {
  if (!/^(19|2\d)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  // 2026-02-30 rolls over into March, so it doesn't come back the same.
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
};

export const complaintDay = z.string().refine(isComplaintDay, MESSAGE);
export const complaintDayOrBlank = z.string().trim().refine(value => value === '' || isComplaintDay(value), MESSAGE);
