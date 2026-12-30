import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { assignFollowUp, actOnFollowUp, loadFollowUps } from './site-follow-ups.server';
import { FOLLOW_UP_PRIORITIES } from './site-follow-ups';
export const getSiteFollowUps=signedInFn({method:'GET',description:'Loads supervisor assignments or the signed-in technician’s own follow-ups'})
  .handler(async({context})=>loadFollowUps(context.user));
export const createSiteFollowUp=signedInFn({method:'POST',description:'Creates a staff follow-up after supervisor confirmation'})
  .validator(z.object({siteId:z.string().uuid(),technicianId:z.string().min(1).max(256),reason:z.string().trim().min(1).max(2000),priority:z.enum(FOLLOW_UP_PRIORITIES),dueDate:z.iso.date(),confirmed:z.literal(true)}))
  .handler(async({data,context})=>assignFollowUp(data,context.user));
export const updateSiteFollowUp=signedInFn({method:'POST',description:'Starts, records findings, completes or cancels an authorized staff follow-up'})
  .validator(z.object({id:z.string().uuid(),action:z.enum(['start','findings','complete','cancel']),fingerprint:z.string().max(40000),notes:z.string().trim().max(4000).optional(),confirmed:z.literal(true)}))
  .handler(async({data,context})=>actOnFollowUp(data,context.user));
