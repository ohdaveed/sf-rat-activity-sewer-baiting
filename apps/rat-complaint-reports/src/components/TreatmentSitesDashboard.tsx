import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Loader } from '@googlemaps/js-api-loader';
import { ChevronRight, Map as MapIcon, List, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Loading } from '@project/components/ui/loading';
import { Skeleton } from '@project/components/ui/skeleton';
import { getMyAccess } from '../lib/reports.functions';
import { getTreatmentSiteDashboard, getTreatmentSiteTimeline, linkTreatmentSite, verifyTreatmentSite } from '../lib/treatment-site-dashboard.functions';
import { idText } from '../lib/structure-ids';
import { siteLabel, type ReviewSource, type SiteDashboard, type SiteSummary, type TimelineEvent } from '../lib/treatment-site-dashboard';
import { treatmentSiteStatusBadge, treatmentSiteFollowUpBadge } from '../lib/status';
import { formatDay } from '../lib/dates';
import { MAP_COLORS, PIN_SVG_PATHS } from '../lib/map-pins';

const registryKey=['treatment-sites','dashboard'];
export const treatmentSitesAccessQuery=queryOptions({queryKey:['supervisors','me'],queryFn:()=>getMyAccess(),staleTime:60_000,retry:false});
export const treatmentSiteDashboardQuery=queryOptions({queryKey:registryKey,queryFn:()=>getTreatmentSiteDashboard(),staleTime:30_000,refetchOnWindowFocus:false,retry:false});
const historyKey=(id:string)=>['treatment-sites','timeline',id];
const PAGE=25;
const control='min-h-11 w-full rounded-md border border-input bg-card px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const panel='rounded-xl border bg-card';
const reviewLabel={activity:'Staff activity',contractor:'Pestec visit',request:'Baiting request'};
const distanceLabel=(m:number|null)=>m===null?'Distance not recorded':m+' m apart';
const errorText=(error:unknown)=>error instanceof Error?error.message:'Something went wrong. Refresh and try again.';
const format=(day:string)=>day?formatDay(day):'Date not recorded';

function Problem({message, retry}:{message:string;retry:()=>void}){
  return <div role="alert" className="rounded-lg border bg-card p-4 space-y-3"><p className="text-destructive text-sm">{message}</p><Button variant="outline" className="min-h-11" onClick={retry}>Try again</Button></div>;
}
function SiteStatus({status}:{status:string}){
  const badge=treatmentSiteStatusBadge(status);
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
}
function FollowUp(){const badge=treatmentSiteFollowUpBadge;return <Badge tone={badge.tone}>{badge.label}</Badge>;}
function ConfirmCheck({checked,onChange,children}:{checked:boolean;onChange:(v:boolean)=>void;children:React.ReactNode}){
  return <label className="flex min-h-11 items-start gap-3 rounded border bg-background p-3 cursor-pointer text-sm"><input className="mt-0.5 h-5 w-5 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring" type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span>{children}</span></label>;
}

export function TreatmentSitesDashboard(){
  const access=useQuery(treatmentSitesAccessQuery);
  if(access.isPending)return <Loading label="Checking access"><Skeleton className="h-24"/></Loading>;
  if(access.isError)return <Problem message="Could not check your access." retry={()=>void access.refetch()}/>;
  if(!access.data.isSupervisor)return <div className="max-w-xl space-y-2"><h1 className="font-headline text-headline-md">Treatment sites</h1><p role="alert">Only supervisors can view treatment sites.</p></div>;
  return <SupervisorDashboard/>;
}

