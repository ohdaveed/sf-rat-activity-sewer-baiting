import { ZiteError } from 'zitejs/start';
import { archiveTablesOn, zite } from './db.server';
import { sfToday } from './complaint-status.server';
import { requireSupervisor } from './access.server';
type SiteSupervisor = {id:string;email:string};
import { canReviewLink, candidateFor, linkIds, physicalSite, siteFingerprint, siteTimeline, summarizeRegistry, type ReviewKind, type ActivityEvidence, type ContractorEvidence, type RequestEvidence } from './treatment-site-dashboard';
import type { SiteCandidate } from './treatment-site';

const siteFields = ['siteReference','siteType','externalStructureId','addressOrDescription','latitude','longitude','gpsAccuracyM','identityStatus','verifiedAt'] as const;
const activityFields = ['location','treatmentPoint','standingWaterSource','exactSpot','latitude','longitude','gpsAccuracyM','noActivityObserved','treatmentSite','sewerBaitingRequests','dateObserved','loggedAt','pestsObserved','signsObserved','mosquitoLifeStage','otherActivity','activityLevel','treatmentActions'] as const;
const contractorFields = ['location','structureType','structureId','latitude','longitude','gpsAccuracyM','treatmentSite','baitingRequest','visit','treatedAt','treated','obstructed','evidenceOfActivity','baitProduct','baitPlaced','baitUnit','baitEaten','mosquitoesSeen'] as const;
const requestFields = ['locationOfSewer','sourceType','exactSpot','latitude','longitude','targetSites','dateActivityObserved','sentToPestecAt','createdAt','requestNumber','pestecStatus','status'] as const;
const visitFields = ['dateResponded','submittedAt','visitType','reviewStatus'] as const;
const failureFields = ['activity','status','noticeNumber','resolvedAt','sentAt'] as const;
const applicationFields = ['activity','pestecTreatmentLocation','product','amount','unit','appliedAt','enteredByMistake'] as const;

const pageSize=500;
/** Narrow, paged reads only. Refuse the incomplete snapshot if the data source is inconsistent. */
async function allPages<T extends { id: string }>(read: (offset:number) => Promise<{records:T[];hasMore?:boolean}>) {
  const result:T[]=[]; const seen=new Set<string>(); let offset=0;
  for (;;) {
    const page=await read(offset);
    for(const row of page.records) {
      if(seen.has(row.id)) throw new ZiteError('CONFLICT','Records changed while loading. Refresh the page.');
      seen.add(row.id);result.push(row);
    }
    if(!page.hasMore) return result;
    if(!page.records.length)throw new Error('Empty page with more records');
    offset+=page.records.length;
  }
}
const paging = (offset:number) => ({offset,limit:pageSize,sort:[{field:'id' as const,direction:'asc' as const}]});
const unique = <T extends {id:string}>(rows:T[])=>[...new Map(rows.map(r=>[r.id,r])).values()];
async function byIds<T extends {id:string}>(ids:string[], read:(ids:string[],offset:number)=>Promise<{records:T[];hasMore?:boolean}>) {
  const out:T[]=[]; const distinct=[...new Set(ids)];
  for(let at=0;at<distinct.length;at+=100) out.push(...await allPages(offset=>read(distinct.slice(at,at+100),offset)));
  return unique(out);
}
function activeRegistry() {
  if(archiveTablesOn()) throw new ZiteError('CONFLICT','The physical site registry is not available while archive tables are active.');
}

