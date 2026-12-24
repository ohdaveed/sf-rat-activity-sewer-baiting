/** The server says a record doesn't exist, or isn't this person's to see. Trying again won't help. */
export const isMissingRecord = (error: unknown) =>
  error instanceof Error && /\bno such\b|\bnot found\b|no longer exists|invalid input syntax for type uuid/i.test(error.message);
