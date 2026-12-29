/** The two apps' ids in the staging workspace. The same in every workspace: app-ids.ts is the one that differs. */
export const STAGING_APP_IDS = { staff: '4zm1c9duzo', pestec: '8egyt2wsfk' } as const;

/** True when one id is still staging's and the other isn't, so someone changed only half of app-ids.ts. */
export const isHalfChanged = (staff: string, pestec: string) => (staff === STAGING_APP_IDS.staff) !== (pestec === STAGING_APP_IDS.pestec);