function SupervisorDashboard(){
  const data=useQuery(treatmentSiteDashboardQuery);
  const qc=useQueryClient();
  const [tab,setTab]=useState<'sites'|'review'>('sites');
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('all');
  const [type,setType]=useState('all');
  const [followUp,setFollowUp]=useState(false);
  const [map,setMap]=useState(false);
  const [shown,setShown]=useState(PAGE);
  const [selected,setSelected]=useState('');
  const [message,setMessage]=useState('');
  const detailRef=useRef<HTMLElement>(null);
  const results=data.data;
  const siteById=useMemo(()=>new Map((results?.sites??[]).map(s=>[s.id,s])),[results]);
  const types=useMemo(()=>[...new Set((results?.sites??[]).map(s=>siteLabel(s.type)))].sort(),[results]);
  const found=useMemo(()=>{
    const needle=query.trim().toLowerCase();
    return (results?.sites??[]).filter(s=>(!needle||[s.description,s.externalId,s.id,s.reference,s.type,siteLabel(s.type)].some(v=>v.toLowerCase().includes(needle)))&&(status==='all'||(status==='unknown'?!['Verified','Provisional','Retired'].includes(s.status):s.status===status))&&(type==='all'||siteLabel(s.type)===type)&&(!followUp||s.reasons.length));
  },[results,query,status,type,followUp]);
  const selectedSite=siteById.get(selected);
  const select=useCallback((id:string)=>{
    setSelected(id);setTab('sites');
    if(typeof window!=='undefined')requestAnimationFrame(()=>{detailRef.current?.focus({preventScroll:true});detailRef.current?.scrollIntoView({block:'start',behavior:'auto'});});
  },[]);
  const refresh=async(id:string,notice:string)=>{
    setMessage(notice);
    await Promise.all([qc.invalidateQueries({queryKey:registryKey}),qc.invalidateQueries({queryKey:historyKey(id)})]);
  };
  const verify=useMutation({mutationFn:(site:SiteSummary)=>verifyTreatmentSite({data:{id:site.id,fingerprint:site.fingerprint,confirmed:true}}),onSuccess:async(_,site)=>refresh(site.id,'Site verified.')});
  const link=useMutation({mutationFn:({row,site}:{row:ReviewSource;site:SiteSummary})=>linkTreatmentSite({data:{kind:row.kind,sourceId:row.id,siteId:site.id,fingerprint:site.fingerprint,candidateFingerprint:JSON.stringify(row.candidate),confirmed:true}}),onSuccess:async(_,input)=>refresh(input.site.id,'Report linked to the selected site.')});
  if(data.isPending)return <Loading label="Loading treatment sites"><Skeleton className="h-48"/></Loading>;
  if(data.isError||!results)return <Problem message="Could not load treatment sites." retry={()=>void data.refetch()}/>;
  const needs=results.sites.filter(s=>s.reasons.length).length;
  const provisional=results.sites.filter(s=>s.status==='Provisional').length;
  return <div className="mx-auto max-w-[1440px] space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Treatment sites</h1><p className="mt-1 text-body-sm text-muted-foreground">Track physical points, check their history, and review sites that may need attention.</p></div>
      <Button variant="outline" className="min-h-11" disabled={data.isFetching} onClick={()=>void data.refetch()}><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true"/>Refresh</Button>
    </header>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
      {[['All sites',results.sites.length],['Provisional',provisional],['Needs attention',needs],['Unlinked points',results.review.length]].map(([label,value])=><div key={label} className={panel+' min-w-0 p-3 sm:p-4'}><dt className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{value}</dd></div>)}
    </dl>
    <p className="text-xs text-muted-foreground">As of {format(results.asOf)}. Signals are advisory; no requests or notices are sent here.</p>
    {message&&<div role="status" className="flex items-center gap-2 rounded border bg-success-soft p-3 text-sm text-success"><CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true"/>{message}</div>}
    <div role="group" aria-label="Treatment site sections" className="flex gap-2 border-b">
      <button type="button" aria-pressed={tab==='sites'} onClick={()=>setTab('sites')} className={'min-h-11 px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring '+(tab==='sites'?'border-b-2 border-primary text-primary':'text-muted-foreground')}>Sites</button>
      <button type="button" aria-pressed={tab==='review'} onClick={()=>setTab('review')} className={'min-h-11 px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring '+(tab==='review'?'border-b-2 border-primary text-primary':'text-muted-foreground')}>Review queue ({results.review.length+results.pairs.length})</button>
    </div>
    {tab==='sites'?<>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className="min-w-0 space-y-1 text-sm font-semibold">Find a site<input type="search" className={control+' font-normal'} placeholder="Address or site ID" value={query} onChange={e=>{setQuery(e.target.value);setShown(PAGE);}}/></label>
        <label className="min-w-0 space-y-1 text-sm font-semibold">Identity<select className={control+' font-normal'} value={status} onChange={e=>{setStatus(e.target.value);setShown(PAGE);}}><option value="all">All statuses</option><option>Provisional</option><option>Verified</option><option>Retired</option><option value="unknown">Not recorded</option></select></label>
        <label className="min-w-0 space-y-1 text-sm font-semibold">Site type<select className={control+' font-normal'} value={type} onChange={e=>{setType(e.target.value);setShown(PAGE);}}><option value="all">All types</option>{types.map(t=><option key={t}>{t}</option>)}</select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-primary" checked={followUp} onChange={e=>{setFollowUp(e.target.checked);setShown(PAGE);}}/>Needs attention only</label>
        <div role="group" aria-label="Site display" className="flex rounded-md border bg-card p-1"><Button variant={map?'ghost':'secondary'} className="min-h-11" aria-pressed={!map} onClick={()=>setMap(false)}><List className="mr-1 h-4 w-4" aria-hidden="true"/>List</Button><Button variant={map?'secondary':'ghost'} className="min-h-11" aria-pressed={map} onClick={()=>setMap(true)}><MapIcon className="mr-1 h-4 w-4" aria-hidden="true"/>Map</Button></div>
      </div>
      {map&&<TreatmentSiteMap sites={found} selected={selected} onSelect={select}/>}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section aria-label="Site inventory" className={panel+' min-w-0'}>
          <div className="border-b px-4 py-3"><h2 className="text-base font-semibold">Site inventory</h2><p className="text-sm text-muted-foreground" aria-live="polite">{found.length} of {results.sites.length} sites</p></div>
          {found.length===0?<p className="p-4 text-sm text-muted-foreground">No sites match these filters.</p>:<ul className="divide-y">{found.slice(0,shown).map(s=><li key={s.id}><button type="button" aria-pressed={s.id===selected} onClick={()=>select(s.id)} className={'min-h-11 w-full text-left p-4 flex items-start gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring '+(s.id===selected?'bg-secondary':'hover:bg-muted/50')}><div className="min-w-0 flex-1 space-y-1"><div className="flex flex-wrap items-center gap-2 text-xs"><SiteStatus status={s.status}/>{s.reasons.length>0&&<FollowUp/>}</div><p className="font-semibold break-words">{s.description}</p><p className="text-sm text-muted-foreground">{siteLabel(s.type)}{s.externalId?' · '+idText({structureId:s.externalId}):''}</p><p className="text-xs text-muted-foreground">{s.activities} activity · {s.treatments} Pestec reports{ s.latestDay?' · Last '+format(s.latestDay):''}</p></div><ChevronRight className="mt-2 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true"/></button></li>)}</ul>}
          {shown<found.length&&<div className="border-t p-3"><Button variant="outline" className="w-full min-h-11" onClick={()=>setShown(n=>n+PAGE)}>Show more sites</Button></div>}
        </section>
        <section ref={detailRef} tabIndex={-1} className={panel+' min-w-0 scroll-mt-24 focus-visible:ring-2 focus-visible:ring-ring'} aria-label="Selected site">
          {selectedSite?<SiteDetail key={selectedSite.id} site={selectedSite} onVerify={()=>verify.mutate(selectedSite)} verifying={verify.isPending} error={verify.isError&&verify.variables?.id===selectedSite.id?errorText(verify.error):''} onReset={()=>verify.reset()}/>:<p className="p-5 text-sm text-muted-foreground">Select a site to see its identity, activity, and treatment history.</p>}
        </section>
      </div>
    </>:<ReviewQueue data={results} siteById={siteById} onSelect={select} onLink={(row,site)=>link.mutate({row,site})} linking={link.isPending} activeId={link.variables?.row.id} error={link.isError?errorText(link.error):''} onReset={()=>link.reset()}/>}
  </div>;
}

export function SiteDetail({site,onVerify,verifying,error,onReset}:{site:SiteSummary;onVerify:()=>void;verifying:boolean;error:string;onReset:()=>void}){
  const [confirmed,setConfirmed]=useState(false);
  const [shown,setShown]=useState(PAGE);
  const query=useQuery({queryKey:historyKey(site.id),queryFn:()=>getTreatmentSiteTimeline({data:{id:site.id}}),staleTime:30_000,refetchOnWindowFocus:false,retry:false});
  return <div className="p-4 space-y-4 sm:p-5">
    <header className="space-y-2"><div className="flex flex-wrap gap-2 items-center"><SiteStatus status={site.status}/>{site.reasons.length>0&&<FollowUp/>}</div><h2 className="text-xl font-semibold break-words">{site.description}</h2><p className="text-sm text-muted-foreground">{siteLabel(site.type)}{site.externalId?' · '+idText({structureId:site.externalId}):''}</p></header>
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-muted-foreground">GPS pin</dt><dd className="font-medium break-words">{site.latitude!==null&&site.longitude!==null?site.latitude.toFixed(6)+', '+site.longitude.toFixed(6):'Not recorded'}</dd></div><div><dt className="text-muted-foreground">GPS accuracy</dt><dd className="font-medium">{site.accuracy===null?'Not recorded':site.accuracy+' m'}</dd></div>
      <div><dt className="text-muted-foreground">Activity records</dt><dd className="font-medium">{site.activities}</dd></div><div><dt className="text-muted-foreground">Pestec reports</dt><dd className="font-medium">{site.treatments}</dd></div>
      <div><dt className="text-muted-foreground">Target requests</dt><dd className="font-medium">{site.requests}</dd></div><div><dt className="text-muted-foreground">Verified on</dt><dd className="font-medium">{site.verifiedAt?format(site.verifiedAt):'Not verified'}</dd></div>
    </dl>
    {!!site.reasons.length&&<div className="rounded-md border border-input bg-warning p-3 text-sm text-warning-foreground"><h3 className="font-semibold">Why this site needs attention</h3><ul className="mt-2 list-disc pl-5 space-y-1">{site.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul><p className="mt-2">Review the history before deciding what to do.</p></div>}
    {site.status==='Provisional'&&<div className="rounded-lg border p-3 space-y-3"><h3 className="font-semibold">Verify identity</h3><p className="text-sm text-muted-foreground">Check the structure and map pin against a field observation or a confirmed node ID. Verification does not mean treatment was completed.</p><ConfirmCheck checked={confirmed} onChange={v=>{setConfirmed(v);onReset();}}>I confirmed this is one physical treatment site.</ConfirmCheck><Button className="w-full min-h-11" disabled={!confirmed||verifying||site.latitude===null||site.longitude===null} onClick={onVerify}>{verifying?'Verifying…':'Verify site'}</Button>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</div>}
    {["Verified","Provisional"].includes(site.status)&&<Link to="/follow-ups" search={{site:site.id}} className="inline-flex min-h-11 items-center text-link underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring">Assign a follow-up for this site</Link>}
    <section aria-label="Site history" className="border-t pt-4"><h3 className="text-base font-semibold">Linked history</h3>
      {query.isPending?<p className="py-4 text-sm text-muted-foreground" role="status">Loading history…</p>:query.isError?<Problem message="Could not load site history." retry={()=>void query.refetch()}/>:!query.data?.length?<p className="py-4 text-sm text-muted-foreground">No activity, treatment or requests linked to this site yet.</p>:<><ol className="mt-3 divide-y">{query.data.slice(0,shown).map(e=><HistoryRow key={e.kind+':'+e.id} event={e}/>)}</ol>{query.data.length>shown&&<Button variant="outline" className="mt-3 w-full min-h-11" onClick={()=>setShown(n=>n+PAGE)}>Show more history</Button>}</>}
    </section>
  </div>;
}
function HistoryRow({event}:{event:TimelineEvent}){return <li className="py-3 space-y-1"><p className="text-xs text-muted-foreground">{format(event.day)} · {event.kind}</p><p className="font-semibold text-sm break-words">{event.title}</p>{event.description&&<p className="text-sm break-words">{event.description}</p>}{event.status&&<p className="text-xs text-muted-foreground">{event.status}</p>}</li>;}

function ReviewQueue({data,siteById,onSelect,onLink,linking,activeId,error,onReset}:{data:SiteDashboard;siteById:Map<string,SiteSummary>;onSelect:(id:string)=>void;onLink:(row:ReviewSource,site:SiteSummary)=>void;linking:boolean;activeId?:string;error:string;onReset:()=>void}){
  const [shown,setShown]=useState(PAGE);
  const [pairsShown,setPairsShown]=useState(PAGE);
  return <div className="space-y-5">
    <section className={panel+' p-4 space-y-3'}><h2 className="text-lg font-semibold">Unlinked physical points ({data.review.length})</h2><p className="text-sm text-muted-foreground">Compare nearby points before linking. Reports without enough evidence to identify one physical point are not suggested here. No records are merged.</p>
      {data.review.length===0?<p className="text-sm text-muted-foreground">No unlinked single-point records to review.</p>:<ul className="space-y-3">{data.review.slice(0,shown).map(row=><li key={row.kind+':'+row.id}><ReviewCard row={row} siteById={siteById} onLink={onLink} linking={linking} active={activeId===row.id} error={activeId===row.id?error:''} onReset={onReset}/></li>)}</ul>}
      {data.review.length>shown&&<Button variant="outline" className="w-full min-h-11" onClick={()=>setShown(n=>n+PAGE)}>Show more points</Button>}
    </section>
    <section className={panel+' p-4 space-y-3'}><h2 className="text-lg font-semibold">Potential duplicate sites ({data.pairs.length})</h2><p className="text-sm text-muted-foreground">Nearby or repeated IDs are clues, not proof. Open both sites and compare their records. Merging is not available from this dashboard.</p>
      {!data.pairs.length?<p className="text-sm text-muted-foreground">No pairs found by the current matching rules.</p>:<ul className="divide-y">{data.pairs.slice(0,pairsShown).map(pair=><li key={pair.a+':'+pair.b} className="py-3 space-y-2"><p className="text-xs text-muted-foreground">{pair.reason} · {distanceLabel(pair.distanceM)}</p>{[pair.a,pair.b].map(id=><button key={id} type="button" onClick={()=>onSelect(id)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded border px-3 py-2 text-left text-sm font-semibold text-link underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring"><span className="min-w-0 break-words">{siteById.get(id)?.description??'Site'}</span><ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true"/></button>)}</li>)}</ul>}
      {data.pairs.length>pairsShown&&<Button variant="outline" className="w-full min-h-11" onClick={()=>setPairsShown(n=>n+PAGE)}>Show more pairs</Button>}
    </section>
  </div>;
}

function ReviewCard({row,siteById,onLink,linking,active,error,onReset}:{row:ReviewSource;siteById:Map<string,SiteSummary>;onLink:(row:ReviewSource,site:SiteSummary)=>void;linking:boolean;active:boolean;error:string;onReset:()=>void}){
  const [selection,setSelection]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const chosen=siteById.get(selection);
  const linkable=row.matches.filter(m=>m.canLink);
  return <div className="rounded-lg border bg-background p-3 space-y-3">
    <div><p className="text-xs text-muted-foreground">{reviewLabel[row.kind]} · {format(row.day)}</p><p className="font-semibold break-words">{row.candidate.addressOrDescription}</p><p className="text-sm text-muted-foreground">{siteLabel(row.candidate.siteType)}{row.candidate.externalStructureId?' · '+idText({structureId:row.candidate.externalStructureId}):''}</p><p className="text-xs text-muted-foreground">{row.candidate.latitude.toFixed(6)}, {row.candidate.longitude.toFixed(6)}</p></div>
    {row.matches.length>0&&<ul className="space-y-2">{row.matches.map(match=><li key={match.siteId} className="rounded border bg-card p-2 text-sm"><p className="font-medium break-words">{match.description}</p><p className="text-xs text-muted-foreground">{distanceLabel(match.distanceM)} · {treatmentSiteStatusBadge(match.identityStatus).label}{match.exact?' · Exact evidence':''}{!match.canLink?' · Cannot link here':''}</p></li>)}</ul>}
    {row.unresolvedNearby>0&&<p className="text-xs text-muted-foreground">{row.unresolvedNearby} other unlinked {row.unresolvedNearby===1?'report is':'reports are'} a possible match.</p>}
    {linkable.length===0?<p className="text-sm text-muted-foreground">No existing site can be safely selected. Check the physical point before adding or changing a site.</p>:<>
      <label className="block text-sm font-semibold space-y-1">Choose the existing site<select className={control+' font-normal'} value={selection} onChange={e=>{setSelection(e.target.value);setConfirmed(false);onReset();}}><option value="">Select a site</option>{linkable.map(m=><option key={m.siteId} value={m.siteId}>{m.description} ({distanceLabel(m.distanceM)})</option>)}</select></label>
      {chosen&&<ConfirmCheck checked={confirmed} onChange={v=>{setConfirmed(v);onReset();}}>I checked both records and confirmed the same physical point.</ConfirmCheck>}
      <Button className="w-full min-h-11 sm:w-auto" disabled={!chosen||!confirmed||linking} onClick={()=>{if(chosen)onLink(row,chosen);}}>{active&&linking?'Linking…':'Link report'}</Button>
    </>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

function TreatmentSiteMap({sites,selected,onSelect}:{sites:SiteSummary[];selected:string;onSelect:(id:string)=>void}){
  const element=useRef<HTMLDivElement>(null);
  const [map,setMap]=useState<google.maps.Map|null>(null);
  const [error,setError]=useState(false);
  const pins=useMemo(()=>sites.filter(s=>s.latitude!==null&&s.longitude!==null&&Number.isFinite(s.latitude)&&Number.isFinite(s.longitude)&&!(s.latitude===0&&s.longitude===0)),[sites]);
  useEffect(()=>{
    const apiKey=import.meta.env.VITE_GOOGLEMAPS_API_KEY;
    if(!apiKey){setError(true);return;}
    let mounted=true;
    new Loader({apiKey,version:'weekly'}).importLibrary('maps').then(({Map})=>{
      if(mounted&&element.current)setMap(new Map(element.current,{center:{lat:37.7749,lng:-122.4194},zoom:12,mapTypeControl:false,streetViewControl:false,clickableIcons:false,gestureHandling:'cooperative'}));
    }).catch(()=>{if(mounted)setError(true);});
    return()=>{mounted=false;};
  },[]);
  useEffect(()=>{
    if(!map||!pins.length)return;
    const bounds=new google.maps.LatLngBounds();
    const markers=pins.map(site=>{
      const position={lat:site.latitude!,lng:site.longitude!};bounds.extend(position);
      const shape=site.reasons.length?PIN_SVG_PATHS.requests:PIN_SVG_PATHS.areas;
      const marker=new google.maps.Marker({map,position,title:site.description+' · '+(site.reasons.length?'Needs attention':treatmentSiteStatusBadge(site.status).label),icon:{path:shape.mapPath,anchor:new google.maps.Point(...shape.anchor),fillColor:site.reasons.length?MAP_COLORS.high:MAP_COLORS.complaint,fillOpacity:1,strokeColor:MAP_COLORS.stroke,strokeWeight:2,scale:1}});
      marker.addListener('click',()=>onSelect(site.id));
      return marker;
    });
    if(pins.length===1){map.setCenter(bounds.getCenter());map.setZoom(17);}else map.fitBounds(bounds,32);
    return()=>{for(const marker of markers){google.maps.event.clearInstanceListeners(marker);marker.setMap(null);}};
  },[map,pins,onSelect]);
  useEffect(()=>{const pin=pins.find(s=>s.id===selected);if(map&&pin)map.panTo({lat:pin.latitude!,lng:pin.longitude!});},[map,pins,selected]);
  return <section className={panel+' overflow-hidden'} aria-label="Map of filtered treatment sites">
    <div className="relative h-72 sm:h-96 bg-muted"><div ref={element} className="h-full w-full"/>{error&&<p role="status" className="absolute inset-0 grid place-items-center bg-muted p-4 text-center text-sm">Map unavailable. Select a site from the list below.</p>}</div>
    <p className="p-3 text-sm text-muted-foreground">{pins.length} mapped · {sites.length-pins.length} without a pin. Diamond: site. Square: needs attention. Use the list below to select any site.</p>
  </section>;
}
