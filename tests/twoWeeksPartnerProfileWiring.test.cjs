const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../components/TwoWeeksProposal/ProposalDashboard.js'),'utf8');
const journey = fs.readFileSync(path.join(__dirname, '../components/TwoWeeksProposal/IntroJourneyTab.js'),'utf8');
test('schedule modal reuses the proposal profile and never displays organization names', () => {
  assert.match(source,/function MatchedCandidateDetails\(/);
  assert.equal((source.match(/<MatchedCandidateDetails\b/g)||[]).length, 2);
  const details=source.slice(source.indexOf("function MatchedCandidateDetails"),source.indexOf("function CandidateTab"));
  assert.ok(!details.includes('value={identity.organizationName}'));
  assert.ok(!details.includes('value={identity.schoolName}'));
  assert.ok(details.includes("정확한 회사·학교명과 인증자료는 상대방에게 공개되지 않아요."));
  for(const label of ['나이','직업군','키','학력','MBTI','관심사','활동 지역','가능 시간','결혼 의향','자녀 계획','종교','흡연','음주 빈도']) assert.ok(source.includes(`label="${label}"`),label);
});
test('modal is limited to intro section, above navigation, with keyboard close', () => {
  assert.match(source,/canOpenSchedulePartnerProfile\(/);
  assert.match(source,/currentMatchId: currentProposalMatchId/);
  assert.match(source,/bottom-\[calc\(76px\+env\(safe-area-inset-bottom\)\)\]/);
  assert.match(source,/aria-modal="true"/);
  assert.match(source,/event\.key === "Escape"/);
  assert.match(journey,/showCandidate && !showSchedule && detail !== "candidate"/);
});
