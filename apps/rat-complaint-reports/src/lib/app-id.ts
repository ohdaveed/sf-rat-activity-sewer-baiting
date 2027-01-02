import { STAFF_APP_ID } from '@project/components/lib/app-ids';

// If the app gets a custom domain, change its address here first: no email is sent from any other address.

/** This app's id in Zite, used to list the people who can sign in to it. */
export const APP_ID = STAFF_APP_ID;
/** Where staff open this app. Links in staff emails use it. */
export const APP_URL = `https://${APP_ID}.zite.so`;
