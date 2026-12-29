import { STAGING_APP_IDS } from './staging-app-ids';

/**
 * The two apps' ids in this Zite workspace. Each workspace has its own version of this file: the one on GitHub
 * is staging's. In the live workspace, put the live apps' ids in quotes on both lines. Copying code to Zite must
 * never overwrite this file there.
 */
export const STAFF_APP_ID: string = STAGING_APP_IDS.staff;
export const PESTEC_APP_ID: string = STAGING_APP_IDS.pestec;
