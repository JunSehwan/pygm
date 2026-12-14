const test = require('node:test');
const assert = require('node:assert/strict');
const {isTwoWeeksMatchingTestApplication, hasTwoWeeksMatchingIdentity} = require('../twoWeeksTestAuth');
const {unavailable} = require('../twoWeeksSafeMatch');

function application(phone, changes = {}) {
  return {status:'approved',reviewStatus:'approved',matchingStatus:'not_started',nextRoundStatus:'ready',
    basic:{phoneNormalized:phone},deposit:{status:'pending',requestStage:'later'},...changes};
}

test('legacy reserved QA numbers match without the newer isolated UID or real verification flags', () => {
  for (let suffix=1;suffix<=9;suffix++) {
    const phone='0100000000'+suffix;
    for (const marker of [{testMode:true,uid:'old-anonymous-uid'}, {phoneIdentityVerification:{provider:'TEST_OTP'}},
      {uid:'twqa_'+phone}]) {
      const legacy=application(phone,marker);
      assert.equal(isTwoWeeksMatchingTestApplication(legacy),true);
      assert.equal(hasTwoWeeksMatchingIdentity(legacy),true);
      assert.equal(unavailable(legacy),'');
    }
  }
});
test('reserved QA phone formats normalize consistently across saved basic and identity fields', () => {
  const legacy=application('+82 10-0000-0001',{testMode:true,phoneIdentityVerification:{provider:'TEST_OTP',phone:'010-0000-0001'}});
  assert.equal(hasTwoWeeksMatchingIdentity(legacy),true);
  assert.equal(unavailable(legacy),'');
});
test('an ordinary unverified member cannot use a test flag as identity proof', () => {
  for (const marker of [{testMode:true},{phoneIdentityVerification:{provider:'TEST_OTP'}},{uid:'twqa_01055551111'}]) {
    const row=application('01055551111',marker);
    assert.equal(isTwoWeeksMatchingTestApplication(row),false);
    assert.equal(hasTwoWeeksMatchingIdentity(row),false);
    assert.equal(unavailable(row),'본인인증 필요');
  }
});
test('a fabricated TEST_OTP result on an ordinary number cannot masquerade as real verification', () => {
  const row=application('01055551111',{testMode:true,basic:{phoneNormalized:'01055551111',phoneVerified:true},
    phoneIdentityVerification:{provider:'TEST_OTP',phone:'01055551111',verified:true}});
  assert.equal(hasTwoWeeksMatchingIdentity(row),false);
  assert.equal(unavailable(row),'본인인증 필요');
});
test('unmarked, contradictory or real-identity reserved records do not get a QA exception', () => {
  const rows=[application('01000000001'),application('01000000001',{testMode:true,phoneIdentityVerification:{provider:'TEST_OTP',phone:'01055551111'}}),
    application('01000000001',{testMode:true,phoneIdentityVerification:{provider:'PORTONE'}}),
    application('01000000001',{testMode:true,phoneIdentityVerification:{ci:'actual-identity-key'}})];
  for (const row of rows) {
    assert.equal(isTwoWeeksMatchingTestApplication(row),false);
    assert.equal(hasTwoWeeksMatchingIdentity(row),false);
    assert.equal(unavailable(row),'본인인증 필요');
  }
});
test('ordinary members still require matching verified phones and the existing verification flags', () => {
  const verified=application('01055551111',{basic:{phoneNormalized:'01055551111',phoneVerified:true},
    phoneIdentityVerification:{phone:'01055551111',verified:true,provider:'PORTONE'}});
  assert.equal(hasTwoWeeksMatchingIdentity(verified),true);
  assert.equal(unavailable(verified),'');
  assert.equal(hasTwoWeeksMatchingIdentity({...verified,basic:{...verified.basic,phoneVerificationSkipped:true}}),false);
  assert.equal(hasTwoWeeksMatchingIdentity({...verified,phoneIdentityVerification:{...verified.phoneIdentityVerification,verified:false}}),false);
});
