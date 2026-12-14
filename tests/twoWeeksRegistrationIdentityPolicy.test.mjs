import test from 'node:test';
import assert from 'node:assert/strict';
import {existingRegistrationReason} from '../components/TwoWeeksRegister/registrationIdentityPolicy.mjs';
test('verified duplicate phone is a navigation outcome, including the generic submission rejection',()=>{
  assert.equal(existingRegistrationReason({code:'functions/already-exists',details:{duplicateKind:'phone'}}),'phone');
  assert.equal(existingRegistrationReason({message:'이미 가입된 연락처 또는 본인인증 정보가 있습니다. 새로 가입하지 말고 기존 신청현황에서 확인해주세요.'}),'phone');
});
test('CI-only changed-phone cases require account recovery and never authorize a phone session',()=>{
  assert.equal(existingRegistrationReason({code:'functions/already-exists',details:{duplicateKind:'identity'}}),'identity');
  assert.equal(existingRegistrationReason({message:'동일한 본인인증 정보로 등록된 신청이 있습니다. 연락처를 변경한 이력이 있으면 문의해주세요.'}),'identity');
});
test('network failure, cancellation and expired identity cannot masquerade as existing membership',()=>{
  for(const code of ['functions/unavailable','functions/deadline-exceeded','functions/cancelled']) assert.equal(existingRegistrationReason({code,message:'본인인증 확인 실패'}),'');
});
