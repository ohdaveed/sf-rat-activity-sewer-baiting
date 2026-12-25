const SF_YEAR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric' });

/** Shows a stored YYYY-MM-DD date as "Dec 17", adding the year when it isn't this year in San Francisco. Anything else is shown as it is. */
export function formatDay(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const sameYear = match[1] === SF_YEAR.format(new Date());
  return date.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Shows the month of a stored YYYY-MM-DD date as "Dec", adding the year when it isn't this year in San Francisco. */
export function formatMonth(value: string): string {
  const [year, month] = value.split('-').map(Number);
  const name = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'short' });
  return String(year) === SF_YEAR.format(new Date()) ? name : `${name} ${year}`;
}

/** Shows a stored YYYY-MM-DD date as "Dec 17, 2026". Emails always give the year, because people read them later. */
export function formatFullDay(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return value ?? '';
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
