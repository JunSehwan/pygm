import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldShowClearedDepositNotice as show} from '../components/TwoWeeksProposal/depositStageView.mjs';
const base = {
  matchId:'match-current', applicationId:'app-male',
  paymentGate:{phase:'before_schedule',status:'cleared'},status:'ready',
  schedule:{status:'ready'},hasSeen:false,isMeetingConfirmed:false,
};
test('prepaid male still sees the deposit information before first schedule choice',()=>{
  assert.equal(show(base),true);
  assert.equal(show({...base,hasSeen:true}),false);
});
test('female with 0 won also sees deposit information when both conditions were cleared',()=>{
  assert.equal(show({...base,applicationId:'app-female'}),true);
});
test('never mask real deposit pending screen or post-scheduling/confirmed screens',()=>{
  assert.equal(show({...base,paymentGate:{phase:'before_schedule',status:'pending'},status:'deposit_pending'}),false);
  assert.equal(show({...base,status:'waiting_counterpart',schedule:{firstSelectorApplicationId:'app-male'}}),false);
  assert.equal(show({...base,isMeetingConfirmed:true,status:'confirmed'}),false);
  assert.equal(show({...base,status:'ready',schedule:{timeChoices:[{id:'t1'}]}}),false);
});
test('do not show for other applicants or for legacy matches without paymentGate',()=>{
  assert.equal(show({...base,applicationId:''}),false);
  assert.equal(show({...base,paymentGate:{}}),false);
});

test('pending deposit is included in the introduction screen schedule route', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync(new URL('../components/TwoWeeksProposal/IntroJourneyTab.js', import.meta.url), 'utf8');
  assert.match(source, /const showSchedule = \["deposit_pending"/);
  assert.match(source, /journey\.phase !== "deposit_pending"/);
});
test('deposit paid report uses the verified member Firebase Functions rather than the default admin session', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync(new URL('../components/TwoWeeksProposal/proposalService.js', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('export async function reportTwoWeeksMeetingDeposit'), source.indexOf('async function getFeedbackViewerFunctions'));
  assert.match(section, /getMemberServices\(viewerApplication\)/);
  assert.match(section, /httpsCallable\(member\.functions, "manageTwoWeeksMeetingDeposit"\)/);
});
