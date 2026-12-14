const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const compatibilityModule = import(pathToFileURL(path.resolve(__dirname, '../../components/TwoWeeksShared/matchingCompatibility.js')).href);
const displayModule = import(pathToFileURL(path.resolve(__dirname, '../../components/TwoWeeksProposal/matchingReasonDisplay.mjs')).href);

function member(gender, birthYear, options={}) {
  return {
    basic: { gender, birthYear, activityAreas: options.areas || ['강남구', '서초구'], availableTimeSlots: options.times || ['토요일 낮'] },
    matchingPreferences: {
      preferredAgeRange: { min: 30, max: 43 },
      marriagePlan: 'within_5_years', childrenPlan: 'preferably',
      smoking: 'non_smoker', drinkingFrequency: 'monthly_1_2',
      ...options.preferences,
    },
    identity: { jobCategory: options.job || '회사원' },
    profileTraits: { interests: options.interests || [] },
  };
}

test('three distinct, specific, verified public matching reasons are selected', async () => {
  const { calculateMatchingCompatibility } = await compatibilityModule;
  const a = member('male', 1987, {interests:['러닝','카페','사진']});
  const b = member('female', 1989, {interests:['카페','러닝']});
  const score = calculateMatchingCompatibility(a,b);
  assert.equal(score.reasonVersion, 'public_v4');
  assert.equal(score.reasons.length,3);
  assert.equal(new Set(score.reasonDetails.map((x) => x.code)).size,3);
  assert.ok(score.reasons.some((s) => s.includes('러닝') && s.includes('카페')));
  assert.ok(score.reasons.some((s) => s.includes('강남구') && s.includes('토요일 낮')));
  assert.equal(score.reasons.filter((s) => s.includes('연령') || s.includes('나이')).length,1);
  assert.ok(score.reasons.every((s) => !/점수|신뢰도|MBTI|종교|궁합|반드시/.test(s)));
});

test('same-age couples do not get duplicate age explanations', async () => {
  const { calculateMatchingCompatibility } = await compatibilityModule;
  const score = calculateMatchingCompatibility(member('male',1988), member('female',1988));
  assert.equal(score.reasons.length,3);
  assert.equal(score.reasons.filter((s) => s.includes('연령') || s.includes('나이')).length,1);
  assert.ok(score.reasons.some((s) => s.includes('결혼') && s.includes('자녀')));
});

test('one-sided or missing age preference must not claim mutual preference', async () => {
  const { calculateMatchingCompatibility } = await compatibilityModule;
  const a = member('male', 1987);
  const b = member('female', 1988, { preferences: { preferredAgeRange: null } });
  const score = calculateMatchingCompatibility(a,b);
  assert.equal(score.preferenceFit.mutualAge,false);
  assert.ok(score.reasons.every((s) => !s.includes('희망 연령')));
  assert.ok(score.reasons.some((s) => s.includes('활동') || s.includes('생활권')));
});

test('a preference conflict is never described as shared values', async () => {
  const { calculateMatchingCompatibility } = await compatibilityModule;
  const a = member('male',1987,{ preferences: { marriagePlan:'within_2_years', childrenPlan:'definitely' }});
  const b = member('female',1988,{ preferences: { marriagePlan:'no_intent', childrenPlan:'no' }});
  const score = calculateMatchingCompatibility(a,b);
  assert.equal(score.eligible,false);
  assert.ok(score.reasons.every((s) => !/결혼|자녀/.test(s)));
});

test('sensitive religious details are never used in public explanations', async () => {
  const { calculateMatchingCompatibility } = await compatibilityModule;
  const a = member('male',1987,{preferences:{religion:'christian',religionPreference:'same_only'}});
  const b = member('female',1988,{preferences:{religion:'christian',religionPreference:'same_only'}});
  a.consents={religionSensitive:true}; b.consents={religionSensitive:true};
  const score = calculateMatchingCompatibility(a,b);
  assert.ok(score.reasons.every((s) => !/종교|기독교|가톨릭/.test(s)));
});

test('manager note is shown together with non-overlapping reasons, max 3', async () => {
  const { getCustomerMatchingReasons } = await displayModule;
  const { calculateMatchingCompatibility } = await compatibilityModule;
  const score = calculateMatchingCompatibility(member('male',1987),member('female',1989));
  const displayed = getCustomerMatchingReasons({...score,operatorNote:'두 분의 생활권이 가까워서 소개했어요.'});
  assert.equal(displayed[0], '두 분의 생활권이 가까워서 소개했어요.');
  assert.equal(displayed.length,3);
  assert.ok(displayed.slice(1).every((x)=> !x.includes('생활권')));
  assert.deepEqual(getCustomerMatchingReasons(score),score.reasons);
});

test('empty or malformed score never adds invented reasons', async () => {
  const { getCustomerMatchingReasons } = await displayModule;
  assert.deepEqual(getCustomerMatchingReasons({}),[]);
  assert.deepEqual(getCustomerMatchingReasons(null),[]);
  assert.deepEqual(getCustomerMatchingReasons({reasons:['', null],operatorNote:'매칭매니저가 검토했어요.'}),['매칭매니저가 검토했어요.']);
});


test('historical stored explanations with religion or contact details stay hidden', async () => {
  const { getCustomerMatchingReasons } = await displayModule;
  const display = getCustomerMatchingReasons({
    operatorNote: '상대 연락처는 010-1234-5678입니다.',
    reasons: ['기독교 신앙이 맞아요.', '강남구 생활권이 겹쳐요.', '서로 희망하는 연령대에 들어가요.'],
  });
  assert.deepEqual(display, ['강남구 생활권이 겹쳐요.', '서로 희망하는 연령대에 들어가요.']);
});
