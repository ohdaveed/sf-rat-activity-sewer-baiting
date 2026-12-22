import { z } from 'zod';
import { publicFn } from 'zitejs/start';
import { linkSchema } from './pestec-form';
import { checkLink, listBaitProducts, listRequestSpots, listVisitsForRequest, loadRequestLocation, recordLinkOpened, recordPestecVisit, requireLink, toPublicRequest, updatePestecTreatmentVisit } from './pestec.server';
import { loadPestecResponses } from '../../../rat-complaint-reports/src/lib/pestec-staff.server';

// There is no list or search here: every function takes one request id plus its signature,
// and checks the signature before it reads anything.

export const getPestecRequest = publicFn({ method: 'GET', description: 'Loads the one baiting request a signed Pestec link names' })
  .validator(linkSchema)
  .handler(async ({ data }) => {
    const check = await checkLink(data);
    if (!check.ok) return { status: check.reason === 'expired' ? 'expired' as const : 'invalid' as const };
    const [baitProducts, spots, place, visits, allVisits] = await Promise.all([listBaitProducts(), listRequestSpots(check.request), loadRequestLocation(check.request), listVisitsForRequest(check.request.id), loadPestecResponses([check.request.id])]);
    return { status: 'ok' as const, request: { ...toPublicRequest(check.request), ...place, spots }, baitProducts, visits, allVisits };
  });

export const submitPestecVisit = publicFn({ method: 'POST', description: 'Saves a Pestec treatment visit for the request a signed link names' })
  .validator(z.object({
    link: linkSchema,
    submissionKey: z.string().uuid(),
    // Hidden field people never see; bots fill it in.
    website: z.string().max(500).optional().default(''),
    submission: z.unknown(),
    updateVisitId: z.string().optional(),
  }))
  .handler(async ({ data }) => {
    const request = await requireLink(data.link);
    if (data.website.trim()) {
      console.warn('Pestec form honeypot filled; submission discarded.');
      return { requestNumber: toPublicRequest(request).requestNumber, mosquitoAlert: false };
    }
    const result = data.updateVisitId
      ? await updatePestecTreatmentVisit({ request, visitId: data.updateVisitId, submission: data.submission, submissionKey: data.submissionKey })
      : await recordPestecVisit({ request, submission: data.submission, submissionKey: data.submissionKey, source: 'Link form' });
    return { requestNumber: result.requestNumber, mosquitoAlert: result.mosquitoAlert };
  });

export const markPestecLinkOpened = publicFn({ method: 'POST', description: 'Records that Pestec opened a signed link, and their receipt when they tapped Confirm receipt' })
  .validator(z.object({ link: linkSchema, acknowledge: z.boolean().default(false) }))
  .handler(async ({ data }) => {
    const check = await checkLink(data.link);
    if (!check.ok) return { acknowledged: false };
    return recordLinkOpened(check.request, data.acknowledge);
  });
