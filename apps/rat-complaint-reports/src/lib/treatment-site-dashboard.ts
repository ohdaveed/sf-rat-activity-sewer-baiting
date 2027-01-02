import { activitySiteCandidate, contractorSiteCandidate, possibleSiteDuplicate, sameSiteEvidence, siteDistance, REVIEW_DISTANCE_M, type SiteCandidate, type SiteRow } from './treatment-site';
import { hasRats } from './pest-details';
import { isTreatmentFailure } from './pesticide';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';
import { addDays, calendarDay } from './treatment-failures';
import { sfDayOf } from './pestec-timing';

export type LinkIds = string | string[] | null | undefined;
export const linkIds = (x: LinkIds): string[] => [x ?? []].flat().filter(Boolean);
export type RegistrySite = SiteRow & { verifiedAt?: string | null; gpsAccuracyM?: number | null };
export type ActivityEvidence = Parameters<typeof activitySiteCandidate>[0] & { id: string; treatmentSite?: LinkIds; sewerBaitingRequests?: LinkIds; dateObserved?: string | null; loggedAt?: string | null; pestsObserved?: string[]; signsObserved?: string[]; mosquitoLifeStage?: string[]; otherActivity?: string | null; activityLevel?: string | null; treatmentActions?: string[] };
export type ContractorEvidence = Parameters<typeof contractorSiteCandidate>[0] & { id: string; treatmentSite?: LinkIds; baitingRequest?: LinkIds; visit?: LinkIds; treatedAt?: string | null; treated?: string | null; obstructed?: boolean | null; evidenceOfActivity?: string[]; baitProduct?: string | null; baitPlaced?: number | null; baitConsumed?: number | null; mosquitoLevel?: string | null; standingWater?: string | null; baitUnit?: string | null; baitEaten?: string | null; mosquitoesSeen?: string | null };
export type RequestEvidence = { id: string; targetSites?: LinkIds; relatedOnly?: boolean; sourceType?: string | null; exactSpot?: string | null; locationOfSewer?: string | null; latitude?: number | null; longitude?: number | null; dateActivityObserved?: string | null; sentToPestecAt?: string | null; createdAt?: string | null; requestNumber?: string | null; pestecStatus?: string | null; status?: string | null };
export type VisitEvidence = { id: string; dateResponded?: string | null; submittedAt?: string | null; visitType?: string | null; reviewStatus?: string | null };
export type FailureEvidence = { id: string; activity?: LinkIds; status?: string | null; noticeNumber?: string | null; resolvedAt?: string | null; sentAt?: string | null };
export type ApplicationEvidence = { id: string; activity?: LinkIds; pestecTreatmentLocation?: LinkIds; product?: string | null; amount?: number | null; unit?: string | null; appliedAt?: string | null; enteredByMistake?: boolean | null };
export type ReviewKind = 'activity' | 'contractor' | 'request';
export type ReviewSource = { kind: ReviewKind; id: string; candidate: SiteCandidate; day: string; matches: ReviewMatch[]; unresolvedNearby: number };
export type ReviewMatch = { siteId: string; description: string; identityStatus: string; distanceM: number | null; exact: boolean; canLink: boolean };
export type SitePair = { a: string; b: string; distanceM: number | null; reason: string };
export type SiteSummary = { id: string; description: string; reference: string; type: string; status: string; externalId: string; latitude: number | null; longitude: number | null; accuracy: number | null; verifiedAt: string; fingerprint: string; activities: number; treatments: number; requests: number; recentRatDays: number; openFailures: number; latestDay: string; reasons: string[] };
export type TimelineEvent = { id: string; kind: 'Activity' | 'Pestec visit' | 'Baiting request' | 'Pesticide application' | 'Mosquito activity notice'; day: string; title: string; description: string; status: string };
export type SiteDashboard = { sites: SiteSummary[]; review: ReviewSource[]; pairs: SitePair[]; asOf: string };
export type RegistryData = { sites: RegistrySite[]; activity: ActivityEvidence[]; contractor: ContractorEvidence[]; requests: RequestEvidence[]; visits: VisitEvidence[]; failures: FailureEvidence[] };

