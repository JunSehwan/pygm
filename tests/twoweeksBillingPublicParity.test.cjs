'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const {POLICY_VERSION,resolveBillingPolicy,computeMeetingInvoice} = require('../functions/twoWeeksBillingPolicy');
const config = {enabled:true,version:POLICY_VERSION,effectiveAtClient:'2026-11-17T00:00:00+09:00'};
const app=(gender,createdAt)=>({basic:{gender},createdAt,deposit:{balance:0},billingBenefits:{}});

test('new male / female signup after go-live have 25000 / 15000 due at mutual acceptance',()=>{
  const male=app('male','2026-11-17T00:00:01+09:00');
  const female=app('female','2026-11-17T00:00:01+09:00');
  for(const [a,expected] of [[male,25000],[female,15000]]) {
    const policy=resolveBillingPolicy({application:a,config});
    assert.equal(policy.version,POLICY_VERSION);
    assert.equal(computeMeetingInvoice({application:a,policy}).totalDue,expected);
  }
});
test('pre-start applicant is legacy; merely deploying landing changes no billing',()=>{
  assert.equal(resolveBillingPolicy({application:app('female','2026-11-16T23:59:59+09:00'),config}).version,'legacy');
  assert.equal(resolveBillingPolicy({application:app('male','2026-11-17T00:00:01+09:00'),config:{enabled:false}}).version,'legacy');
});
test('frip benefit requires explicit verified admin approval',()=>{
  const female=app('female','2026-11-17T00:00:01+09:00');
  female.billingBenefits.externalFirstMeeting={status:'approved',paymentVerified:true,verifiedByUid:'admin',usedMatchId:''};
  assert.equal(computeMeetingInvoice({application:female,policy:resolveBillingPolicy({application:female,config})}).totalDue,0);
});
test('visible landing, guide, consent and application confirmation agree with paid pricing',()=>{
  const files=[
    'components/TwoWeeksLanding/LandingEditorialSections.js',
    'components/TwoWeeksLanding/constants.js',
    'components/TwoWeeksLanding/PricingSection.js',
    'components/TwoWeeksGuide/index.js',
    'components/TwoWeeksGuide/guideData.js',
    'components/TwoWeeksRegister/constants.js',
  ];
  const content=files.map(read).join('\n');
  for (const expected of ['5,000','20,000','10,000']) assert.match(content,new RegExp(expected));
  assert.doesNotMatch(content,/매칭비(?:\s*현재)?\s*무료|여성(?:은|에게)?\s*(?:만남\s*)?보증금\s*0원|남성에게만\s*만남\s*보증금/);
  assert.doesNotMatch(read('components/TwoWeeksRegister/ConsentAgreementPanel.js'),/여성 만남 보증금은 면제|여성 회원은 만남 보증금 입금 없이 참여/);
  assert.doesNotMatch(read('components/TwoWeeksRegister/twoweeksApplicationService.js'),/현재 모집회차의 만남보증금은 면제/);
  assert.doesNotMatch(read('constants/pricing.js'),/MATCHING_FEE_ACTIVE\s*=\s*false/);
});
