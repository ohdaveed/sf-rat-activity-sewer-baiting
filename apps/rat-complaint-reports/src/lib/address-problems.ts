import { z } from 'zod';

import { isAllowedPestecRecipient, RECIPIENT_RULE, STAFF_DOMAIN } from './pestec-recipients';

// The server's own check, so what it would refuse is caught here, before anyone is asked about replacing an address.
const isEmail = (email: string) => z.string().email().safeParse(email).success;
const NOT_AN_EMAIL = 'Enter a valid email address.';

/** Says what is wrong with a staff address, or nothing. */
export const staffAddressProblem = (email: string) => (!isEmail(email) ? NOT_AN_EMAIL : email.toLowerCase().endsWith(`@${STAFF_DOMAIN}`) ? '' : `Use an @${STAFF_DOMAIN} address.`);

/** Says what is wrong with an address for the Pestec recipients list, or nothing. */
export const recipientProblem = (email: string) => (!isEmail(email) ? NOT_AN_EMAIL : isAllowedPestecRecipient(email) ? '' : RECIPIENT_RULE);
