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
    submission: z.unknown(),
    updateVisitId: z.string().optional(),
    /** When the visit being corrected was last changed, as the page loaded it. Left out to replace it anyway. */
    basedOn: z.string().optional(),
  }))
  .handler(async ({ data }) => {
    const request = await requireLink(data.link);
    const result = data.updateVisitId
      ? await updatePestecTreatmentVisit({ request, visitId: data.updateVisitId, submission: data.submission, basedOn: data.basedOn })
      : await recordPestecVisit({ request, submission: data.submission, submissionKey: data.submissionKey, source: 'Link form' });
    if (result.conflict) return { status: 'conflict' as const, visitId: result.visitId, visitDate: result.visitDate };
    return { status: 'saved' as const, requestNumber: result.requestNumber, mosquitoAlert: result.mosquitoAlert };
  });

export const markPestecLinkOpened = publicFn({ method: 'POST', description: 'Records that Pestec opened a signed link, and their receipt when they tapped Confirm receipt' })
  .validator(z.object({ link: linkSchema, acknowledge: z.boolean().default(false) }))
  .handler(async ({ data }) => {
    const check = await checkLink(data.link);
    if (!check.ok) return { acknowledged: false };
    return recordLinkOpened(check.request, data.acknowledge);
  });
