/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

mock.module('zitejs/db', () => ({ zite: {} }));
const { REMOVABLE_CONTACT_TYPES } = await import('./pestec-staff.server');

describe('which addresses Settings can remove', () => {
  it('allows the mosquito alerts and technician lists, and nothing else', () => {
    expect([...REMOVABLE_CONTACT_TYPES]).toEqual(['Mosquito alerts', 'Technician emails']);
    for (const type of ['Pestec', 'Always copied', 'Pestec replies', 'Daily summary']) expect(REMOVABLE_CONTACT_TYPES).not.toContain(type);
  });
});
