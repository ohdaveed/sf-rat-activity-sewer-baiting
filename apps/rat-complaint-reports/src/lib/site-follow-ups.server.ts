import { ZiteError } from 'zitejs/start';
import { zite, archiveTablesOn, type TreatmentSiteFollowUpsRecordType, type TreatmentSiteFollowUpsRecordInput, type TreatmentSitesRecordType } from './db.server';
import { isSupervisor, requireSupervisor, requireTeamMember } from './access.server';
import { APP_ID } from './app-id';
import { sfToday } from './complaint-status.server';
import { activeFollowUp, allowedFollowUpAction, followUpFingerprint, hasFindings, ids, joinFindings, overdueFollowUp, readyForReview, type FollowUpAction, type FollowUpDashboard, type FollowUpPriority } from './site-follow-ups';
type Actor = {id:string;email:string};
const fields = ['followUpId','treatmentSite','reason','assignedTechnician','priority','dueDate','status','completionNotes','createdBy','completedBy','createdAt','completedAt'] as const;
const siteFields = ['siteReference','addressOrDescription','siteType','externalStructureId','identityStatus','latitude','longitude'] as const;
const pagination=(offset:number)=>({offset,limit:250,sort:[{field:'id' as const,direction:'asc' as const}]});
async function readAll<T extends {id:string}>(fetch:(offset:number)=>Promise<{records:T[];hasMore?:boolean}>) {
  const rows:T[]=[];const seen=new Set<string>();
  for (let offset=0;;) {
    const page=await fetch(offset);
    for(const row of page.records) {
      if(seen.has(row.id))throw new ZiteError('CONFLICT','Records changed. Refresh and try again.');
      seen.add(row.id);rows.push(row);
    }
    if(!page.hasMore)return rows;
    if(!page.records.length)throw new Error('Incomplete follow-up list.');
    offset+=page.records.length;
  }
}
function activeDatabase() {
  if(archiveTablesOn())throw new ZiteError('CONFLICT','Follow-ups are unavailable while archive tables are active.');
}
export async function loadFollowUps(user:Actor):Promise<FollowUpDashboard> {
  const supervisor=await isSupervisor(user.email);
  activeDatabase();
  const rows=await readAll(offset=>zite.treatmentSiteFollowUps.findAll({...pagination(offset),fields:[...fields],filters:supervisor?{}:{assignedTechnician:user.id}}));
  // Defense in depth for a linked-user filter: never return someone else's assignment.
  const visible=supervisor?rows:rows.filter(row=>ids(row.assignedTechnician).includes(user.id));
  const targetIds=[...new Set(visible.flatMap(row=>ids(row.treatmentSite)))];
  const siteRead=async()=>{
    if(supervisor)return readAll(offset=>zite.treatmentSites.findAll({...pagination(offset),fields:[...siteFields]}));
    const out:TreatmentSitesRecordType[]=[];
    for(let i=0;i<targetIds.length;i+=100)out.push(...await readAll(offset=>zite.treatmentSites.findAll({...pagination(offset),fields:[...siteFields],filters:{id:{in:targetIds.slice(i,i+100)}}})));
    return out;
  };
  const [siteRows,users]=await Promise.all([siteRead(),supervisor?readAll(offset=>zite.auth.findAllUsers({appIds:[APP_ID],offset,limit:250,sort:[{field:'id',direction:'asc'}]})):Promise.resolve([])]);
  const siteById=new Map(siteRows.map(site=>[site.id,site]));
  const names=new Map(users.map(u=>[u.id,u.name||u.email]));
  const today=sfToday();
  const views=visible.map(row=>{
    const siteId=ids(row.treatmentSite)[0]??'',assigneeId=ids(row.assignedTechnician)[0]??'',site=siteById.get(siteId);
    const actor={id:user.id,supervisor};
    return {id:row.id,reference:row.followUpId!=null?'FU-'+row.followUpId:'Follow-up',siteId,siteName:site?.addressOrDescription||site?.siteReference||'Site not recorded',siteType:site?.siteType??'',structureId:site?.externalStructureId??'',latitude:site?.latitude??null,longitude:site?.longitude??null,assigneeId,assigneeName:!supervisor?'You':names.get(assigneeId)||'Staff member not found',reason:row.reason??'',priority:row.priority??'',dueDate:row.dueDate??'',status:row.status??'',notes:row.completionNotes??'',createdAt:row.createdAt??'',completedAt:row.completedAt??'',completedBy:supervisor?names.get(ids(row.completedBy)[0]??'')||'': '',fingerprint:followUpFingerprint(row),overdue:overdueFollowUp(row,today),ready:readyForReview(row),canStart:allowedFollowUpAction(row,'start',actor),canSubmit:allowedFollowUpAction(row,'findings',actor),canComplete:allowedFollowUpAction(row,'complete',actor),canCancel:allowedFollowUpAction(row,'cancel',actor)};
  }).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||Number(b.ready)-Number(a.ready)||Number(activeFollowUp(b.status))-Number(activeFollowUp(a.status))||(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||a.id.localeCompare(b.id));
  return {supervisor,today,rows:views,sites:supervisor?siteRows.map(site=>({id:site.id,name:site.addressOrDescription||site.siteReference||'Site not recorded',type:site.siteType??'',structureId:site.externalStructureId??'',latitude:site.latitude??null,longitude:site.longitude??null,status:site.identityStatus??''})).sort((a,b)=>a.name.localeCompare(b.name)):[],staff:supervisor?users.map(u=>({id:u.id,name:u.name||u.email})).sort((a,b)=>a.name.localeCompare(b.name)):[]};
}
type Assignment={siteId:string;technicianId:string;reason:string;priority:FollowUpPriority;dueDate:string;confirmed:true};
export async function assignFollowUp(input:Assignment,user:Actor) {
  await requireSupervisor(user,'assign follow-ups');
  activeDatabase();
  if(input.confirmed!==true)throw new ZiteError('BAD_REQUEST','Confirm this assignment first.');
  await requireTeamMember(input.technicianId);
  const site=await zite.treatmentSites.findOne({id:input.siteId,fields:[...siteFields]});
  if(!site||!['Verified','Provisional'].includes(site.identityStatus??''))throw new ZiteError('BAD_REQUEST','Choose a current treatment site.');
  const reason=input.reason.trim();
  if(!reason)throw new ZiteError('BAD_REQUEST','Enter a reason for this follow-up.');
  // Protect ordinary retries after an uncertain response. No new idempotency field was approved.
  const existing=await readAll(offset=>zite.treatmentSiteFollowUps.findAll({...pagination(offset),fields:[...fields],filters:{treatmentSite:site.id}}));
  if(existing.some(row=>activeFollowUp(row.status)&&ids(row.assignedTechnician).includes(input.technicianId)&&row.reason===reason&&row.priority===input.priority&&row.dueDate===input.dueDate)){
    return {ok:true,alreadyExists:true};
  }
  await zite.treatmentSiteFollowUps.create({record:{treatmentSite:[site.id],reason,assignedTechnician:[input.technicianId],priority:input.priority,dueDate:input.dueDate,status:'Open',createdBy:[user.id]}});
  return {ok:true,alreadyExists:false};
}
// Zite has no conditional write, so two submissions that both read the record before either one writes
// would each pass the checks, and the later one would replace the earlier. After writing, wait longer than
// that overlap lasts, look again, and put these findings back beside the others if they were replaced.
const OVERLAP_MS=1500;
const overlapPause=()=>new Promise<void>(resolve=>setTimeout(resolve,OVERLAP_MS));
async function keepFindings(id:string,notes:string,pause:()=>Promise<void>) {
  for(let tries=0;tries<4;tries++){
    await pause();
    let saved:TreatmentSiteFollowUpsRecordType|undefined|null;
    try{saved=await zite.treatmentSiteFollowUps.findOne({id,fields:['id','status','completionNotes']});}
    catch(error){console.warn('Findings were saved, but could not be checked afterwards.',error);return;}
    if(hasFindings(saved?.completionNotes,notes))return;
    if(!saved||!activeFollowUp(saved.status))throw new ZiteError('CONFLICT','This follow-up was closed before your findings were saved. Copy your findings and tell a supervisor.');
    await zite.treatmentSiteFollowUps.update({id,record:{completionNotes:joinFindings(saved.completionNotes,notes)}});
  }
  throw new ZiteError('CONFLICT','Other findings were saved at the same time. Copy your findings, then refresh to check what was saved.');
}
export async function actOnFollowUp(input:{id:string;action:FollowUpAction;fingerprint:string;notes?:string;confirmed:true},user:Actor,pause=overlapPause) {
  const supervisor=await isSupervisor(user.email);
  activeDatabase();
  if(input.confirmed!==true)throw new ZiteError('BAD_REQUEST','Confirm the action first.');
  const row:TreatmentSiteFollowUpsRecordType|undefined|null=await zite.treatmentSiteFollowUps.findOne({id:input.id,fields:[...fields]});
  if(!row||(!supervisor&&!ids(row.assignedTechnician).includes(user.id)))throw new ZiteError('NOT_FOUND','Follow-up not found.');
  if(followUpFingerprint(row)!==input.fingerprint)throw new ZiteError('CONFLICT','This follow-up changed. Refresh before continuing.');
  if(!allowedFollowUpAction(row,input.action,{id:user.id,supervisor}))throw new ZiteError('FORBIDDEN','You cannot take this action on this follow-up.');
  let record:Partial<TreatmentSiteFollowUpsRecordInput>;
  if(input.action==='start')record={status:'In progress'};
  else if(input.action==='findings'){
    const notes=input.notes?.trim();
    if(!notes)throw new ZiteError('BAD_REQUEST','Describe what you found.');
    record={completionNotes:notes};
  }else if(input.action==='complete')record={status:'Completed',completedBy:[user.id],completedAt:new Date().toISOString()};
  else record={status:'Cancelled'};
  await zite.treatmentSiteFollowUps.update({id:row.id,record});
  if(record.completionNotes)await keepFindings(row.id,record.completionNotes,pause);
  return {ok:true};
}