export async function loadSiteDashboard(user:SiteSupervisor) {
  await requireSupervisor(user,'view treatment sites');
  activeRegistry();
  const [sites,activity,contractor,requests,visits,failures]=await Promise.all([
    allPages(offset=>zite.treatmentSites.findAll({...paging(offset),fields:[...siteFields]})),
    allPages(offset=>zite.activityAreas.findAll({...paging(offset),fields:[...activityFields]})),
    allPages(offset=>zite.pestecTreatmentLocations.findAll({...paging(offset),fields:[...contractorFields]})),
    allPages(offset=>zite.sewerBaitingRequests.findAll({...paging(offset),fields:[...requestFields]})),
    allPages(offset=>zite.pestecTreatmentVisits.findAll({...paging(offset),fields:[...visitFields]})),
    allPages(offset=>zite.treatmentFailures.findAll({...paging(offset),fields:[...failureFields]})),
  ]);
  return summarizeRegistry({sites,activity:activity.map(r=>({...r, noActivityObserved:Boolean(r.noActivityObserved)})),contractor:contractor.map(r=>({...r,location:r.location??''})),requests,visits,failures},sfToday());
}
export async function loadSiteTimeline(id:string,user:SiteSupervisor) {
  await requireSupervisor(user,'view treatment site history');
  activeRegistry();
  const site=await zite.treatmentSites.findOne({id,fields:[...siteFields]});
  if(!site)throw new ZiteError('NOT_FOUND','Treatment site not found.');
  const [activity,contractor,requests]=await Promise.all([
    allPages(offset=>zite.activityAreas.findAll({...paging(offset),filters:{treatmentSite:id},fields:[...activityFields]})),
    allPages(offset=>zite.pestecTreatmentLocations.findAll({...paging(offset),filters:{treatmentSite:id},fields:[...contractorFields,'baitConsumed','mosquitoLevel','standingWater']})),
    allPages(offset=>zite.sewerBaitingRequests.findAll({...paging(offset),filters:{targetSites:id},fields:[...requestFields]})),
  ]);
  const activityIds=activity.map(r=>r.id), contractorIds=contractor.map(r=>r.id);
  const [visits,failures,staffApplications,contractorApplications,relatedRequests]=await Promise.all([
    byIds(contractor.flatMap(r=>linkIds(r.visit)),(ids,offset)=>zite.pestecTreatmentVisits.findAll({...paging(offset),filters:{id:{in:ids}},fields:[...visitFields]})),
    byIds(activityIds,(ids,offset)=>zite.treatmentFailures.findAll({...paging(offset),filters:{activity:{in:ids}},fields:[...failureFields]})),
    byIds(activityIds,(ids,offset)=>zite.pesticideApplications.findAll({...paging(offset),filters:{activity:{in:ids}},fields:[...applicationFields]})),
    byIds(contractorIds,(ids,offset)=>zite.pesticideApplications.findAll({...paging(offset),filters:{pestecTreatmentLocation:{in:ids}},fields:[...applicationFields]})),
    byIds([...activity.flatMap(r=>linkIds(r.sewerBaitingRequests)),...contractor.flatMap(r=>linkIds(r.baitingRequest))],(ids,offset)=>zite.sewerBaitingRequests.findAll({...paging(offset),filters:{id:{in:ids}},fields:[...requestFields]})),
  ]);
  const directIds=new Set(requests.map(r=>r.id));
  const historyRequests=[...requests,...relatedRequests.filter(r=>!directIds.has(r.id)).map(r=>({...r,relatedOnly:true}))];
  return siteTimeline({activity,contractor:contractor.map(r=>({...r,location:r.location??''})),requests:historyRequests,visits,failures},unique([...staffApplications,...contractorApplications]));
}

/** The caller has confirmed physical identity. Never mark a site verified on an automatic match. */
export async function markSiteVerified(input:{id:string;fingerprint:string;confirmed:boolean},user:SiteSupervisor) {
  await requireSupervisor(user,'verify treatment sites');
  if(input.confirmed!==true)throw new ZiteError('BAD_REQUEST','Confirm the physical identity first.');
  activeRegistry();
  const site=await zite.treatmentSites.findOne({id:input.id,fields:[...siteFields]});
  if(!site)throw new ZiteError('NOT_FOUND','Treatment site not found.');
  if(siteFingerprint(site)!==input.fingerprint || site.identityStatus!=='Provisional')throw new ZiteError('CONFLICT','This site changed. Refresh and check it again.');
  if(!physicalSite(site)||!site.addressOrDescription?.trim())throw new ZiteError('BAD_REQUEST','Record the site type, address and map pin before verifying.');
  await zite.treatmentSites.update({id:site.id,record:{identityStatus:'Verified',verifiedAt:new Date().toISOString(),verifiedBy:[user.id]}});
}

/** Only links an unassigned, single-point record after human review. No merge, deletion or source edits. */
export async function confirmSiteLink(input:{kind:ReviewKind;sourceId:string;siteId:string;fingerprint:string;candidateFingerprint:string;confirmed:boolean},user:SiteSupervisor) {
  await requireSupervisor(user,'link treatment sites');
  if(input.confirmed!==true)throw new ZiteError('BAD_REQUEST','Confirm the matching physical point first.');
  activeRegistry();
  const site=await zite.treatmentSites.findOne({id:input.siteId,fields:[...siteFields]});
  if(!site||siteFingerprint(site)!==input.fingerprint)throw new ZiteError('CONFLICT','This site changed. Refresh and check it again.');
  let candidate:SiteCandidate|undefined;
  let links:string[]=[];
  if(input.kind==='activity') {
    const row=await zite.activityAreas.findOne({id:input.sourceId,fields:[...activityFields]});
    if(row){ candidate=candidateFor('activity',row as ActivityEvidence);links=linkIds(row.treatmentSite); }
  } else if(input.kind==='contractor') {
    const row=await zite.pestecTreatmentLocations.findOne({id:input.sourceId,fields:[...contractorFields]});
    if(row){candidate=candidateFor('contractor',{...row,location:row.location??''} as ContractorEvidence);links=linkIds(row.treatmentSite);}
  } else {
    const row=await zite.sewerBaitingRequests.findOne({id:input.sourceId,fields:[...requestFields]});
    if(row){candidate=candidateFor('request',row as RequestEvidence);links=linkIds(row.targetSites);}
  }
  if(!candidate||JSON.stringify(candidate)!==input.candidateFingerprint||links.length)throw new ZiteError('CONFLICT','This report changed or already has a site. Refresh and check it again.');
  if(!canReviewLink(candidate,site))throw new ZiteError('BAD_REQUEST','These points cannot be linked here. Check the node ID and location first.');
  if(input.kind==='activity')await zite.activityAreas.update({id:input.sourceId,record:{treatmentSite:[site.id]}});
  else if(input.kind==='contractor')await zite.pestecTreatmentLocations.update({id:input.sourceId,record:{treatmentSite:[site.id]}});
  else await zite.sewerBaitingRequests.update({id:input.sourceId,record:{targetSites:[site.id]}});
}
