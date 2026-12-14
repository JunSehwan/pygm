const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const MODULE = path.join(__dirname, '../twoWeeksMatchingAvailability.js');
const ARCHIVED = 'old-completed-match';
function factory({status='completed', matchStatus='completed', withProposal=true} = {}) {
  const updates = [];
  const application = {id:'app-owner', status:'approved', reviewStatus:'approved', matchingStatus:status,
    nextRoundStatus:'ready', matchingAvailability:'active', deposit:{status:'confirmed', balance:30000},
    lastCompletedMatchId:ARCHIVED,
    ...(withProposal ? {currentProposal:{matchId:ARCHIVED,candidateApplicationId:'other-app'}} : {})};
  const match = {maleApplicationId:'app-owner',femaleApplicationId:'other-app',status:matchStatus};
  const db = {
    collection(collection) {return {doc(id) {return {id, path:`${collection}/${id}`,async get(){
      return collection === 'twoweeksApplications' ? {id,exists:true,data:()=>application} :
        {id,exists:true,data:()=>match};}};}};},
    batch() {return {set(ref, patch, options) {updates.push({path:ref.path,patch,options});},async commit(){}};},
  };
  const firestore = () => db;
  firestore.FieldValue = {delete:()=>({__delete:true}),serverTimestamp:()=>({__serverTime:true})};
  const admin={apps:[{}],firestore};
  class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
  const dependencies={
    'firebase-functions/v2/https':{onCall:(_,cb)=>cb,HttpsError},
    'firebase-admin':admin,
    './twoWeeksCallerAuth':{assertApplicationOwner:async()=>true},
    './twoWeeksDepositPolicy':{isParticipationEligible:(deposit)=>deposit.status==='confirmed'},
    './twoWeeksSanctionPolicy':{isMatchingRestricted:()=>false},
    './twoWeeksProfilePhotoPolicy':{TWOWEEKS_MIN_PROFILE_PHOTOS:3,hasMatchingEligibleTwoWeeksProfilePhotos:()=>true},
  };
  const mockModule={exports:{}};
  vm.runInNewContext(fs.readFileSync(MODULE,'utf8'),{require:(name)=>{if (!dependencies[name]) throw Error(name); return dependencies[name];},module:mockModule,exports:mockModule.exports,process,console,Date}, {filename:MODULE});
  return {handler:mockModule.exports.setTwoWeeksMatchingAvailability,updates};
}
const request = {auth:{uid:'owner'},data:{applicationId:'app-owner',action:'resume'}};
test('completed match with legacy currentProposal: resume clears transient state, leaves old match intact', async()=>{
  const {handler,updates}=factory();
  const result=await handler(request);
  assert.equal(result.matchingStatus,'not_started');
  const app=updates.find(x=>x.path==='twoweeksApplications/app-owner');
  assert.equal(app.patch.matchingStatus,'not_started');
  assert.equal(app.patch.nextRoundStatus,'ready');
  assert.equal(app.patch.matchingAvailability,'active');
  assert.equal(app.patch.currentProposal.__delete,true);
  assert.equal(app.patch.schedule.__delete,true);
  assert.ok(updates.find(x=>x.path==='twoweeksMatches/'+ARCHIVED));
});
test('active match never resumes',async()=>{
  const {handler,updates}=factory({status:'proposed',matchStatus:'proposed'});
  await assert.rejects(handler(request), /진행 중인 매칭/);
  assert.equal(updates.length,0);
});
test('completed application but unclosed match never resumes',async()=>{
  const {handler,updates}=factory({status:'completed',matchStatus:'proposed'});
  await assert.rejects(handler(request), /종료된 것으로 확인되지/);
  assert.equal(updates.length,0);
});
