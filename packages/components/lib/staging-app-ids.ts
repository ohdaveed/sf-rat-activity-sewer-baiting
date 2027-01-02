/**
 * The app ids in the staging workspace. The same in every workspace: app-ids.ts is the one that differs.
 * Pestec's app is retired and nothing uses its id, but each workspace's app-ids.ts still reads it from here.
 */
export const STAGING_APP_IDS = { staff: '4zm1c9duzo', pestec: '8egyt2wsfk' } as const;
