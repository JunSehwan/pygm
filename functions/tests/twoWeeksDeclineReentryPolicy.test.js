const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDeclineReentryPatch, mayResumeAfterDecline } = require('../twoWeeksDeclineReentry');

const base = { status:'approved',reviewStatus:'approved',matchingStatus:'proposed',matchingAvailability:'active',nextRoundStatus:'ready',currentProposal:{matchId:'m1'} };
test('both ordinary participants return to the matching pool after one declines',()=>{
  const result = buildDeclineReentryPatch(base);
  assert.deepEqual(result,{matchingStatus:'not_started',matchingAvailability:'active',nextRoundStatus:'ready'});
  assert.equal(base.currentProposal.matchId,'m1'); // history remains intact
});
test('a voluntary pause never becomes active due to a counterpart decline',()=>{
  const actual = buildDeclineReentryPatch({...base,matchingAvailability:'paused',nextRoundStatus:'user_paused'});
  assert.deepEqual(actual,{matchingStatus:'paused'});
});
test('no-show sanction, admin review, and refund hold remain protected',()=>{
  assert.equal(mayResumeAfterDecline({...base,nextRoundStatus:'admin_review'}),false);
  assert.equal(mayResumeAfterDecline({...base,deposit:{status:'refund_requested'}}),false);
  assert.equal(mayResumeAfterDecline({...base,sanctionSummary:{status:'manual_review'}}),false);
  assert.equal(mayResumeAfterDecline({...base,status:'withdrawn'}),false);
});
