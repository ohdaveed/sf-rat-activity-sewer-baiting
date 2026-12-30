/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { followUpFingerprint } from './site-follow-ups';
const boss={id:'boss',email:'boss@sfdph.org'},tech={id:'tech',email:'tech@sfdph.org'},other={id:'other',email:'other@sfdph.org'};
const siteId='11111111-1111-4111-8111-111111111111', id='22222222-2222-4222-8222-222222222222';
let findRow:undefined|(()=>Promise<any>), saveRow:undefined|((record:any)=>Promise<any>);
let row:any, rows:any[], writes:any[], site:any, member:boolean, reads:number;
class ZiteError extends Error{constructor(public code:string,message:string){super(message);}}
mock.module('zitejs/start',()=>({ZiteError}));
mock.module('zitejs/db',()=>({zite:{
  sql:async({params}:any)=>({rows:params?.[0]===boss.email?[{}]:[]}),
  auth:{findAllUsers:async()=>({records:member?[{id:tech.id,name:'Technician'}]:[],hasMore:false})},
  treatmentSites:{findOne:async()=>site,findAll:async()=>({records:[site],hasMore:false})},
  treatmentSiteFollowUps:{
    findAll:async()=>({records:rows,hasMore:false}),
    findOne:async()=>{reads++;return findRow?findRow():row;},
    create:async(data:any)=>writes.push({create:data}),
    update:async(data:any)=>saveRow?saveRow(data.record):(row={...row,...data.record},writes.push({update:data}),row),
  },
}}));
const {assignFollowUp,actOnFollowUp,loadFollowUps}=await import('./site-follow-ups.server');
const assignment=()=>({siteId,technicianId:tech.id,reason:'Check repeated activity',priority:'Normal' as const,dueDate:'2027-01-05',confirmed:true as const});
const action=(name:'start'|'findings'|'complete'|'cancel',notes?:string)=>({id,action:name,notes,fingerprint:followUpFingerprint(row),confirmed:true as const});
beforeEach(()=>{findRow=undefined;saveRow=undefined;row={id,treatmentSite:[siteId],assignedTechnician:[tech.id],status:'Open',reason:'Check repeated activity',priority:'Normal',dueDate:'2027-01-05'};rows=[];writes=[];site={id:siteId,identityStatus:'Verified',addressOrDescription:'Site 1'};member=true;reads=0;});
describe('site follow-up server controls',()=>{
  it('rejects technician assignment, retired sites, and unknown staff',async()=>{
    await expect(assignFollowUp(assignment(),tech)).rejects.toThrow('Only supervisors');
    member=false;await expect(assignFollowUp(assignment(),boss)).rejects.toThrow('team list');
    member=true;site.identityStatus='Retired';await expect(assignFollowUp(assignment(),boss)).rejects.toThrow('current treatment site');
    expect(writes).toEqual([]);
  });
  it('uses the actual supervisor identity and skips matching active retries',async()=>{
    await assignFollowUp(assignment(),boss);
    expect(writes[0].create.record).toEqual({treatmentSite:[siteId],assignedTechnician:[tech.id],reason:'Check repeated activity',priority:'Normal',dueDate:'2027-01-05',status:'Open',createdBy:['boss']});
    rows=[row];expect((await assignFollowUp(assignment(),boss)).alreadyExists).toBe(true);
    expect(writes).toHaveLength(1);
  });
  it('never returns another technician’s assignment even if the database returns it',async()=>{
    rows=[row,{...row,id:'other-row',assignedTechnician:['other']}];
    const result=await loadFollowUps(tech);
    expect(result.rows.map(r=>r.id)).toEqual([id]);expect(result.staff).toEqual([]);expect(result.sites).toEqual([]);
  });
  it('does not allow a different technician to start or read a guessed record',async()=>{
    await expect(actOnFollowUp(action('start'),other)).rejects.toThrow('not found');
    expect(writes).toEqual([]);
  });
  it('only lets the assigned technician submit findings and supervisor close',async()=>{
    await actOnFollowUp(action('start'),tech);
    row.status='In progress';
    await expect(actOnFollowUp(action('complete'),boss)).rejects.toThrow();
    await actOnFollowUp(action('findings','Activity seen'),tech,async()=>{});
    row.completionNotes='Activity seen';
    await expect(actOnFollowUp(action('complete'),tech)).rejects.toThrow();
    await actOnFollowUp(action('complete'),boss);
    expect(writes).toEqual([{update:{id,record:{status:'In progress'}}},{update:{id,record:{completionNotes:'Activity seen'}}},{update:{id,record:{status:'Completed',completedBy:['boss'],completedAt:expect.any(String)}}}]);
  });
  it('rejects stale changes and preserves findings on cancellation',async()=>{
    const stale=action('start');row.status='In progress';row.completionNotes='Keep this';
    await expect(actOnFollowUp(stale,tech)).rejects.toThrow('changed');
    await actOnFollowUp(action('cancel'),boss);
    expect(writes).toEqual([{update:{id,record:{status:'Cancelled'}}}]);
  });
  describe('two submissions at the same moment',()=>{
    // A stand-in table where both requests read the record before either one writes.
    const together=async(notes:string[],pause:()=>Promise<void>=async()=>{})=>{
      row={...row,status:'In progress'};
      let waiting=notes.length,open=()=>{};const allRead=new Promise<void>(r=>{open=r;});
      findRow=async()=>{const seen={...row};if(waiting>0){if(--waiting===0)open();await allRead;}return seen;};
      saveRow=async record=>{row={...row,...record};writes.push(record);return{...row};};
      const inputs=notes.map(n=>action('findings',n));
      return Promise.allSettled(inputs.map(input=>actOnFollowUp(input,tech,pause)));
    };
    // Every write lands before anyone checks.
    const afterBothWrote=()=>new Promise<void>(r=>setTimeout(r,5));
    it('keeps both sets of findings when each request read the record before the other wrote',async()=>{
      const results=await together(['Larvae in the north basin','Water drained, no larvae'],afterBothWrote);
      expect(results.map(r=>r.status)).toEqual(['fulfilled','fulfilled']);
      expect(row.completionNotes).toContain('Larvae in the north basin');
      expect(row.completionNotes).toContain('Water drained, no larvae');
      expect(row.completionNotes).toContain('Also sent at the same time:');
    });
    it('keeps all three when three are sent',async()=>{
      await together(['First note','Second note','Third note'],afterBothWrote);
      for(const note of ['First note','Second note','Third note'])expect(row.completionNotes).toContain(note);
    });
    it('keeps a short finding that is part of a longer one',async()=>{
      await together(['larvae','No larvae'],afterBothWrote);
      expect(row.completionNotes.split(/\n+/).sort()).toEqual(['Also sent at the same time:','No larvae','larvae']);
    });
    it('saves the same findings sent twice only once',async()=>{
      await together(['Activity seen','Activity seen'],afterBothWrote);
      expect(row.completionNotes).toBe('Activity seen');
      expect(writes).toHaveLength(2);
    });
    it('does not add findings again when the database only changed the spacing',async()=>{
      row={...row,status:'In progress'};
      saveRow=async record=>{row={...row,completionNotes:record.completionNotes.replace(/\n/g,'\r\n')};writes.push(record);return row;};
      await actOnFollowUp(action('findings','Line one\nLine two'),tech,async()=>{});
      expect(writes).toHaveLength(1);
    });
    it('never changes a follow-up that was closed in between, and says so',async()=>{
      row={...row,status:'In progress'};
      saveRow=async record=>{writes.push(record);row={...row,completionNotes:'Someone else’s findings',status:'Completed'};return row;};
      await expect(actOnFollowUp(action('findings','Mine'),tech,async()=>{})).rejects.toThrow('closed before your findings were saved');
      expect(writes).toHaveLength(1);
    });
    it('still reports success when only the check afterwards fails',async()=>{
      row={...row,status:'In progress'};
      let n=0;findRow=async()=>{if(n++)throw new Error('offline');return row;};
      await expect(actOnFollowUp(action('findings','Mine'),tech,async()=>{})).resolves.toEqual({ok:true});
    });
  });
});
describe('sites that look the same',()=>{
  it('gives supervisors and the assigned technician the GPS pin',async()=>{
    site={...site,latitude:37.77,longitude:-122.42};rows=[row];
    expect((await loadFollowUps(boss)).sites[0]).toMatchObject({latitude:37.77,longitude:-122.42});
    expect((await loadFollowUps(tech)).rows[0]).toMatchObject({latitude:37.77,longitude:-122.42});
  });
});
