import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Checkbox } from '@project/components/ui/checkbox';
import { DatePicker } from '@project/components/ui/date-picker';
import { Input } from '@project/components/ui/input';
import { NativeSelect } from '@project/components/ui/native-select';
import { Textarea } from '@project/components/ui/textarea';
import { format, parse } from 'date-fns';
import { Loading } from '@project/components/ui/loading';
import { Skeleton } from '@project/components/ui/skeleton';
import { createSiteFollowUp, getSiteFollowUps, updateSiteFollowUp } from '../lib/site-follow-ups.functions';
import { activeFollowUp, FOLLOW_UP_PRIORITIES, siteOptionLabels, type FollowUpAction, type FollowUpDashboard, type FollowUpPriority, type FollowUpView } from '../lib/site-follow-ups';
import { followUpAssignmentBadge } from '../lib/status';
import { idText } from '../lib/structure-ids';
import { siteLabel } from '../lib/treatment-site-dashboard';
import { formatFullDay } from '../lib/dates';
import { sfDayOf } from '../lib/pestec-timing';

const key=['site-follow-ups'];
export const siteFollowUpsQuery=queryOptions({queryKey:key,queryFn:()=>getSiteFollowUps(),staleTime:30_000,refetchOnWindowFocus:false,retry:false});
const panel='min-w-0 rounded-xl border bg-card p-4 space-y-3';
const errorText=(e:unknown)=>e instanceof Error?e.message:'Something went wrong. Refresh and try again.';
const filters=['Active','Overdue','Ready for review','Completed','Cancelled','All'] as const;
type Filter=typeof filters[number];
function matches(row:FollowUpView,filter:Filter){
  switch(filter){
    case 'Active':return activeFollowUp(row.status);
    case 'Overdue':return row.overdue;
    case 'Ready for review':return row.ready;
    case 'All':return true;
    default:return row.status===filter;
  }
}
export function SiteFollowUps({initialSite=''}:{initialSite?:string}){
  const query=useQuery(siteFollowUpsQuery);
  const [filter,setFilter]=useState<Filter>('Active');
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(25);
  const [creating,setCreating]=useState(Boolean(initialSite));
  const [message,setMessage]=useState('');
  if(query.isPending)return <Loading label="Loading follow-ups"><Skeleton className="h-40"/></Loading>;
  if(query.isError||!query.data)return <div role="alert" className={panel}><p>{errorText(query.error)}</p><Button variant="outline" className="min-h-11" onClick={()=>void query.refetch()}>Try again</Button></div>;
  const data=query.data;
  const rows=data.rows.filter(row=>matches(row,filter)&&(!search.trim()||[row.siteName,row.structureId,row.reference,row.reason,row.assigneeName].some(s=>s.toLowerCase().includes(search.trim().toLowerCase()))));
  return <div className="mx-auto max-w-[1100px] space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">{data.supervisor?'Follow-ups':'My follow-ups'}</h1><p className="mt-1 text-body-sm text-muted-foreground">{data.supervisor?'Assign a site visit, check findings, and close the follow-up.':'Visit assigned sites and record what you find.'}</p></div>
      <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh</Button>
    </header>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {([['Active',data.rows.filter(r=>activeFollowUp(r.status)).length],['Overdue',data.rows.filter(r=>r.overdue).length],['Ready for review',data.rows.filter(r=>r.ready).length]] as const).map(([label,count])=><div key={label} className="rounded-lg border bg-card p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd></div>)}
    </dl>
    <p className="text-sm text-muted-foreground">As of {formatFullDay(data.today)}. These are staff assignments, not baiting requests. No messages are sent to Pestec here.</p>
    {message&&<p role="status" className="rounded border bg-success-soft p-3 text-sm text-success">{message}</p>}
    {data.supervisor&&<div className="flex flex-wrap items-center gap-3"><Button className="min-h-11" variant={creating?'outline':'default'} onClick={()=>setCreating(v=>!v)}>{creating?'Hide assignment form':'Assign a follow-up'}</Button><Link to="/treatment-sites" className="inline-flex min-h-11 items-center text-link underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring">Review treatment sites</Link></div>}
    {data.supervisor&&creating&&<CreateAssignment data={data} initialSite={initialSite} onDone={msg=>{setMessage(msg);setCreating(false);setFilter('Active');setSearch('');setLimit(25);}}/>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-semibold">Find a follow-up<Input type="search" value={search} onChange={e=>{setSearch(e.target.value);setLimit(25);}} placeholder="Site, ID or reason"/></label>
      <label className="space-y-1 text-sm font-semibold">Show<NativeSelect value={filter} onChange={e=>{setFilter(e.target.value as Filter);setLimit(25);}}>{filters.map(f=><option key={f} value={f}>{f}</option>)}</NativeSelect></label>
    </div>
    <section className="space-y-3" aria-label="Follow-up assignments"><p role="status" className="text-sm text-muted-foreground">{rows.length} {rows.length===1?'assignment':'assignments'}</p>
      {!rows.length?<div className={panel}><p>{filter==='Active'?'No active follow-ups.':'No follow-ups match these filters.'}</p></div>:<ul className="space-y-3">{rows.slice(0,limit).map(row=><li key={row.id}><AssignmentCard key={row.fingerprint} row={row} onDone={setMessage}/></li>)}</ul>}
      {rows.length>limit&&<Button variant="outline" className="min-h-11 w-full" onClick={()=>setLimit(n=>n+25)}>Show more</Button>}
    </section>
  </div>;
}
function SiteMapLink({site,name}:{site:{latitude:number|null;longitude:number|null};name:string}){
  if(site.latitude===null||site.longitude===null)return null;
  return <a href={`https://www.google.com/maps/search/?api=1&query=${site.latitude},${site.longitude}`} target="_blank" rel="noreferrer" aria-label={`Map: ${name} (opens in a new tab)`} className="inline-flex min-h-11 items-center gap-1 rounded text-sm text-link underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true"/>Map</a>;
}
function CreateAssignment({data,initialSite,onDone}:{data:FollowUpDashboard;initialSite:string;onDone:(s:string)=>void}){
  const qc=useQueryClient();
  const sites=data.sites.filter(s=>s.status==='Verified'||s.status==='Provisional');
  const [siteId,setSite]=useState(sites.some(s=>s.id===initialSite)?initialSite:'');
  const [siteSearch,setSiteSearch]=useState('');
  const [technicianId,setTechnician]=useState('');
  const [priority,setPriority]=useState<FollowUpPriority|''>('');
  const [dueDate,setDue]=useState('');
  const [reason,setReason]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const reset=()=>setConfirmed(false);
  const labels=siteOptionLabels(sites);
  const chosen=sites.find(s=>s.id===siteId);
  const found=sites.filter(s=>s.id===siteId||!siteSearch.trim()||[s.name,s.structureId,siteLabel(s.type)].some(t=>t.toLowerCase().includes(siteSearch.toLowerCase().trim())));
  const mutation=useMutation({mutationFn:()=>createSiteFollowUp({data:{siteId,technicianId,priority:priority as FollowUpPriority,dueDate,reason,confirmed:true}}),onSuccess:async result=>{await qc.invalidateQueries({queryKey:key});onDone(result.alreadyExists?'A matching active assignment already exists.':'Follow-up assigned.');}});
  return <form className={panel} onSubmit={e=>{e.preventDefault();if(siteId&&technicianId&&priority&&dueDate&&reason.trim()&&confirmed&&!mutation.isPending)mutation.mutate();}}>
    <h2 className="text-lg font-semibold">New follow-up</h2>
    <fieldset disabled={mutation.isPending} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-semibold sm:col-span-2">Search treatment sites<Input type="search" value={siteSearch} onChange={e=>setSiteSearch(e.target.value)} placeholder="Address or node ID"/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2">Treatment site<NativeSelect required value={siteId} onChange={e=>{setSite(e.target.value);reset();}}><option value="">Choose a site</option>{found.map(s=><option key={s.id} value={s.id}>{labels.get(s.id)}</option>)}</NativeSelect></label>
      {chosen&&<div className="min-w-0 text-sm sm:col-span-2"><p className="break-words text-muted-foreground">{labels.get(chosen.id)}</p><SiteMapLink site={chosen} name={labels.get(chosen.id)??chosen.name}/></div>}
      <label className="space-y-1 text-sm font-semibold sm:col-span-2">Assigned technician<NativeSelect required value={technicianId} onChange={e=>{setTechnician(e.target.value);reset();}}><option value="">Choose a staff member</option>{data.staff.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</NativeSelect></label>
      <label className="space-y-1 text-sm font-semibold">Priority<NativeSelect required value={priority} onChange={e=>{setPriority(e.target.value as FollowUpPriority);reset();}}><option value="">Choose priority</option>{FOLLOW_UP_PRIORITIES.map(p=><option key={p} value={p}>{p}</option>)}</NativeSelect></label>
      <label className="min-w-0 space-y-1 text-sm font-semibold">Due date<DatePicker id="follow-up-due-date" aria-required value={dueDate ? parse(dueDate,'yyyy-MM-dd',new Date()) : undefined} onChange={date=>{setDue(date?format(date,'yyyy-MM-dd'):'');reset();}}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2">Reason<Textarea required rows={3} maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);reset();}} placeholder="What should the technician check?"/></label>
      <div className="flex min-h-11 items-start gap-3 text-sm sm:col-span-2"><Checkbox checked={confirmed} onCheckedChange={value=>setConfirmed(value===true)} aria-label="I reviewed the site and want to assign this follow-up."/><span>I reviewed the site and want to assign this follow-up.</span></div>
    </fieldset>
    {mutation.isError&&<p role="alert" className="text-sm text-destructive">{errorText(mutation.error)}</p>}
    <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={!siteId||!technicianId||!priority||!dueDate||!reason.trim()||!confirmed||mutation.isPending}>{mutation.isPending?'Assigning…':'Assign follow-up'}</Button>
  </form>;
}
function AssignmentCard({row,onDone}:{row:FollowUpView;onDone:(s:string)=>void}){
  const qc=useQueryClient();
  const [action,setAction]=useState<FollowUpAction|null>(null);
  const [notes,setNotes]=useState('');
  const badge=followUpAssignmentBadge(row.status,row.overdue,row.ready);
  const mutation=useMutation({mutationFn:(a:FollowUpAction)=>updateSiteFollowUp({data:{id:row.id,action:a,fingerprint:row.fingerprint,notes:a==='findings'?notes:undefined,confirmed:true}}),onSuccess:async(_,a)=>{await qc.invalidateQueries({queryKey:key});onDone(a==='findings'?'Findings submitted for supervisor review.':a==='complete'?'Follow-up completed.':a==='cancel'?'Follow-up cancelled.':'Visit started.');setAction(null);}});
  const actionButton=(a:FollowUpAction,label:string)=><Button key={a} variant={a==='cancel'?'outline':'default'} className="min-h-11 w-full sm:w-auto" disabled={mutation.isPending} onClick={()=>{setAction(a);mutation.reset();}}>{label}</Button>;
  const confirmText=action==='start'?'Start this visit?':action==='findings'?'Submit these findings for supervisor review?':action==='complete'?'I reviewed the findings. Close this follow-up?':'Cancel this assignment? The record and any findings will be kept.';
  return <article className={panel}>
    <header className="space-y-1"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{row.reference}</span><Badge tone={badge.tone}>{badge.label}</Badge></div><h3 className="break-words text-lg font-semibold">{row.siteName}</h3><p className="text-sm text-muted-foreground break-words">{siteLabel(row.siteType)}{row.structureId?' · '+idText(row):''}</p><SiteMapLink site={row} name={row.siteName}/></header>
    <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted-foreground">Assigned to</dt><dd className="break-words font-semibold">{row.assigneeName}</dd></div><div><dt className="text-muted-foreground">Due</dt><dd className="font-semibold">{formatFullDay(row.dueDate)||'Not set'}</dd></div><div><dt className="text-muted-foreground">Priority</dt><dd className="font-semibold">{row.priority||'Not set'}</dd></div><div><dt className="text-muted-foreground">Status</dt><dd>{row.status||'Not set'}</dd></div></dl>
    <div><h4 className="text-sm font-semibold">Reason</h4><p className="whitespace-pre-wrap break-words text-sm">{row.reason||'Not recorded'}</p></div>
    {row.notes&&<div className="rounded-md border bg-background p-3"><h4 className="text-sm font-semibold">Technician findings</h4><p className="mt-1 whitespace-pre-wrap break-words text-sm">{row.notes}</p></div>}
    {row.completedAt&&<p className="text-sm text-muted-foreground">Closed {formatFullDay(sfDayOf(row.completedAt))}{row.completedBy?' by '+row.completedBy:''}.</p>}
    <div className="flex flex-wrap gap-2">{row.canStart&&actionButton('start','Start visit')}{row.canSubmit&&actionButton('findings','Record findings')}{row.canComplete&&actionButton('complete','Review and close')}{row.canCancel&&actionButton('cancel','Cancel assignment')}</div>
    {action&&<div className="border-t pt-3 space-y-3">
      {action==='findings'&&<label className="block space-y-1 text-sm font-semibold">What did you find?<Textarea autoFocus required rows={4} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Record observations and any work completed."/></label>}
      <p className="text-sm">{confirmText}</p>
      <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={mutation.isPending||(action==='findings'&&!notes.trim())} onClick={()=>mutation.mutate(action)}>{mutation.isPending?'Saving…':'Confirm'}</Button><Button variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={()=>{setAction(null);mutation.reset();}}>Go back</Button></div>
      {mutation.isError&&<p role="alert" className="text-sm text-destructive">{errorText(mutation.error)} <Button variant="link" className="min-h-11" onClick={()=>void qc.invalidateQueries({queryKey:key})}>Refresh</Button></p>}
    </div>}
  </article>;
}
