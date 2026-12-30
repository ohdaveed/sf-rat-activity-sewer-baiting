import { describe, expect, test } from 'bun:test';

import { recipientProblem, staffAddressProblem } from './address-problems';
import { RECIPIENT_RULE } from './pestec-recipients';

describe('what is wrong with an address typed in Settings', () => {
  test('an address the server would refuse is caught before anything is sent or asked', () => {
    for (const email of ['jane,doe@sfdph.org', 'jane..doe@sfdph.org', 'jane', '']) expect(staffAddressProblem(email)).toBe('Enter a valid email address.');
    for (const email of ['jane,doe@pestecipm.com', 'jane', '']) expect(recipientProblem(email)).toBe('Enter a valid email address.');
  });

  test('a real address on the wrong domain gets the rule for that list', () => {
    expect(staffAddressProblem('jane@example.com')).toBe('Use an @sfdph.org address.');
    expect(recipientProblem('jane@example.com')).toBe(RECIPIENT_RULE);
  });

  test('an allowed address has no problem', () => {
    expect(staffAddressProblem('jane.doe@sfdph.org')).toBe('');
    expect(recipientProblem('jane@pestecipm.com')).toBe('');
  });
});
