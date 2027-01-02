// Rules for the Review page that need no server: which tab opens, which records are from the demo,
// which location a pin is offered, and what a bulk send of treatment failure notices says afterwards.

/** Records made for the demo start with DEMO or TEST: "DEMO 27 - Ocean Ave", "TEST DEMO …", "DEMO-SBR-2026-00012". */
export const isDemoText = (...values: Array<string | null | undefined>) => values.some(value => /^\s*(?:demo|test)\b/i.test(value ?? ''));
