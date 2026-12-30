/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { activitySiteCandidate } from './treatment-site';
import { siteFingerprint } from './treatment-site-dashboard';
const siteId='11111111-1111-4111-8111-111111111111', sourceId='22222222-2222-4222-8222-222222222222';
const pin={location:'100 Main St',treatmentPoint:'Catch basin',exactSpot:'NW corner',latitude:37.77,longitude:-122.42};
const candidate=activitySiteCandidate(pin)!;
let site:any,source:any,reads:number,updates:any[];
class ZiteError extends Error{constructor(public code:string,message:string){super(message);}}
mock.module('zitejs/start',()=>({ZiteError}));
mock.module('zitejs/db',()=>({zite:{
  sql:async({params}:any)=>({rows:params?.[0]==='boss@sfdph.org'?[{}]:[]}),
  treatmentSites:{findOne:async()=>{reads++;return site;},update:async(input:any)=>updates.push(input)},
  activityAreas:{findOne:async()=>{reads++;return source;},update:async(input:any)=>updates.push(input)},
}}));
const {loadSiteDashboard,loadSiteTimeline,markSiteVerified,confirmSiteLink}=await import('./treatment-site-dashboard.server');
const boss={id:'boss',email:'boss@sfdph.org'},tech={id:'tech',email:'tech@sfdph.org'};
const verify=()=>({id:siteId,fingerprint:siteFingerprint(site),confirmed:true});
const link=()=>({kind:'activity' as const,sourceId,siteId,fingerprint:siteFingerprint(site),candidateFingerprint:JSON.stringify(candidate),confirmed:true});
beforeEach(()=>{site={id:siteId,...candidate,identityStatus:'Provisional'};source={id:sourceId,...pin,treatmentSite:[]};reads=0;updates=[];});
describe('supervisor treatment site operations',()=>{
  it('checks authorization before reading any site data',async()=>{
    await expect(loadSiteDashboard(tech)).rejects.toThrow('Only supervisors');
    await expect(loadSiteTimeline(siteId,tech)).rejects.toThrow('Only supervisors');
    await expect(markSiteVerified(verify(),tech)).rejects.toThrow('Only supervisors');
    await expect(confirmSiteLink(link(),tech)).rejects.toThrow('Only supervisors');
    expect(reads).toBe(0);expect(updates).toEqual([]);
  });
  it('requires an explicit confirmation and writes only verification metadata',async()=>{
    await expect(markSiteVerified({...verify(),confirmed:false},boss)).rejects.toThrow();
    await markSiteVerified(verify(),boss);
    expect(updates).toEqual([{id:siteId,record:{identityStatus:'Verified',verifiedAt:expect.any(String),verifiedBy:['boss']}}]);
  });
  it('refuses a stale or retired site and never replaces an existing report link',async()=>{
    const stale=verify();site.latitude=37.771;
    await expect(markSiteVerified(stale,boss)).rejects.toThrow('changed');
    site={id:siteId,...candidate,identityStatus:'Retired'};
    await expect(confirmSiteLink(link(),boss)).rejects.toThrow('cannot be linked');
    site.identityStatus='Provisional';source.treatmentSite=['a different site'];
    await expect(confirmSiteLink(link(),boss)).rejects.toThrow('already has a site');
    expect(updates).toEqual([]);
  });
  it('links only the requested report without altering any historical fields',async()=>{
    await confirmSiteLink(link(),boss);
    expect(updates).toEqual([{id:sourceId,record:{treatmentSite:[siteId]}}]);
    updates=[];source.exactSpot='NE corner';
    await expect(confirmSiteLink(link(),boss)).rejects.toThrow('changed');
    expect(updates).toEqual([]);
  });
});
