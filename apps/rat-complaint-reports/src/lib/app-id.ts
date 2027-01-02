import { PESTEC_APP_ID, STAFF_APP_ID } from '@project/components/lib/app-ids';

// If either app gets a custom domain, change its address here first: no email is sent from an address not listed here.

/** This app's id in Zite, used to list the people who can sign in to it. */
export const APP_ID = STAFF_APP_ID;
/** Where staff open this app. Links in staff emails use it. */
export const APP_URL = `https://${APP_ID}.zite.so`;
/** Pestec's retired app. Kept only so email still refuses to send from an address that isn't known. */
export const PESTEC_APP_URL = `https://${PESTEC_APP_ID}.zite.so`;
