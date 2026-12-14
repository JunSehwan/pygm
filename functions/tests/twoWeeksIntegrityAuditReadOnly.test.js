const test = require('node:test');
const assert = require('node:assert/strict');
const {inspectTwoWeeksIntegrity} = require('../scripts/twoWeeksIntegrityAudit');

test('read-only audit flags stale cancellation link and deposit mismatch without mutating input', () => {
  const applications = [
    {id:'a',matchingStatus:'not_started',currentProposal:{matchId:'cancelled'},deposit:{balance:10000,status:'confirmed',requiredBalance:20000}},
    {id:'b',matchingStatus:'not_started',deposit:{status:'waived',balance:0}},
  ];
  const matches=[{id:'cancelled',status:'cancelled',maleApplicationId:'a',femaleApplicationId:'b'}];
  const before=JSON.stringify({applications,matches});
  const report=inspectTwoWeeksIntegrity(applications,matches);
  assert.equal(report.counts.TERMINAL_MATCH_LINK,1);
  assert.equal(report.counts.WAITING_WITH_CURRENT_MATCH,1);
  assert.equal(report.counts.CONFIRMED_INSUFFICIENT_BALANCE,1);
  assert.equal(report.issues.length,3);
  assert.equal(JSON.stringify({applications,matches}),before);
});

test('audit flags new match pointing at previous users, duplicate links, and missing member', () => {
  const applications=[{id:'a',currentProposal:{matchId:'x'}},{id:'b',currentProposal:{matchId:'x'}}];
  const matches=[
    {id:'x',status:'proposed',maleApplicationId:'a',femaleApplicationId:'b'},
    {id:'y',status:'confirmed',maleApplicationId:'a',femaleApplicationId:'missing'},
  ];
  const report=inspectTwoWeeksIntegrity(applications,matches);
  assert.equal(report.counts.MULTIPLE_ACTIVE_MATCHES,1);
  assert.equal(report.counts.ACTIVE_LINK_MISMATCH,1);
  assert.equal(report.counts.MISSING_PARTICIPANT,1);
});

test('audit reports clean active pair as no issues', () => {
  const applications=[{id:'a',matchingStatus:'proposed',currentProposal:{matchId:'x'},deposit:{balance:20000,requiredBalance:20000,status:'confirmed'}},
    {id:'b',matchingStatus:'proposed',currentProposal:{matchId:'x'},deposit:{status:'waived',balance:0}}];
  const matches=[{id:'x',status:'proposed',maleApplicationId:'a',femaleApplicationId:'b'}];
  assert.equal(inspectTwoWeeksIntegrity(applications,matches).issues.length,0);
});
