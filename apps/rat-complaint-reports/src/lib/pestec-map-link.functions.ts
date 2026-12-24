import { signedInFn } from 'zitejs/start';
import { requireSupervisor } from './access.server';
import { loadMapLink, renewMapLink, turnOffMapLink } from './pestec-map-link.server';

// Supervisors only, reading included: anyone holding the link can open the map.

export const getPestecMapLink = signedInFn({ method: 'GET', description: 'Shows the shared Pestec map link (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'see the Pestec map link');
    return loadMapLink();
  });

export const renewPestecMapLink = signedInFn({ method: 'POST', description: 'Makes or replaces the shared Pestec map link; the old one stops working (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'change the Pestec map link');
    return renewMapLink();
  });

export const turnOffPestecMapLink = signedInFn({ method: 'POST', description: 'Turns off the shared Pestec map link (supervisors only)' })
  .handler(async ({ context }) => {
    await requireSupervisor(context.user, 'change the Pestec map link');
    return turnOffMapLink();
  });
