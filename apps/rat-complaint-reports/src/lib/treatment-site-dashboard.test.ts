/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { activitySiteCandidate } from './treatment-site';
import { canReviewLink, siteFingerprint, siteTimeline, summarizeRegistry, type RegistryData, type ActivityEvidence, type RegistrySite } from './treatment-site-dashboard';
const pin={location:'100 Main St',treatmentPoint:'Catch basin',exactSpot:'NW corner',latitude:37.77,longitude:-122.42};
const candidate=activitySiteCandidate(pin)!;
const site:RegistrySite={id:'s1',...candidate,identityStatus:'Provisional'};
const base:RegistryData={sites:[site],activity:[],contractor:[],requests:[],visits:[],failures:[]};
const observed=(id:string,day:string,extra:Partial<ActivityEvidence>={}):ActivityEvidence=>({id,...pin,treatmentSite:['s1'],dateObserved:day,pestsObserved:['Rats'],signsObserved:['Droppings'],...extra});
describe('treatment-site dashboard',()=>{
  it('counts recorded links and distinct recent rodent days across both apps, not duplicate logs or empty observations',()=>{
    const data=summarizeRegistry({...base,activity:[observed('a1','2026-12-10'),observed('a2','2026-12-10'),observed('old','2026-08-01'),observed('empty','2026-12-20',{pestsObserved:[],signsObserved:[]}),observed('no','2026-12-21',{noActivityObserved:true})],
      contractor:[{id:'p1',location:pin.location,treatmentSite:'s1',visit:'v1',evidenceOfActivity:['Droppings'],treated:'Baited'}],visits:[{id:'v1',dateResponded:'2026-12-12',visitType:'Pulse baiting'}]},'2026-12-29');
    expect(data.sites[0]).toMatchObject({activities:5,treatments:1,recentRatDays:2,reasons:['Rodent activity on 2 days in the past 90 days']});
  });
  it('treats waiting or sent active mosquito findings as advisory, with no false treatment failure for resolved or corrected reports',()=>{
    const larva={standingWaterSource:'Catch basin',mosquitoLifeStage:['Larvae'],pestsObserved:['Mosquitoes'],signsObserved:[]};
    const data=summarizeRegistry({...base,activity:[observed('a1','2026-12-20',larva),observed('a2','2026-12-20',larva),observed('a3','2026-12-21',{...larva,mosquitoLifeStage:['Adults']})],
      failures:[{id:'f2',activity:'a2',status:'Resolved'},{id:'f3',activity:'a3',status:'Sent'}]},'2026-12-29');
    expect(data.sites[0]).toMatchObject({openFailures:1,reasons:['1 open mosquito activity notice']});
  });
  it('does not call an inspection-only visit incomplete and retains explicit follow-up status',()=>{
    const data=summarizeRegistry({...base,contractor:[{id:'p1',location:pin.location,treatmentSite:'s1',visit:'v1',treated:'Not baited'}],visits:[{id:'v1',dateResponded:'2026-12-20',visitType:'Inspection only',reviewStatus:'Needs follow-up'}]},'2026-12-29');
    expect(data.sites[0]?.reasons).toEqual(['Pestec visit marked needs follow-up']);
  });
  it('suggests nearby unlinked single points without merging and excludes multi-point answers',()=>{
    const other={...site,id:'s2',siteReference:'old',longitude:-122.42001,identityStatus:'Verified'};
    const data=summarizeRegistry({...base,sites:[site,other],activity:[observed('a1','2026-12-10',{treatmentSite:[]}),observed('a2','2026-12-10',{treatmentSite:[],exactSpot:'NW corner, NE corner'})]},'2026-12-29');
    expect(data.review).toHaveLength(1);expect(data.review[0]?.matches.map(m=>m.siteId)).toEqual(['s1','s2']);
    expect(data.pairs).toHaveLength(1);
    expect(canReviewLink(candidate,{...site,identityStatus:'Retired'})).toBe(false);
    expect(canReviewLink(candidate,{...site,latitude:37.8})).toBe(false);
    expect(siteFingerprint(site)).not.toBe(siteFingerprint({...site,latitude:37.8}));
  });
  it('keeps histories in date order and labels indirectly related requests rather than claiming a confirmed target',()=>{
    const timeline=siteTimeline({activity:[observed('a1','2026-12-08')],contractor:[],requests:[{id:'r1',dateActivityObserved:'2026-12-09',requestNumber:'BR-1',relatedOnly:true}],visits:[],failures:[]},[{id:'p1',activity:'a1',appliedAt:'2026-12-10T18:00:00Z',product:'Larvicide',amount:1,unit:'oz',enteredByMistake:true}]);
    expect(timeline.map(e=>e.kind)).toEqual(['Pesticide application','Baiting request','Activity']);
    expect(timeline[0]?.status).toBe('Entered by mistake');
    expect(timeline[1]?.description).toContain('not a confirmed target site');
  });
});

describe('Pestec findings in site history', () => {
  const row = { id: 'point', location: pin.location, visit: 'visit' };
  it('keeps rodent and mosquito observations together and distinguishes zero from missing', () => {
    const [event] = siteTimeline({ ...base, contractor: [{
      ...row, baitPlaced: 6, baitConsumed: 0, baitUnit: 'Each',
      evidenceOfActivity: ['Droppings', 'Mosquitoes'], standingWater: 'Yes',
      mosquitoesSeen: 'Larvae', mosquitoLevel: 'High',
    }] }, []);
    for (const detail of ['Placed 6 Each', 'Consumed 0 Each', 'Droppings', 'Standing water: Yes', 'Larvae', 'High']) {
      expect(event?.description).toContain(detail);
    }
    expect(event?.description.match(/Mosquitoes/g)).toHaveLength(1);
  });

  it('distinguishes a negative check from an unanswered question', () => {
    const history = siteTimeline({ ...base, contractor: [
      { ...row, mosquitoesSeen: 'None', mosquitoLevel: 'High' },
      { ...row, id: 'unknown', standingWater: 'Not checked' },
    ] }, []);
    expect(history.find(event => event.id === 'point')?.description).toBe('No mosquitoes seen');
    expect(history.find(event => event.id === 'unknown')?.description).toBe('Standing water: Not checked');
  });

  it('keeps mosquito evidence when the mosquito check says none', () => {
    const [event] = siteTimeline({ ...base, contractor: [
      { ...row, evidenceOfActivity: ['Mosquitoes', 'Droppings'], mosquitoesSeen: 'None' },
    ] }, []);
    expect(event?.description).toBe('Mosquitoes, Droppings · No mosquitoes seen');
  });
});