const dayAt = (x?: string | null) => x && Number.isFinite(Date.parse(x)) ? sfDayOf(x) : '';
export const activityDay = (row: ActivityEvidence) => calendarDay(row.dateObserved) || dayAt(row.loggedAt);
export const visitDay = (row: ContractorEvidence, visit?: VisitEvidence) => dayAt(row.treatedAt) || calendarDay(visit?.dateResponded) || dayAt(visit?.submittedAt);
export const requestDay = (row: RequestEvidence) => dayAt(row.sentToPestecAt) || calendarDay(row.dateActivityObserved) || dayAt(row.createdAt);
export const siteLabel = (type: string) => type === 'Burrow' ? 'Tree well burrow' : type || 'Type not recorded';
export const siteFingerprint = (site: RegistrySite) => JSON.stringify([site.id, site.siteReference ?? '', site.siteType ?? '', site.addressOrDescription ?? '', site.externalStructureId ?? '', site.latitude ?? null, site.longitude ?? null, site.gpsAccuracyM ?? null, site.identityStatus ?? '']);
export const physicalSite = (site: SiteRow): SiteCandidate | undefined => {
  if (!site.siteType || !['Catch basin','Sewer manhole','Burrow','PG&E vault','Tire','Container','Other standing water'].includes(site.siteType) || !site.siteReference || typeof site.latitude !== 'number' || typeof site.longitude !== 'number' || !Number.isFinite(siteDistance(site, site))) return undefined;
  return { siteReference: site.siteReference, siteType: site.siteType, addressOrDescription: site.addressOrDescription ?? '', externalStructureId: site.externalStructureId ?? undefined, latitude: site.latitude, longitude: site.longitude };
};
export function canReviewLink(candidate: SiteCandidate, site: SiteRow) {
  return ['Provisional', 'Verified'].includes(site.identityStatus ?? '') && possibleSiteDuplicate(candidate, site) && siteDistance(candidate, site) <= REVIEW_DISTANCE_M;
}
export const requestCandidate = (row: RequestEvidence) => activitySiteCandidate({ location: row.locationOfSewer, treatmentPoint: row.sourceType, exactSpot: row.exactSpot, latitude: row.latitude, longitude: row.longitude });
const candidateFor = (kind: ReviewKind, row: ActivityEvidence | ContractorEvidence | RequestEvidence) => kind === 'activity' ? activitySiteCandidate(row as ActivityEvidence) : kind === 'contractor' ? contractorSiteCandidate(row as ContractorEvidence) : requestCandidate(row as RequestEvidence);
export { candidateFor };
const mostRecent = (days: string[]) => days.filter(Boolean).sort().at(-1) ?? '';
const listText = (values?: string[]) => (values ?? []).filter(Boolean).join(', ');
const parts = (...items: (string | null | undefined | false)[]) => items.filter(Boolean).join(' · ');

