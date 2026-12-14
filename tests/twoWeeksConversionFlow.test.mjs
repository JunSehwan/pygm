import test from 'node:test';
import assert from 'node:assert/strict';
import { REGISTER_SCREENS, REGISTER_FLOW_VERSION, normalizeRegisterScreen, restoreRegisterScreen, nextRegisterScreen, registerNavigationScreen, resolveRegisterEntry, SCREEN_FIELDS } from '../components/TwoWeeksRegister/registrationFlowModel.mjs';
const verified = { phoneVerified:true, identityVerifiedData:{verified:true} };
test('two light choice screens precede required identity and all required groups remain represented', () => {
 assert.deepEqual(REGISTER_SCREENS.slice(0,3),['meeting','availability','identity']);
 assert.equal(REGISTER_SCREENS.length,11);
 assert.equal(REGISTER_SCREENS[REGISTER_SCREENS.indexOf('values')+1],'optional');
 assert.equal(REGISTER_SCREENS[REGISTER_SCREENS.indexOf('optional')+1],'consent');
 assert.equal(SCREEN_FIELDS.occupation.includes('verificationDocument'),true);
 assert.equal(SCREEN_FIELDS.occupation.includes('schoolName'),true);
 assert.equal(SCREEN_FIELDS.values.includes('childrenPlan'),true);
 assert.equal(Object.values(SCREEN_FIELDS).flat().includes('mbti'),false);
});
test('old keyed and numeric drafts migrate by meaning instead of new array positions', () => {
 assert.equal(normalizeRegisterScreen('jobProof'),'occupation');
 assert.equal(normalizeRegisterScreen('smoking'),'values');
 assert.equal(restoreRegisterScreen({screenIndex:1,form:{}}),'identity');
 assert.equal(restoreRegisterScreen({screenIndex:2,form:verified}),'basic');
 assert.equal(restoreRegisterScreen({screenIndex:1,flowVersion:REGISTER_FLOW_VERSION,form:{}}),'availability');
});
test('unverified direct URLs and stale drafts cannot skip identity', () => {
 for(const target of ['review','occupation','job','values','consent']) assert.equal(restoreRegisterScreen({form:{}},target),'identity');
 assert.equal(restoreRegisterScreen({form:{phoneVerified:true}},'review'),'identity');
});
test('verified reload requests missing File objects again while pre-auth choices stay in place', () => {
 assert.equal(restoreRegisterScreen({form:verified},'review'),'profile');
 assert.equal(restoreRegisterScreen({form:verified,screenName:'occupation'}),'profile');
 assert.equal(restoreRegisterScreen({form:{},screenName:'meeting'}),'meeting');
 assert.equal(restoreRegisterScreen({form:{},screenName:'availability'}),'availability');
 assert.equal(restoreRegisterScreen({}),'meeting');
});

test('UTM keeps first and last touch through a query-free identity return', async () => {
 const {captureTwoWeeksUtm, readTwoWeeksUtm}=await import('../lib/twoWeeksUtmAttribution.mjs');
 const saved=new Map();const before=global.window;
 global.window={localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},location:{search:''}};
 try {
  captureTwoWeeksUtm('?utm_source=ig&utm_medium=paid&utm_campaign=11월_커피');
  captureTwoWeeksUtm('');
  assert.deepEqual(readTwoWeeksUtm().first,{source:'ig',medium:'paid',campaign:'11월_커피'});
  captureTwoWeeksUtm('?utm_source=naver&utm_medium=cpc&phone=01012345678');
  assert.equal(readTwoWeeksUtm().first.source,'ig');assert.equal(readTwoWeeksUtm().last.source,'naver');
  assert.equal(JSON.stringify(readTwoWeeksUtm()).includes('01012345678'),false);
 }finally{if(before===undefined)delete global.window;else global.window=before;}
});

test('skipping the preview collects missing core conditions immediately after identity without repeating identity', () => {
 assert.equal(nextRegisterScreen('identity',{...verified}),'meeting');
 const areas={...verified,activityAreas:['서초구'],preferredArea:'서초구'};
 assert.equal(nextRegisterScreen('identity',areas),'availability');
 assert.equal(nextRegisterScreen('availability',areas),'basic');
 assert.equal(nextRegisterScreen('availability',{}),'identity');
 assert.equal(nextRegisterScreen('identity',{...areas,availableTimeSlots:['토요일 낮']}),'basic');
});

test("the landing entry opens the region screen even with a saved identity or profile step", () => {
  const choices = {activityAreas: ["강남구"], preferredArea: "강남구", availableTimeSlots: ["토요일 낮"]};
  for (const draft of [null, {screenName: "identity"}, {screenName: "review"}]) {
    assert.equal(resolveRegisterEntry({draft, form: choices}).screen, "meeting");
  }
  assert.equal(resolveRegisterEntry({draft: {screenName: "identity"}, form: choices}).resumeScreen, "identity");
  assert.equal(resolveRegisterEntry({draft: {screenName: "review"}, form: {...choices, ...verified}}).resumeScreen, "profile");
});

test("stale drafts and stage URLs route through unfinished meeting choices", () => {
  const region = {activityAreas: ["강남구"], preferredArea: "강남구"};
  const draft = {screenName: "identity"};
  assert.deepEqual(resolveRegisterEntry({draft, form: region}), {screen: "meeting", resumeScreen: "availability"});
  assert.equal(resolveRegisterEntry({draft, form: region, stage: "identity"}).screen, "availability");
  assert.equal(resolveRegisterEntry({form: {...region, preferredArea: "서초구"}, stage: "review"}).screen, "meeting");
  const choices = {...region, availableTimeSlots: ["토요일 낮"]};
  assert.equal(resolveRegisterEntry({form: choices, stage: "identity"}).screen, "identity");
  assert.equal(registerNavigationScreen(choices, "profile"), "identity");
  assert.equal(registerNavigationScreen({...choices, ...verified}, "review"), "review");
});

test("an identity provider return and authorized QA entry retain their identity route", () => {
  assert.equal(resolveRegisterEntry({form: {}, identityReturn: true}).screen, "identity");
  assert.equal(resolveRegisterEntry({form: {}, qa: true}).screen, "identity");
  assert.equal(resolveRegisterEntry({form: {}, qa: true, stage: "review"}).screen, "identity");
  assert.equal(nextRegisterScreen("identity", verified), "meeting");
});
