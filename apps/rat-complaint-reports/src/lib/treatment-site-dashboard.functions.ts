import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { confirmSiteLink, loadSiteDashboard, loadSiteTimeline, markSiteVerified } from './treatment-site-dashboard.server';

export const getTreatmentSiteDashboard=signedInFn({method:'GET',description:'Lists treatment sites and advisory review signals (supervisors only)'})
  .handler(async ({context})=>{return loadSiteDashboard(context.user);});
export const getTreatmentSiteTimeline=signedInFn({method:'GET',description:'Loads the linked activity and treatment history (supervisors only)'})
  .validator(z.object({id:z.string().uuid()}))
  .handler(async ({context,data})=>{return loadSiteTimeline(data.id,context.user);});
export const verifyTreatmentSite=signedInFn({method:'POST',description:'Verifies a physical treatment site after supervisor confirmation'})
  .validator(z.object({id:z.string().uuid(),fingerprint:z.string().max(10000),confirmed:z.literal(true)}))
  .handler(async ({context,data})=>{await markSiteVerified(data,context.user);return {ok:true};});
export const linkTreatmentSite=signedInFn({method:'POST',description:'Links a single unassigned report after supervisor confirmation'})
  .validator(z.object({kind:z.enum(['activity','contractor','request']),sourceId:z.string().uuid(),siteId:z.string().uuid(),fingerprint:z.string().max(10000),candidateFingerprint:z.string().max(10000),confirmed:z.literal(true)}))
  .handler(async ({context,data})=>{await confirmSiteLink(data,context.user);return {ok:true};});