const failureFor = (row: ActivityEvidence, failures: Map<string, FailureEvidence>) => {
  const f = failures.get(row.id);
  const active = row.mosquitoLifeStage?.length ? isTreatmentFailure(row.standingWaterSource ?? '', row.mosquitoLifeStage) : (row.otherActivity ?? '').includes(MOSQUITO_LARVAE_CATCH_BASIN_TAG);
  if (!active && !f) return undefined;
  const status = f?.status ?? 'Waiting';
  return { id: f?.id ?? row.id, status, active: Boolean(active && (status === 'Waiting' || status === 'Sent')), notice: f?.noticeNumber ?? '', date: activityDay(row) };
};
const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map(r => [r.id, r]));
const index = <T>(rows: T[], keys: (r: T) => string[]) => {
  const out = new Map<string,T[]>();
  for (const row of rows) for (const id of new Set(keys(row))) { const group = out.get(id) ?? []; group.push(row); out.set(id, group); }
  return out;
};
export function summarizeRegistry(data: RegistryData, today: string): SiteDashboard {
  const visits = byId(data.visits);
  const failures = new Map(data.failures.flatMap(row => linkIds(row.activity).map(id => [id, row] as const)));
  const aBy = index(data.activity, row => linkIds(row.treatmentSite)), cBy = index(data.contractor, row => linkIds(row.treatmentSite)), rBy = index(data.requests, row => linkIds(row.targetSites));
  const cutoff = addDays(today,-89);
  const sites = data.sites.map(site => {
    const activity = aBy.get(site.id) ?? [], contractor = cBy.get(site.id) ?? [], requests = rBy.get(site.id) ?? [];
    const dated = contractor.map(row => ({ row, visit: visits.get(linkIds(row.visit)[0]!), day: visitDay(row, visits.get(linkIds(row.visit)[0]!)) })).sort((a,b) => b.day.localeCompare(a.day) || b.row.id.localeCompare(a.row.id));
    const staffRatDays = activity.filter(r => !r.noActivityObserved && Boolean(r.pestsObserved?.length || r.signsObserved?.length) && hasRats(r.pestsObserved ?? [], r.signsObserved ?? [])).map(activityDay);
    const contractorRatDays = dated.filter(({row}) => (row.evidenceOfActivity??[]).some(e=>['Bait eaten','Gnawing','Droppings','Rub marks','Live rodent','Dead rodent','Burrows'].includes(e))).map(v=>v.day);
    const ratDays = new Set([...staffRatDays,...contractorRatDays].filter(d => d && d >= cutoff && d <= today));
    const openFailures = activity.filter(row => failureFor(row, failures)?.active).length;
    const reasons: string[] = [];
    if (ratDays.size >= 2) reasons.push('Rodent activity on '+ratDays.size+' days in the past 90 days');
    if (openFailures) reasons.push(openFailures+' open mosquito activity '+(openFailures===1?'notice':'notices'));
    if (dated.some(v => v.visit?.reviewStatus === 'Needs follow-up')) reasons.push('Pestec visit marked needs follow-up');
    const latestDay = dated[0]?.day;
    if (latestDay && dated.some(v => v.day===latestDay && v.visit?.visitType && v.visit.visitType!=='Inspection only' && (v.row.treated==='Not baited'||v.row.obstructed))) reasons.push('Not baited or obstructed on latest Pestec treatment day');
    if (site.identityStatus === 'Retired') reasons.length = 0;
    return { id: site.id, description: site.addressOrDescription || 'Location not recorded', reference: site.siteReference ?? '', type: site.siteType ?? '', status: site.identityStatus ?? '', externalId: site.externalStructureId ?? '', latitude: site.latitude ?? null, longitude: site.longitude ?? null, accuracy: site.gpsAccuracyM ?? null, verifiedAt: dayAt(site.verifiedAt), fingerprint: siteFingerprint(site), activities: activity.length, treatments: contractor.length, requests: requests.length, recentRatDays: ratDays.size, openFailures, latestDay: mostRecent([...activity.map(activityDay), ...dated.map(d=>d.day), ...requests.map(requestDay)]), reasons };
  }).sort((a,b) => Number(b.reasons.length>0)-Number(a.reasons.length>0) || b.latestDay.localeCompare(a.latestDay) || a.description.localeCompare(b.description));
  const inputs: Omit<ReviewSource,'matches'|'unresolvedNearby'>[] = [];
  for (const r of data.activity) { const candidate = !linkIds(r.treatmentSite).length && activitySiteCandidate(r); if (candidate) inputs.push({kind:'activity',id:r.id,candidate,day:activityDay(r)}); }
  for (const r of data.contractor) { const candidate = !linkIds(r.treatmentSite).length && contractorSiteCandidate(r); if (candidate) inputs.push({kind:'contractor',id:r.id,candidate,day:visitDay(r,visits.get(linkIds(r.visit)[0]!))}); }
  for (const r of data.requests) { const candidate = !linkIds(r.targetSites).length && requestCandidate(r); if (candidate) inputs.push({kind:'request',id:r.id,candidate,day:requestDay(r)}); }
  const review = inputs.map(row => ({
    ...row,
    matches: data.sites.filter(site => possibleSiteDuplicate(row.candidate,site)).map(site => {
      const distance = siteDistance(row.candidate,site);
      return {siteId:site.id,description:site.addressOrDescription??'Location not recorded',identityStatus:site.identityStatus??'',distanceM:Number.isFinite(distance)?Math.round(distance):null,exact:sameSiteEvidence(row.candidate,site),canLink:canReviewLink(row.candidate,site)};
    }).sort((a,b)=>Number(b.canLink)-Number(a.canLink)||Number(b.exact)-Number(a.exact)||(a.distanceM??Infinity)-(b.distanceM??Infinity)),
    unresolvedNearby: inputs.filter(other => other!==row && possibleSiteDuplicate(row.candidate,{...other.candidate,id:other.id})).length,
  })).sort((a,b)=>b.day.localeCompare(a.day)||a.candidate.addressOrDescription.localeCompare(b.candidate.addressOrDescription));
  const active = data.sites.filter(s => s.identityStatus !== 'Retired');
  const pairs: SitePair[] = [];
  for (let i=0;i<active.length;i++) {
    const a=physicalSite(active[i]!); if(!a)continue;
    for (const b of active.slice(i+1)) if(possibleSiteDuplicate(a,b)) {
      const distance=siteDistance(a,b);
      pairs.push({a:active[i]!.id,b:b.id,distanceM:Number.isFinite(distance)?Math.round(distance):null,reason:distance<=REVIEW_DISTANCE_M?'Same type, nearby pins':'Repeated node ID'});
    }
  }
  return { sites, review, pairs, asOf: today };
}

