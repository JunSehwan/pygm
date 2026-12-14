const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = path.join(__dirname,'../../components/TwoWeeksAdmin');
const load = (name) => import(pathToFileURL(path.join(root, name)).href);
test('last introduction counts declined and completed matches, not application edits',async()=>{
  const {buildMatchingWaitSummaries}=await load('matchingWaitModel.mjs');
  const apps=[{id:'a',createdAt:'2026-10-01T00:00:00Z'},{id:'b',submittedAt:'2026-11-05T00:00:00Z'}];
  const matches=[{id:'first',maleApplicationId:'a',femaleApplicationId:'z',createdAtClient:'2026-10-30T00:00:00Z',status:'declined'},
    {id:'second',maleApplicationId:'a',femaleApplicationId:'c',createdAtClient:'2026-11-07T00:00:00Z',status:'completed'}];
  const result=buildMatchingWaitSummaries(apps,matches,Date.parse('2026-11-09T00:00:00Z'));
  assert.equal(result.get('a').label,'마지막 소개 2일 전 · 누적 2회');
  assert.equal(result.get('b').label,'가입 4일 경과 · 소개 이력 없음');
});
test('missing match timestamp is not fabricated',async()=>{
  const {buildMatchingWaitSummaries}=await load('matchingWaitModel.mjs');
  const result=buildMatchingWaitSummaries([{id:'x'}],[{id:'m',femaleApplicationId:'x'}]);
  assert.equal(result.get('x').label,'소개 1회 · 날짜 확인 필요');
});
test('fee waiver and external platform entitlements are separate',async()=>{
  const {summarizeBillingBenefits}=await load('billingBenefitSummary.mjs');
  const a=summarizeBillingBenefits({billingBenefits:{feeWaivers:{granted:3,used:1,available:2},externalFirstMeeting:{status:'approved'},
    feeHistory:[{type:'bank_payment',amount:5000},{type:'consumed',amount:5000,source:'new_payment'}]}});
  assert.equal(a.waivedGranted,3);
  assert.equal(a.waivedUsed,1);
  assert.equal(a.waivedAvailable,2);
  assert.equal(a.externalStatus,'결제 확인 · 첫 만남 미사용');
  assert.equal(a.paymentCount,1);
  assert.equal(a.usedFeeCount,1);
  const b=summarizeBillingBenefits({billingBenefits:{externalFirstMeeting:{status:'approved'}}});
  assert.equal(b.waivedAvailable,0);
  assert.equal(b.waivedGranted,null);
});
test('admin detail opens every main disclosure by default; links target proper section',()=>{
  const modal=fs.readFileSync(path.join(root,'ApplicantModal.js'),'utf8');
  const complete=fs.readFileSync(path.join(root,'../TwoWeeksRegister/CompletePage.js'),'utf8');
  assert.match(modal,/AdminDisclosure\(\{ title, hint, children, initialOpen = true \}/);
  assert.equal((modal.match(/<AdminDisclosure key=/g)||[]).length,5);
  assert.match(complete,/&section=my&tab=status/);
});

test('matching photos enlarge without changing the selected candidate; landing and registration routes stay distinct',()=>{
  const matching=fs.readFileSync(path.join(root,'MatchingTab.js'),'utf8');
  const landing=fs.readFileSync(path.join(root,'../TwoWeeksLanding/constants.js'),'utf8');
  const reviewPending=fs.readFileSync(path.join(root,'../TwoWeeksRegister/ReviewPendingCompletePage.js'),'utf8');
  assert.match(matching,/getCandidatePhotos\(application\)/);
  assert.match(matching,/onZoom\(\{ photos:/);
  assert.match(matching,/setPhotoViewer\(null\)/);
  assert.match(matching,/waitLabel=\{waitSummaries\.get\(item\.id\)\?\.label/);
  assert.match(landing, /dashboard\?section=home/);
  assert.match(reviewPending, /\?section=my&tab=status/);
});
