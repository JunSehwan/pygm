const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseQaKstDateTime, buildQaMeetingTimePatch, hasMeetingSideEffects } = require("../twoWeeksQaMeetingTimePolicy");
const code = fs.readFileSync(path.join(__dirname, "../twoWeeksQaMeetingTime.js"), "utf8");
const NOW = Date.parse("2026-10-30T00:00:00.000Z");

function makeMatch() {
  const oldTime = { id: "old_saturday", dateKey: "2026-11-07", dateLabel: "11. 7. (토)", dayLabel: "11. 7. (토)", timeLabel: "14:00", startAtClient: "2026-11-07T05:00:00.000Z" };
  const place = { id: "cafe_1", cafeName: "테스트 카페" };
  const choice = { ...oldTime, timeChoice: oldTime, placeChoice: place, placeName: "테스트 카페" };
  const meeting = { ...choice, finalTimeChoice: oldTime, finalPlaceChoice: place, mapUrl: "https://example.com/map" };
  return { status: "confirmed", scheduleStatus: "confirmed", maleApplicationId: "male", femaleApplicationId: "female", finalMeeting: meeting,
    schedule: { status: "confirmed", finalMeeting: meeting, finalTimeChoice: oldTime, finalChoice: choice, selectedChoice: choice },
    reminders: {}, feedbackStatus: "waiting" };
}
const getApp = (phone,matchId="qa-match") => ({ basic: { phoneNormalized: phone }, testMode: true, status: "approved", currentProposal: { matchId }, schedule: {} });
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function createDb(match = makeMatch(), male = getApp("01000000001"), female = getApp("01000000002")) {
  const store = new Map([["twoweeksMatches/qa-match",match], ["twoweeksApplications/male",male], ["twoweeksApplications/female",female]]);
  const db = {
    collection(collection) { return { doc(id) { return { id, key: `${collection}/${id}` }; } }; },
    async runTransaction(callback) {
      const operations = [];
      const tx = {
        async get(ref) { const data = store.get(ref.key); return { exists: Boolean(data), data: () => clone(data) }; },
        update(ref, patch) { operations.push(() => {
          const target = store.get(ref.key);
          for (const [key,value] of Object.entries(patch)) {
            const parts = key.split("."); let dest = target;
            for (const part of parts.slice(0,-1)) dest = dest[part] || (dest[part] = {});
            dest[parts.at(-1)] = value;
          }
        }); },
      };
      const result = await callback(tx);
      operations.forEach((fn) => fn());
      return result;
    },
  };
  return { db, store };
}
function loadServer() {
  const testModule = { exports: {} };
  const dependencies = {
    "firebase-admin": { apps: [], initializeApp() {}, firestore: Object.assign(() => ({}), {FieldValue: { serverTimestamp: () => "SERVER_TS"}}) },
    "firebase-functions/v2/https": { onCall: (_opts, fn) => fn, HttpsError: class HttpsError extends Error { constructor(code, message) { super(`${code}: ${message}`); this.code = code; } } },
    "./twoWeeksCallerAuth": { isAdminUid: async (uid) => uid === "admin" },
    "./twoWeeksTestAuth": { isReservedTwoWeeksTestPhone: (phone) => /^0100000000[1-9]$/.test(phone), normalizeTwoWeeksPhone: (phone) => String(phone).replace(/\D/g, "") },
    "./twoWeeksQaMeetingTimePolicy": require("../twoWeeksQaMeetingTimePolicy"),
  };
  new Function("require", "module", "exports", code)((name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  }, testModule, testModule.exports);
  return testModule.exports;
}
const request = { auth: { uid: "admin" }, data: { matchId: "qa-match", kstDateTime: "2026-10-30T10:30" } };

