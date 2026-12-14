const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');

function frontendScope() {
  const source = fs.readFileSync(path.join(root, 'components/TwoWeeksProposal/ProposalDashboard.js'), 'utf8');
  const formats = source.slice(source.indexOf('function formatTimeChoice('), source.indexOf('\nfunction formatScheduleChoice('));
  const reviewStart = source.indexOf('  const reviewDialog = (() => {');
  const reviewEnd = source.indexOf('  })();', reviewStart);
  assert.ok(reviewStart >= 0 && reviewEnd > reviewStart);
  const scope = {
    getTimeSlotLabelByKey: () => '',
    formatDateTime: (value) => value || '-',
    formatWon: (amount) => `${Number(amount).toLocaleString('ko-KR')}원`,
    pendingScheduleAction: {kind: 'cancel'},
    finalMeeting: null, finalTimeChoice: null, finalPlaceChoice: null, finalChoice: null,
    cancellationPreview: {amount: 0},
  };
  const code = `${formats}\nthis.readTime = formatTimeChoice;this.readPlace = formatPlaceChoice;\n${source.slice(reviewStart, reviewEnd + '  })();'.length)}\nthis.review = reviewDialog;`;
  vm.runInNewContext(code, scope);
  return scope;
}

test('pre-confirmation cancel dialog renders without a final time/place', () => {
  const ctx = frontendScope();
  assert.equal(ctx.readTime(null), '-');
  assert.equal(ctx.readPlace(null), '-');
  assert.equal(ctx.review.title, '이번 만남을 취소할까요?');
  assert.equal(ctx.review.sections[0].value, '일정 확정 전');
  assert.equal(ctx.review.sections[1].value, '장소 확정 전');
  assert.equal(ctx.review.sections[2].value, '0원');
});

test('confirmed cancel dialog uses the actual selected time and cafe', () => {
  const ctx = frontendScope();
  const timeChoice = {dateLabel:'11월 9일', timeLabel:'19:30'};
  const placeChoice = {area:'강남구', cafeName:'테스트 카페'};
  assert.equal(ctx.readTime({finalTimeChoice:timeChoice}), '11월 9일 · 19:30');
  assert.equal(ctx.readPlace({finalPlaceChoice:placeChoice}), '강남구 · 테스트 카페');
  assert.equal(ctx.readTime(undefined), '-');
  assert.equal(ctx.readPlace(undefined), '-');
});

function cancellationHelpers() {
  const source = fs.readFileSync(path.join(root, 'functions/twoWeeksMatchCancellation.js'), 'utf8');
  const mod = {exports:{}};
  class HttpsError extends Error { constructor(code, message) { super(message); this.code=code; } }
  const deps = {
    'firebase-functions/v2/https': {onCall:(_,callback)=>callback, HttpsError},
    'firebase-admin': {apps:[{}], firestore(){return {};}},
    'axios': {}, 'crypto-js': {},
    './twoWeeksAdminSms':{sendTwoWeeksAdminSms:async()=>({status:'sent'})},
    './twoWeeksCallerAuth':{assertApplicationOwner:async()=>{}},
    './twoWeeksTestAuth':{isReservedTwoWeeksTestPhone:(phone)=> /^0100000000[1-9]$/.test(String(phone))},
    './twoWeeksDepositPolicy':require('../twoWeeksDepositPolicy'),
    './twoWeeksSanctionPolicy':{recommendSanction:()=>null},
    './twoWeeksBillingPolicy':require('../twoWeeksBillingPolicy'),
    './twoWeeksBillingLifecycle': require('../twoWeeksBillingLifecycle'),
  };
  vm.runInNewContext(source, {module:mod, exports:mod.exports, require(id) {
    if (!Object.hasOwn(deps,id)) throw new Error(`Missing fake dependency ${id}`);
    return deps[id];
  }, console, process:{env:{}}, Date});
  return mod.exports;
}

test('cancellation must never clear a newer proposal from either participant', () => {
  const {assertCurrentCancellationPair: check} = cancellationHelpers();
  const match = {maleApplicationId:'male',femaleApplicationId:'female'};
  const male = {id:'male',currentProposal:{matchId:'current-match'}};
  const female = {id:'female',currentProposal:{matchId:'current-match'}};
  assert.doesNotThrow(()=>check(match,male,female,'current-match'));
  assert.throws(()=>check(match,{...male,currentProposal:{matchId:'newer'}},female,'current-match'), /변경/);
  assert.throws(()=>check(match,male,{...female,currentProposal:{}},'current-match'), /변경/);
  assert.throws(()=>check({...match,femaleApplicationId:'another'},male,female,'current-match'), /참여자/);
  assert.throws(()=>check(match,{...male,withdrawal:{status:'completed'}},female,'current-match'), /탈퇴/);
});

test('cancellation time policy interprets Firestore timestamps and exact 24h boundary', () => {
  const {getMeetingStartMs,getCancellationPolicy} = cancellationHelpers();
  const start = Date.parse('2026-11-09T11:00:00.000Z');
  const match = {status:'confirmed',scheduleStatus:'confirmed',finalMeeting:{startAtClient:{seconds:start/1000}}};
  assert.equal(getMeetingStartMs(match),start);
  assert.equal(getCancellationPolicy(match,start-86400000-1,20000).amount,0);
  assert.equal(getCancellationPolicy(match,start-86400000,20000).amount,0);
  assert.equal(getCancellationPolicy(match,start-86400000+1,20000).amount,10000);
  assert.equal(getCancellationPolicy(match,start,20000).code,'meeting_started');
});
