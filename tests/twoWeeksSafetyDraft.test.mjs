import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {safeLocalDraft} from '../components/TwoWeeksRegister/registrationDraftPolicy.mjs';
import {prepareRegistrationImage} from '../components/TwoWeeksRegister/registrationUploadPolicy.mjs';
test('browser drafts retain only allowlisted region and time choices',()=>{
  const draft=safeLocalDraft({requestedPhone:'01012345678',identityVerifiedData:{ci:'secret'},screenName:'review',form:{name:'개인정보',phone:'01012345678',religion:'christian',organizationName:'회사명',schoolName:'학교명',activityAreas:['강남구','01012345678'],preferredArea:'연락처',availableTimeSlots:['토요일 낮'],verificationDocument:{url:'secret'}}});
  assert.deepEqual(draft.form.activityAreas,['강남구']);assert.equal(draft.form.preferredArea,'');assert.equal(draft.screenName,'identity');
  for(const secret of ['01012345678','개인정보','christian','secret','회사명','학교명'])assert.ok(!JSON.stringify(draft).includes(secret));
});
test('HEIC decoder failure leaves an actionable JPEG alternative and preserves the form',async()=>{
  const bytes=new Uint8Array(32);bytes.set(new TextEncoder().encode('ftypheic'),4);
  await assert.rejects(prepareRegistrationImage(new File([bytes],'iphone.heic',{type:'image/heic'})),error=>error.code==='twoweeks/invalid-upload-file'&&error.message.includes('JPG로 저장')&&error.message.includes('작성한 내용은 유지'));
});
test('all cascade layers preserve a light red selected state, and the upload action has an explicit accessible label',()=>{
  const css=readFileSync(new URL('../components/TwoWeeksRegister/RegisterFlowStyles.js',import.meta.url),'utf8');
  const selected=[...css.matchAll(/\.tw-register-flow \.tw-choice-button\[aria-pressed=true\]\{([^}]+)\}/g)].map(m=>m[1]);
  assert.ok(selected.length>0);for(const rule of selected){assert.ok(rule.includes('--tw-accent'));assert.ok(!rule.includes('background:var(--tw-ink)'));}
  const form=readFileSync(new URL('../components/TwoWeeksRegister/ConversationalRegisterFlow.js',import.meta.url),'utf8');
  assert.ok(form.includes('aria-label="직업 인증자료 첨부"'));assert.ok(form.includes('tw-choice-indicator'));assert.ok(form.indexOf('screen === "optional"')<form.indexOf('screen === "consent"'));
});
test('active landing and registration consent never promise employer or school disclosure after acceptance',()=>{
  for(const file of ['../components/TwoWeeksLanding/ConversionLanding.js','../components/TwoWeeksLanding/constants.js','../components/TwoWeeksRegister/constants.js']) {
    const source=readFileSync(new URL(file,import.meta.url),'utf8');
    assert.doesNotMatch(source,/(?:회사|학교).{0,18}(?:수락 후 공개|확인한 뒤 공개)/);
  }
});
