import { archiveTablesOn, zite } from './db.server';
import { ZiteError } from 'zitejs/start';
import { isSupervisor } from './access.server';
import { stringList } from './row-values';
import { encodeCatchBasinNotes, parseCatchBasinNotes } from './baiting-logic';
import { correctMosquito, mosquitoFormProblem, sameTime, toMosquitoAnswers, type MosquitoForm } from './mosquito-correction';
import { hasRats } from './pest-details';
import { isTreatmentFailure, readCorrections } from './pesticide';
import { sfDayOf } from './pestec-timing';

export type MosquitoCorrectionInput = {
  id: string;
  /** How many corrections the person saw, so two people can't overwrite each other. */
  seen: number;
  answers: MosquitoForm;
};

/** Changes the mosquito answers and keeps the old ones. Sends no email: the failure list and the map read the activity itself. */
export async function correctMosquitoReport(input: MosquitoCorrectionInput, user: { id: string; email: string; name?: string | null }) {
  const area = await zite.activityAreas.findOne({ id: input.id });
  const tags = parseCatchBasinNotes(area?.otherActivity);
  if (!area || (!area.mosquitoReportType && !tags.mosquitoLarvaeInCatchBasin)) throw new ZiteError('NOT_FOUND', 'This mosquito report no longer exists.');
  if (![area.addedBy ?? []].flat().includes(user.id) && !(await isSupervisor(user.email))) {
    throw new ZiteError('FORBIDDEN', 'Only the technician who logged it or a supervisor can correct this.');
  }
  const history = readCorrections(area.mosquitoCorrections);
  if (history.length !== input.seen) throw new ZiteError('CONFLICT', 'Someone else just corrected this. Close this and open it again.');
  const problem = mosquitoFormProblem(input.answers);
  if (problem) throw new ZiteError('BAD_REQUEST', problem);

  const saved = {
    observedAt: area.mosquitoObservedAt ? new Date(area.mosquitoObservedAt).toISOString() : '',
    standingWater: area.mosquitoStandingWater ?? '',
    waterSource: area.standingWaterSource ?? '',
    lifeStages: stringList(area.mosquitoLifeStage),
    level: area.mosquitoLevel ?? '',
    exactSpot: area.exactSpot ?? '',
  };
  const next = toMosquitoAnswers(input.answers);
  if (sameTime(saved.observedAt, next.observedAt)) next.observedAt = saved.observedAt;
  const corrections = correctMosquito(saved, next, history, { name: user.name?.trim() || user.email, at: new Date().toISOString() });
  if (!corrections) throw new ZiteError('BAD_REQUEST', 'Nothing was changed.');

  if (saved.exactSpot !== next.exactSpot) {
    // Deleted requests can leave their ids behind, so check that one still exists.
    const requests = await Promise.all([area.sewerBaitingRequests ?? []].flat().map(id => zite.sewerBaitingRequests.findOne({ id })));
    if (requests.some(Boolean)) throw new ZiteError('CONFLICT', 'This activity is on a baiting request, so where exactly can’t be changed. You can still correct the other answers.');
  }

  const pests = stringList(area.pestsObserved);
  const rats = hasRats(pests.length || !tags.mosquitoLarvaeInCatchBasin ? pests : ['Mosquitoes'], stringList(area.signsObserved));
  const isFailure = isTreatmentFailure(next.waterSource, next.lifeStages);
  await zite.activityAreas.update({
    id: area.id,
    record: {
      mosquitoObservedAt: next.observedAt,
      // A pin with rats keeps the day the rats were seen.
      ...(!rats && next.observedAt !== saved.observedAt && { dateObserved: sfDayOf(next.observedAt) }),
      mosquitoStandingWater: next.standingWater,
      standingWaterSource: next.waterSource || null,
      mosquitoLifeStage: next.lifeStages,
      mosquitoLevel: next.level,
      exactSpot: next.exactSpot || null,
      ...(!archiveTablesOn() && [area.treatmentSite ?? []].flat().length && (saved.exactSpot !== next.exactSpot || saved.waterSource !== next.waterSource) ? { treatmentSite: [] } : {}),
      // Older records say larvae only with a tag. Without the tag or this pest they would pass for rat activity.
      pestsObserved: pests.includes('Mosquitoes') ? pests : [...pests, 'Mosquitoes'],
      mosquitoReportType: area.mosquitoReportType || 'Field visit',
      otherActivity: encodeCatchBasinNotes({ ...tags, mosquitoLarvaeInCatchBasin: isFailure && next.lifeStages.includes('Larvae') }) || null,
      mosquitoCorrections: JSON.stringify(corrections),
    },
  });
  return { newFailure: isFailure && !(saved.lifeStages.length ? isTreatmentFailure(saved.waterSource, saved.lifeStages) : tags.mosquitoLarvaeInCatchBasin) };
}
