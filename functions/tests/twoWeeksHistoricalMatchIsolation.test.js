const test = require('node:test');
const assert = require('node:assert/strict');
const {__test} = require('../twoWeeksFeedbackLifecycle');

test('old feedback cannot clear the newer pending proposal',()=>{
  const newer = {currentProposal:{matchId:'match_new'}, matchingStatus:'proposed', lastCompletedMatchId:'match_old'};
  assert.equal(__test.canProcessFeedbackForMatch(newer,'match_old'),false);
  assert.equal(__test.canProcessFeedbackForMatch(newer,'match_new'),true);
});
test('current feedback after a completed meeting can be applied',()=>{
  assert.equal(__test.canProcessFeedbackForMatch({currentProposal:{matchId:'match_current'}},'match_current'),true);
  assert.equal(__test.canProcessFeedbackForMatch({lastCompletedMatchId:'match_current'},'match_current'),true);
});
test('previously processed match cannot overwrite a later completed round',()=>{
  assert.equal(__test.canProcessFeedbackForMatch({lastCompletedMatchId:'match_new'},'match_old'),false);
});