test("KST 날짜와 시간의 유효 범위를 강제한다", () => {
  assert.equal(parseQaKstDateTime("2026-10-30T10:30", NOW).iso, "2026-10-30T01:30:00.000Z");
  assert.throws(() => parseQaKstDateTime("2026-02-30T10:30", NOW), /존재하지/);
  assert.throws(() => parseQaKstDateTime("2026-10-29T06:00", NOW), /2시간/);
  assert.throws(() => parseQaKstDateTime("2026-11-29T10:30", NOW), /14일/);
});
test("일정과 장소 데이터는 유지하면서 날짜 표시만 일관되게 변경한다", () => {
  const changed = buildQaMeetingTimePatch(makeMatch(), "2026-10-30T01:30:00.000Z");
  assert.equal(changed.finalMeeting.startAtClient, "2026-10-30T01:30:00.000Z");
  assert.equal(changed.schedule.finalTimeChoice.dateLabel, "10. 30. (금)");
  assert.equal(changed.schedule.finalChoice.timeChoice.startAtClient, "2026-10-30T01:30:00.000Z");
  assert.equal(changed.schedule.selectedChoice.startAtClient, "2026-10-30T01:30:00.000Z");
  assert.equal(changed.finalMeeting.finalPlaceChoice.cafeName, "테스트 카페");
  assert.equal(changed.finalMeeting.mapUrl, "https://example.com/map");
});
test("리마인드·도착확인·후기 시작 후 변경을 차단한다", () => {
  assert.equal(hasMeetingSideEffects(makeMatch()), false);
  assert.equal(hasMeetingSideEffects({ ...makeMatch(), reminders: { twoHoursBeforeAttemptCount: 1 } }), true);
  assert.equal(hasMeetingSideEffects({ ...makeMatch(), meetingArrival: { male: { status: "arrived" } } }), true);
  assert.equal(hasMeetingSideEffects({ ...makeMatch(), postMeeting: { feedbackRequestedAtClient: "2026-10-30" } }), true);
});
test("관리자 QA 매칭 시간 변경은 매칭/양쪽 신청서를 함께 수정하고 재클릭은 멱등", async () => {
  const api = loadServer(); const {db,store} = createDb();
  const first = await api.setQaMeetingTime(request,db,NOW);
  assert.equal(first.ok,true);
  assert.equal(first.unchanged,false);
  for (const key of ["twoweeksMatches/qa-match","twoweeksApplications/male","twoweeksApplications/female"]) {
    const row = store.get(key);
    assert.equal(row.schedule.finalMeeting.startAtClient,"2026-10-30T01:30:00.000Z");
  }
  assert.equal(store.get("twoweeksMatches/qa-match").qaMeetingTimeHistory.length,1);
  const second = await api.setQaMeetingTime(request,db,NOW);
  assert.equal(second.unchanged,true);
  assert.equal(store.get("twoweeksMatches/qa-match").qaMeetingTimeHistory.length,1);
});
test("일반 회원·비관리자·새 소개 아닌 회원·미확정 매칭은 차단한다", async () => {
  const api = loadServer();
  const regular = createDb(makeMatch(),getApp("01012341234"));
  await assert.rejects(() => api.setQaMeetingTime(request,regular.db,NOW),/QA 계정|관리자 본인/);
  const other = createDb(makeMatch(),getApp("01000000001","another"));
  await assert.rejects(() => api.setQaMeetingTime(request,other.db,NOW),/현재 진행/);
  const unconfirmed = createDb({...makeMatch(),scheduleStatus:"deposit_pending"});
  await assert.rejects(() => api.setQaMeetingTime(request,unconfirmed.db,NOW),/최종 확정/);
  const adminOnly = createDb();
  await assert.rejects(() => api.setQaMeetingTime({...request,auth:{uid:"user"}},adminOnly.db,NOW),/permission-denied/);
});

const OWNER_PHONE = "01075781252";
function getVerifiedOwner(matchId = "qa-match", overrides = {}) {
  return {
    ...getApp(OWNER_PHONE, matchId),
    testMode: false,
    uid: "admin",
    applicantAuthProvider: "firebase_auth",
    basic: { phoneNormalized: OWNER_PHONE, phoneVerified: true },
    phoneIdentityVerification: { verified: true, provider: "PORTONE", phone: OWNER_PHONE },
    ...overrides,
  };
}

test("예약 QA 계정 + 본인인증된 관리자 본인 계정은 확정 일정 변경 허용 (순서 무관)", async () => {
  const api = loadServer();
  for (const ownerFirst of [true, false]) {
    const owner = getVerifiedOwner();
    const testAccount = getApp("01000000004");
    const { db, store } = createDb(makeMatch(), ownerFirst ? owner : testAccount, ownerFirst ? testAccount : owner);
    const result = await api.setQaMeetingTime(request, db, NOW);
    assert.equal(result.ok, true);
    assert.equal(result.unchanged, false);
    assert.equal(store.get("twoweeksApplications/male").schedule.finalMeeting.startAtClient, result.startAtClient);
    assert.equal(store.get("twoweeksApplications/female").schedule.finalMeeting.startAtClient, result.startAtClient);
    assert.equal(store.get("twoweeksApplications/" + (ownerFirst ? "male" : "female")).testMode, false);
    assert.equal(store.get("twoweeksApplications/" + (ownerFirst ? "male" : "female")).basic.phoneVerified, true);
  }
});

test("본인 계정은 실제 인증, 동일한 관리자 UID와 전화번호가 모두 확인되어야 한다", async () => {
  const api = loadServer();
  const invalidOwners = [
    { uid: "another-admin" },
    { basic: { phoneNormalized: OWNER_PHONE, phoneVerified: false } },
    { phoneIdentityVerification: { verified: false, provider: "PORTONE", phone: OWNER_PHONE } },
    { phoneIdentityVerification: { verified: true, provider: "TEST_OTP", phone: OWNER_PHONE } },
    { phoneIdentityVerification: { verified: true, provider: "PORTONE", phone: "01075781253" } },
    { applicantAuthProvider: "TEST_OTP" },
    { basic: { phoneNormalized: "01055551252", phoneVerified: true } },
    { testMode: true },
  ];
  for (const changes of invalidOwners) {
    const { db } = createDb(makeMatch(), getVerifiedOwner("qa-match", changes), getApp("01000000004"));
    await assert.rejects(() => api.setQaMeetingTime(request, db, NOW), /QA 계정|관리자 본인/);
  }
});

test("본인 계정 둘만의 매칭이나 다른 실제 회원과 혼합된 매칭은 QA 시간 변경 금지", async () => {
  const api = loadServer();
  const twoReal = createDb(makeMatch(), getVerifiedOwner(), getVerifiedOwner());
  await assert.rejects(() => api.setQaMeetingTime(request, twoReal.db, NOW), /최소 1명/);
  const otherReal = createDb(makeMatch(), getVerifiedOwner(), { ...getVerifiedOwner(), basic: {phoneNormalized: "01087654321", phoneVerified: true} });
  await assert.rejects(() => api.setQaMeetingTime(request, otherReal.db, NOW), /QA 계정|관리자 본인/);
});
