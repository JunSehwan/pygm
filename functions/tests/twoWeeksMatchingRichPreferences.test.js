const {test} = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

const modulePromise = import(pathToFileURL(path.resolve(__dirname, '../../components/TwoWeeksShared/matchingCompatibility.js')).href);
function member(gender, birthYear, options={}) {
  return {
    basic: {gender, birthYear, activityAreas:['강남구'], availableTimeSlots:['토요일 낮']},
    matchingPreferences: {marriagePlan:'open',childrenPlan:'discuss',religion:'none',smoking:'non_smoker',drinkingFrequency:'rarely', ...options.matchingPreferences},
    profileTraits: {interests:options.interests || []},
    identity: {jobCategory:options.jobCategory || '회사원'},
  };
}
test('two-sided age preference is preferred to arbitrary older-male age gap', async () => {
  const {calculateMatchingCompatibility} = await modulePromise;
  const male=member('male',1987,{matchingPreferences:{preferredAgeRange:{min:33,max:39}}});
  const female=member('female',1989,{matchingPreferences:{preferredAgeRange:{min:34,max:43}}});
  const score=calculateMatchingCompatibility(male,female);
  assert.equal(score.preferenceFit.mutualAge,true);
  assert.ok(score.reasons.some((reason)=>reason.includes('희망하는 연령대')));
  const femaleTooOld=member('female',1975,{matchingPreferences:{preferredAgeRange:{min:34,max:43}}});
  const mismatch=calculateMatchingCompatibility(male,femaleTooOld);
  assert.equal(mismatch.preferenceFit.mutualAge,false);
  assert.ok(score.total>mismatch.total);
});
test('interest match changes recommendation and never exposes MBTI compatibility claims',async()=>{
  const {calculateMatchingCompatibility}=await modulePromise;
  const a=member('male',1987,{interests:['러닝','카페']});
  const b=member('female',1988,{interests:['러닝','여행']});
  const c=member('female',1988,{interests:['드라이브','영화·드라마']});
  const ab=calculateMatchingCompatibility(a,b);
  const ac=calculateMatchingCompatibility(a,c);
  assert.equal(ab.preferenceFit.sharedInterests[0],'러닝');
  assert.ok(ab.total>ac.total);
  assert.equal(ab.reasons.some(x=>x.includes('MBTI')),false);
});
test('legacy optional fields are neutral and do not block matching',async()=>{
  const {calculateMatchingCompatibility}=await modulePromise;
  const a=member('male',1987);const b=member('female',1987);
  const result=calculateMatchingCompatibility(a,b);
  assert.equal(result.complete,true);
  assert.ok(result.total<=100 && result.total>=0);
  assert.equal(result.breakdown.interests,0);
});
test('missing optional religious answer does not remove member from recommendation pool',async()=>{
  const {calculateMatchingCompatibility}=await modulePromise;
  const male=member('male',1987,{matchingPreferences:{religion:'',religionPreference:''}});
  const female=member('female',1988,{matchingPreferences:{religion:'',religionPreference:''}});
  const result=calculateMatchingCompatibility(male,female);
  assert.equal(result.complete,true);
  assert.equal(result.eligible,true);
  assert.equal(result.breakdown.religion,0);
  assert.ok(result.total >= 0 && result.total <= 100);
});
test('religion from legacy profiles without separate consent is not scored or blocking', async () => {
  const {calculateMatchingCompatibility}=await modulePromise;
  const male=member('male',1987,{matchingPreferences:{religion:'christian',religionPreference:'same_only'}});
  const female=member('female',1988,{matchingPreferences:{religion:'buddhist',religionPreference:'same_only'}});
  const withoutConsent=calculateMatchingCompatibility(male,female);
  assert.equal(withoutConsent.eligible,true);
  assert.equal(withoutConsent.breakdown.religion,0);
  assert.ok(!withoutConsent.blockers.some(x=>x.code==='RELIGION_CONFLICT'));
  assert.ok(!withoutConsent.reasonDetails.some(x=>x.code==='RELIGION_FIT'));
  male.consents={religionSensitive:true};female.consents={religionSensitive:true};
  const consented=calculateMatchingCompatibility(male,female);
  assert.equal(consented.eligible,false);
  assert.ok(consented.blockers.some(x=>x.code==='RELIGION_CONFLICT'));
});
