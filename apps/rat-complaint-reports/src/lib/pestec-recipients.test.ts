import { expect, test } from 'bun:test';
import { isTestRecipient } from './pestec-recipients';

test('only staff and Mailtrap addresses count as test addresses', () => {
  for (const email of ['alex.rivera@sfdph.org', ' Alex.Rivera@SFDPH.org ', 'demo@inbox.mailtrap.io']) expect(isTestRecipient(email)).toBe(true);
  for (const email of ['team@pestecipm.com', 'a@notsfdph.org', 'a@sfdph.org.example.com', 'a@mail.sfdph.org']) expect(isTestRecipient(email)).toBe(false);
});
