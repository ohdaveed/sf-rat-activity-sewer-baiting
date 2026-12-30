import { describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { allowedFollowUpAction, followUpFingerprint, overdueFollowUp, readyForReview } from './site-follow-ups';
const tech={id:'tech',supervisor:false},other={id:'other',supervisor:false},boss={id:'boss',supervisor:true};
const open={id:'a',status:'Open',assignedTechnician:['tech'],dueDate:'2026-12-29'};
describe('follow-up workflow',()=>{
  it('starts only an active assignment belonging to the technician',()=>{
    assert.equal(allowedFollowUpAction(open,'start',tech),true);
    assert.equal(allowedFollowUpAction(open,'start',other),false);
    assert.equal(allowedFollowUpAction(open,'start',boss),false);
  });
  it('accepts findings once and permits only supervisor to close them',()=>{
    const progress={...open,status:'In progress'};
    assert.equal(allowedFollowUpAction(progress,'findings',tech),true);
    assert.equal(allowedFollowUpAction(progress,'complete',boss),false);
    const ready={...progress,completionNotes:'Field findings'};
    assert.equal(readyForReview(ready),true);
    assert.equal(allowedFollowUpAction(ready,'findings',tech),false);
    assert.equal(allowedFollowUpAction(ready,'complete',tech),false);
    assert.equal(allowedFollowUpAction(ready,'complete',boss),true);
    assert.notEqual(followUpFingerprint(progress),followUpFingerprint(ready));
  });
  it('identifies overdue assignments only when the local due day has passed',()=>{
    assert.equal(overdueFollowUp(open,'2026-12-30'),true);
    assert.equal(overdueFollowUp(open,'2026-12-29'),false);
    assert.equal(overdueFollowUp({...open,status:'Completed'},'2026-12-30'),false);
    assert.equal(overdueFollowUp({...open,dueDate:''},'2026-12-30'),false);
  });
  it('preserves closed records and limits cancellation to supervisors',()=>{
    assert.equal(allowedFollowUpAction(open,'cancel',boss),true);
    assert.equal(allowedFollowUpAction(open,'cancel',tech),false);
    for(const action of ['start','findings','complete','cancel'] as const)
      assert.equal(allowedFollowUpAction({...open,status:'Cancelled'},action,boss),false);
  });
});
