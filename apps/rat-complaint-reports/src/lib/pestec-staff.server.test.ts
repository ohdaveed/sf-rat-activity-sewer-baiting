/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

mock.module('zitejs/db', () => ({ zite: {} }));
const { REMOVABLE_CONTACT_TYPES } = await import('./pestec-staff.server');

describe('which addresses Settings can remove', () => {
  it('allows the mosquito alerts, daily summary and technician lists, and nothing else', () => {
    expect([...REMOVABLE_CONTACT_TYPES]).toEqual(['Mosquito alerts', 'Daily summary', 'Technician emails']);
    for (const type of ['Pestec', 'Always copied', 'Pestec replies']) expect(REMOVABLE_CONTACT_TYPES).not.toContain(type);
  });
});