export function siteTimeline(data: Omit<RegistryData,'sites'>, applications: ApplicationEvidence[]): TimelineEvent[] {
  const visits=byId(data.visits);
  const failures = new Map(data.failures.flatMap(row=>linkIds(row.activity).map(id=>[id,row] as const)));
  const events: TimelineEvent[] = [];
  for (const r of data.activity) {
    events.push({id:r.id,kind:'Activity',day:activityDay(r),title:r.noActivityObserved?'No activity found':listText(r.pestsObserved)||'Activity logged',description:parts(listText(r.signsObserved),listText(r.mosquitoLifeStage),listText(r.treatmentActions)),status:r.activityLevel??''});
    const f=failureFor(r,failures);
    if(f) events.push({id:f.id,kind:'Mosquito activity notice',day:f.date,title:f.notice||'Mosquito activity found',description:f.active?'Open notice; for Pestec’s information only.':'Recorded finding or earlier notice.',status:f.status});
  }
  for(const r of data.contractor) {
    const visit=visits.get(linkIds(r.visit)[0]!);
    const quantity = (label: string, value?: number | null) =>
      typeof value === 'number' ? [label, value, r.baitUnit].filter(part => part != null && part !== '').join(' ') : '';
    const mosquitoes = r.mosquitoesSeen === 'None' ? 'No mosquitoes seen'
      : r.mosquitoesSeen ? parts('Mosquitoes: ' + r.mosquitoesSeen, r.mosquitoLevel) : '';
    const evidence = r.evidenceOfActivity?.filter(item => item !== 'Mosquitoes' || !r.mosquitoesSeen || r.mosquitoesSeen === 'None');
    const description = parts(
      r.treated, r.obstructed && 'Obstructed', r.baitProduct,
      quantity('Placed', r.baitPlaced), quantity('Consumed', r.baitConsumed), r.baitEaten,
      listText(evidence), r.standingWater && 'Standing water: ' + r.standingWater, mosquitoes,
    );
    events.push({id:r.id,kind:'Pestec visit',day:visitDay(r,visit),title:visit?.visitType==='Inspection only'?'Checked only':visit?.visitType||'Pestec visit',description,status:visit?.reviewStatus??''});
  }
  for(const r of data.requests) events.push({id:r.id,kind:'Baiting request',day:requestDay(r),title:r.requestNumber||'Baiting request',description:parts(r.status,r.relatedOnly?'Related through a linked report; not a confirmed target site.':''),status:r.pestecStatus==='Responded'?'Not finished':r.pestecStatus??''});
  for(const r of applications) events.push({id:r.id,kind:'Pesticide application',day:dayAt(r.appliedAt),title:r.product||'Product not recorded',description:parts(typeof r.amount==='number'?String(r.amount):'',r.unit),status:r.enteredByMistake?'Entered by mistake':''});
  return events.sort((a,b)=>b.day.localeCompare(a.day)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
}
