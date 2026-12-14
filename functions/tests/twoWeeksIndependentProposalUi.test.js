const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function load(){
  const root=path.join(__dirname,'../../components/TwoWeeksProposal');
  const context=vm.createContext({Intl,Date,Set,Number,String,Boolean,Object,Array});
  const lifecycle=fs.readFileSync(path.join(root,'proposalLifecycle.js'),'utf8').replace(/\bexport\s+/g,'');
  vm.runInContext(lifecycle+'\nthis.lifecycle=getProposalLifecycleState;',context);
  const journey=fs.readFileSync(path.join(root,'introJourneyState.js'),'utf8')
    .replace('import { getProposalLifecycleState } from "./proposalLifecycle";','').replace(/\bexport\s+/g,'');
  vm.runInContext(journey+'\nthis.journey=resolveIntroJourney;',context);
  return context;
}
const id='pair_2026';
const match={id,status:'proposed',proposalStatus:'proposed',proposalDecisionPolicy:'independent_until_both_or_deadline_v1'};
const bestMatch={match,matchId:id,candidate:{id:'another'},viewerResponse:{response:'declined'},counterpartResponse:null};
const application={id:'me',reviewStatus:'approved',matchingStatus:'proposed',currentProposal:{matchId:id,candidateApplicationId:'another',status:'proposed',response:'declined'}};
test('first private decline stays in the decision-waiting screen, not a terminated match',()=>{
  const {lifecycle,journey}=load();
  const state=lifecycle({application,bestMatch,responseStatus:'declined'});
  assert.equal(state.terminal,false);
  assert.equal(state.waitingForCounterpart,true);
  assert.equal(state.canRespond,false);
  const view=journey({application,bestMatch,responseStatus:'declined'});
  assert.equal(view.phase,'accepted');
  assert.equal(view.title,'선택을 저장했어요.');
});
test('other participant retains their independent response action',()=>{
  const {lifecycle,journey}=load();
  const app={...application,id:'another',currentProposal:{matchId:id,candidateApplicationId:'me',status:'proposed',response:'pending'}};
  const other={...bestMatch,viewerResponse:null,counterpartResponse:null};
  const state=lifecycle({application:app,bestMatch:other,responseStatus:''});
  assert.equal(state.terminal,false);
  assert.equal(state.canRespond,true);
  assert.equal(journey({application:app,bestMatch:other,responseStatus:''}).phase,'candidate');
});
