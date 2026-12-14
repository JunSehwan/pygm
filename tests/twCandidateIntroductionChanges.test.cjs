const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const base = path.join(__dirname,'..');
const read = p => fs.readFileSync(path.join(base,p),'utf8');
const sample = {
  id:'test-candidate', roundId:'round1',
  basic:{gender:'female', birthYear:1994, height:165, introduction:'안녕하세요', activityAreas:['강남구'],availableTimeSlots:['토요일 저녁']},
  identity:{jobCategory:'회사원', organizationName:'비공개 직장', companyScale:'중견기업', educationLevel:'대학교 졸업', schoolName:'비공개 대학', representativePhoto:{url:'https://example.invalid/photo.jpg'}, additionalPhotos:[]},
  profileTraits:{mbti:'ENFJ', interests:['커피','등산']},
  matchingPreferences:{marriagePlan:'open',smoking:'non_smoker'}
};
const stubs={
  getRoundId:c=>c.roundId,
  normalizeTimeSlotLabels:v=>v||[],
  buildProposalVisiblePhoto:p=>p||null,
  safeString:v=>String(v||'').trim(),
  normalizeArray:v=>Array.isArray(v)?v.filter(Boolean):[],
  sanitizePhoto:p=>p||null,
  sanitizePhotoForProposalStage:p=>p||null,
};
function extract(src,start,end,expression,vars) {
  const a=src.indexOf(start);const b=src.indexOf(end,a+start.length);
  assert.ok(a>=0 && b>a,`source markers ${start}`);
  const context=vm.createContext({...stubs});
  vm.runInContext(src.slice(a,b)+`\n${vars||''}`,context);
  return vm.runInContext(expression,context);
}
test('admin match preview includes new profile attributes but not workplace or school name',()=>{
  const fn=extract(read('components/TwoWeeksAdmin/adminService.js'),'function buildCandidatePreviewForViewer','const DEFAULT_CAFE_CANDIDATES','buildCandidatePreviewForViewer');
  const out=fn(sample);
  assert.equal(out.basic.height,165);
  assert.equal(out.identity.educationLevel,'대학교 졸업');
  assert.equal(out.identity.companyScale,'중견기업');
  assert.equal(out.identity.organizationName,'');
  assert.equal(out.identity.schoolName,'');
  assert.equal(out.profileTraits.mbti,'ENFJ');
  assert.deepEqual(Array.from(out.profileTraits.interests),['커피','등산']);
  assert.equal(out.disclosure.profileDetailsVersion,'v2');
});
test('server matched profile keeps organization and school private before and after mutual acceptance',()=>{
  const fn=extract(read('functions/twoWeeksMatchedCandidateProfile.js'),'function buildCandidate(candidate','const getTwoWeeksMatchedCandidateProfile','buildCandidate');
  const hidden=fn(sample,{organizationVisible:false});
  const visible=fn(sample,{organizationVisible:true});
  assert.equal(hidden.identity.organizationName,'');
  assert.equal(hidden.identity.schoolName,'');
  assert.equal(visible.identity.organizationName,'');
  assert.equal(visible.identity.schoolName,'');
  assert.equal(hidden.profileTraits.mbti,'ENFJ');
  assert.deepEqual(Array.from(hidden.profileTraits.interests),['커피','등산']);
});
test('client preview sanitizer follows the same privacy policy',()=>{
  const fn=extract(read('components/TwoWeeksProposal/proposalService.js'),'function sanitizeCandidateApplicationForViewer','function buildCandidatePreviewForViewerFromMatch','sanitizeCandidateApplicationForViewer');
  const hidden=fn(sample,{organizationVisible:false});
  assert.equal(hidden.identity.schoolName,'');
  assert.equal(hidden.identity.organizationName,'');
  assert.equal(hidden.identity.educationLevel,'대학교 졸업');
  assert.equal(hidden.profileTraits.mbti,'ENFJ');
});
test('introduced-person wording and primary action are clear',()=>{
  const admin=read('components/TwoWeeksAdmin/adminService.js');
  assert.ok(admin.includes('새로운 인연을 소개해드려요'));
  assert.ok(admin.includes('이번에 소개해드릴 분이 도착했어요'));
  assert.ok(!admin.includes('이번 회차 후보가 도착했습니다'));
  const intro=read('components/TwoWeeksProposal/IntroJourneyTab.js');
  assert.ok(intro.includes('journey.phase !== "candidate"'));
  assert.ok(intro.includes('role="timer"'));
  const dashboard=read('components/TwoWeeksProposal/ProposalDashboard.js');
  assert.ok(dashboard.includes('이번에 소개해드리는 분'));
  for(const field of ['identity.educationLevel','candidate.profileTraits?.mbti','candidate.profileTraits?.interests','basic.height']){
    assert.ok(dashboard.includes(field),field);
  }
});
