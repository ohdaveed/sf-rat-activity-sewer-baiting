import { z } from 'zod';
import { parseFlexibleDate } from './complaints-csv';

const MESSAGE = 'Enter a date like 12/26/2026.';

/** A real calendar day written YYYY-MM-DD. */
export const isComplaintDay = (value: string) => parseFlexibleDate(value) === value;

export const complaintDay = z.string().refine(isComplaintDay, MESSAGE);
export const complaintDayOrBlank = z.string().trim().refine(value => value === '' || isComplaintDay(value), MESSAGE);
