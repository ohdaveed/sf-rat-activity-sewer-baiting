/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

mock.module('zitejs/db', () => ({ zite: {} }));
const { REMOVABLE_CONTACT_TYPES, toPestecVisitView, toStaffVisitView } = await import('./pestec-staff.server');

describe('invoice-only treatment details', () => {
  it('keeps the invoice total and non-baited reason in staff history only', () => {
    const visit = { id: 'visit-1', invoiceBaitTotal: 12 } as never;
    const locations = [{ id: 'location-1', reasonNotBaited: 'Inaccessible' }] as never;
    const publicView = toPestecVisitView(visit, locations);
    const staffView = toStaffVisitView(visit, locations);
    expect(publicView).not.toHaveProperty('invoiceBaitTotal');
    expect(publicView.locations[0]).not.toHaveProperty('reasonNotBaited');
    expect(staffView).toMatchObject({ invoiceBaitTotal: 12, locations: [{ reasonNotBaited: 'Inaccessible' }] });
  });
});

describe('which addresses Settings can remove', () => {
  it('allows the mosquito alerts and technician lists, and nothing else', () => {
    expect([...REMOVABLE_CONTACT_TYPES]).toEqual(['Mosquito alerts', 'Technician emails']);
    for (const type of ['Pestec', 'Always copied', 'Pestec replies', 'Daily summary']) expect(REMOVABLE_CONTACT_TYPES).not.toContain(type);
  });
});
