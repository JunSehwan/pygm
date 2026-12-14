const test = require('node:test');
const assert = require('node:assert/strict');
const { __test: reminders } = require('../twoWeeksMeetingReminders');
const { __test: timeouts } = require('../twoWeeksFeedbackTimeouts');

test('old meeting reminder or feedback must not modify new proposal', () => {
  const member = {currentProposal: {matchId: 'new_match'}, matchingStatus: 'proposed'};
  assert.equal(reminders.isSameMeetingForApplicant(member, 'old_match'), false);
  assert.equal(reminders.isSameMeetingForApplicant(member, 'new_match'), true);
  assert.equal(timeouts.belongsToCurrentMatch(member, 'old_match'), false);
});

test('QA-only phone is simulated and real verified phone is not', () => {
  assert.equal(reminders.isReservedQaApplicant({testMode:true,basic:{phoneNormalized:'01000000004'}}), true);
  assert.equal(reminders.isReservedQaApplicant({testMode:false,basic:{phoneNormalized:'01075781252'}}), false);
});

test('day-before and two-hour messages include place guidance without promising reserved seats', () => {
  const input={application:{},finalMeeting:{placeName:'테스트카페',area:'강남구',dateLabel:'11. 7.',timeLabel:'19:00'},counterpartNote:'창가 쪽에 있어요'};
  const day=reminders.buildReminderMessage({...input,type:'dayBefore'});
  const two=reminders.buildReminderMessage({...input,type:'twoHoursBefore'});
  assert.match(day,/좌석 예약이 보장되는 것은 아닙니다/);
  assert.match(day,/복장이나 기다리는 위치/);
  assert.match(two,/현장사진과 도착 확인/);
  assert.match(two,/상대 한마디/);
});
