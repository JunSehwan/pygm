const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const model=import(pathToFileURL(path.join(__dirname,'../../components/TwoWeeksAdmin/introHistoryModel.mjs')).href);

test('introductions group each pair, independently recorded responses and confidential reasons', async()=>{
  const {buildIntroHistory,getMemberDeclineBreakdown}=await model;
  const matches=[
    {id:'pair_old',maleApplicationId:'m',femaleApplicationId:'f',maleName:'남',femaleName:'여',status:'declined',declinedByApplicationId:'f',createdAtClient:'2026-11-05T00:00:00Z'},
    {id:'pair_new',maleApplicationId:'m',femaleApplicationId:'f',maleName:'남',femaleName:'여',status:'declined',proposalResponseSummary:{m:{response:'accepted'},f:{response:'declined'}},createdAtClient:'2026-11-09T00:00:00Z'},
  ];
  const applications=[{id:'m',basic:{nickname:'남성'}},{id:'f',basic:{nickname:'여성'}}];
  const responses=[{matchId:'pair_new',viewerApplicationId:'m',candidateApplicationId:'f',response:'accepted'},{matchId:'pair_new',viewerApplicationId:'f',candidateApplicationId:'m',response:'declined'}];
  const reasons=[{matchId:'pair_old',declinedByApplicationId:'f',reasonCode:'photo_attraction',reasonLabel:'사진·외적 호감'},{matchId:'pair_new',declinedByApplicationId:'f',reasonCode:'basic_conditions',reasonLabel:'기본 조건'}];
  const rows=buildIntroHistory(matches,applications,responses,reasons);
  assert.equal(rows.length,2);
  assert.equal(rows[0].maleResponse,'수락');
  assert.equal(rows[0].femaleResponse,'거절');
  assert.equal(rows[1].femaleResponse,'거절');
  assert.equal(rows[1].maleResponse,'기록 없음');
  assert.equal(getMemberDeclineBreakdown(rows,'f').length,2);
  assert.deepEqual(getMemberDeclineBreakdown(rows,'m'),[]);
});

test('expired introduction distinguishes actual nonresponse from rejection',async()=>{
  const {buildIntroHistory}=await model;
  const rows=buildIntroHistory([{id:'expired',maleApplicationId:'m',femaleApplicationId:'f',status:'proposal_expired',expiration:{nonResponderApplicationIds:['f'],acceptedApplicationIds:[],declinedApplicationIds:['m']},declinedByApplicationId:'m'}]);
  assert.equal(rows[0].maleResponse,'거절');
  assert.equal(rows[0].femaleResponse,'무응답');
});

test('two independent declines are visible with both private reasons after finalization', async () => {
  const {buildIntroHistory, getRecentClosedIntroHistory} = await model;
  const matches = [
    {id:'older', maleApplicationId:'m1',femaleApplicationId:'f1',status:'declined',
      createdAtClient:'2026-11-08T12:00:00Z',proposalDecisionFinalizedAtClient:'2026-11-09T12:00:00Z',
      proposalResponseSummary:{m1:{response:'declined'},f1:{response:'declined'}}},
    {id:'newer-proposal',maleApplicationId:'m2',femaleApplicationId:'f2',status:'proposed',createdAtClient:'2026-11-10T13:00:00Z'},
  ];
  const reasons = [
    {matchId:'older',declinedByApplicationId:'m1',reasonCode:'photo_attraction',reasonLabel:'사진·외적 호감'},
    {matchId:'older',declinedByApplicationId:'f1',reasonCode:'basic_conditions',reasonLabel:'기본 조건',reasonText:''},
  ];
  const all = buildIntroHistory(matches,[],[],reasons);
  const recent = getRecentClosedIntroHistory(all);
  assert.equal(recent.length, 1);
  assert.equal(recent[0].id, 'older');
  assert.equal(recent[0].maleResponse, '거절');
  assert.equal(recent[0].femaleResponse, '거절');
  assert.equal(recent[0].reasons.length, 2);
  assert.equal(recent[0].date, '2026-11-09T12:00:00Z');
});

test('terminated proposals sort by decision time, not proposal creation time', async () => {
  const {buildIntroHistory,getRecentClosedIntroHistory} = await model;
  const matches = [
    {id:'created-first',maleApplicationId:'m',femaleApplicationId:'f1',status:'declined',createdAtClient:'2026-11-01T00:00:00Z',proposalDecisionFinalizedAtClient:'2026-11-13T00:00:00Z'},
    {id:'created-later',maleApplicationId:'m',femaleApplicationId:'f2',status:'declined',createdAtClient:'2026-11-10T00:00:00Z',proposalDecisionFinalizedAtClient:'2026-11-10T12:00:00Z'},
  ];
  assert.deepEqual(getRecentClosedIntroHistory(buildIntroHistory(matches,[],[],[])).map((row)=>row.id),['created-first','created-later']);
});

test('old reasons missing are not invented; member selection stays match-specific', async () => {
  const {buildIntroHistory} = await model;
  const matches = [{id:'m0',maleApplicationId:'m',femaleApplicationId:'f',status:'declined',declinedByApplicationId:'f',createdAt:{seconds:1771000000}}];
  const rows = buildIntroHistory(matches,[],[{matchId:'another',viewerApplicationId:'m',candidateApplicationId:'f',response:'declined'}],[]);
  assert.equal(rows[0].maleResponse,'기록 없음');
  assert.equal(rows[0].femaleResponse,'거절');
  assert.deepEqual(rows[0].reasons,[]);
  assert.match(rows[0].date,/^2026-/);
});
