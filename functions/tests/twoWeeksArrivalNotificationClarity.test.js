const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const serverCode = fs.readFileSync(path.join(__dirname, '../twoWeeksMissingArrivalAlert.js'), 'utf8');
const stateCode = fs.readFileSync(path.join(__dirname, '../../components/TwoWeeksProposal/introJourneyState.js'), 'utf8');
const journeyCode = fs.readFileSync(path.join(__dirname, '../../components/TwoWeeksProposal/IntroJourneyTab.js'), 'utf8');
const dashboardCode = fs.readFileSync(path.join(__dirname, '../../components/TwoWeeksProposal/ProposalDashboard.js'), 'utf8');

function merge(a, b) {
  for (const [key, value] of Object.entries(b)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      a[key] = merge(a[key] && typeof a[key] === 'object' ? a[key] : {}, value);
    } else a[key] = value;
  }
  return a;
}

function createQaApi() {
  const mid = 'qa-match';
  const reporterId = 'real-admin-app';
  const peerId = 'test-member-app';
  const documents = new Map([
    [`twoweeksMatches/${mid}`, {
      maleApplicationId: reporterId, femaleApplicationId: peerId,
      status: 'confirmed', meetingArrival: {[reporterId]: {status: 'arrived'}},
      meetingProofs: {[reporterId]: {photo: {url: 'https://example.com/test.jpg'}}},
    }],
    [`twoweeksApplications/${reporterId}`, {testMode: false, basic: {phoneNormalized: '01075781252'}}],
    [`twoweeksApplications/${peerId}`, {testMode: true, basic: {phoneNormalized: '01000000004'}}],
  ]);
  const makeRef = (collection, id) => ({
    async get() {const data = documents.get(`${collection}/${id}`); return {exists: Boolean(data), id, data: () => structuredClone(data)};},
    async set(payload, opts) {const value = documents.get(`${collection}/${id}`) || {}; documents.set(`${collection}/${id}`, opts?.merge ? merge(value, payload) : payload);},
  });
  const db = {
    collection: (name) => ({doc: (id) => makeRef(name, id)}),
    async runTransaction(callback) {
      const writes = [];
      const transaction = {
        get: (ref) => ref.get(),
        set: (ref, payload, opts) => writes.push(() => ref.set(payload, opts)),
      };
      const result = await callback(transaction);
      for (const write of writes) await write();
      return result;
    },
  };
  const admin = {
    apps: [{}],
    firestore: Object.assign(() => db, {FieldValue: {serverTimestamp: () => 'SERVER_TIMESTAMP'}}),
  };
  const testModule = {exports: {}};
  const mocks = {
    'firebase-functions/v2/https': {onCall: (_opts, handler) => handler, HttpsError: class HttpsError extends Error {}},
    'firebase-admin': admin,
    axios: {post: () => {throw new Error('QA MUST NOT SEND SMS');}},
    'crypto-js': {},
    './twoWeeksCallerAuth': {assertApplicationOwner: async () => {}, isAdminUid: async () => false},
    './twoWeeksAdminSms': {sendTwoWeeksAdminSms: async () => {throw new Error('QA MUST NOT SEND ADMIN SMS');}},
  };
  new Function('require', 'module', 'exports', serverCode)((name) => {
    if (!(name in mocks)) throw new Error(`Unexpected dependency ${name}`);
    return mocks[name];
  }, testModule, testModule.exports);
  return {api: testModule.exports, documents, matchId: mid, reporterId};
}

test('QA 포함 매칭의 실제 도착은 저장하되 상대 문자 발송은 생략하고 중복 전송도 방지', async () => {
  const {api, documents, matchId, reporterId} = createQaApi();
  const req = {auth: {uid: 'admin-uid'}, data: {matchId, reporterApplicationId: reporterId}};
  const first = await api.sendTwoWeeksArrivalConfirmation(req);
  assert.equal(first.status, 'test_skipped');
  assert.equal(first.sent, false);
  assert.equal(documents.get(`twoweeksMatches/${matchId}`).arrivalNotificationSms[reporterId].status, 'test_skipped');
  const second = await api.sendTwoWeeksArrivalConfirmation(req);
  assert.equal(second.status, 'test_skipped');
  assert.equal(second.sent, false);
});

test('홈 CTA는 도착 저장이 아닌 해당 화면 이동임을 명시하며 사진 제출에만 도착 기록', () => {
  assert.match(stateCode, /현장 도착 알리러 가기/);
  assert.match(journeyCode, /tw-meeting-arrival/);
  assert.match(dashboardCode, /사진 등록하고 도착 알리기/);
  // Arrival now requires reviewing the selected photo before saving/sending.
  assert.match(dashboardCode, /onClick=\{\(\) => openSimpleReview\("arrival"\)\}/);
  assert.match(dashboardCode, /result = await submitMeetingProofPhoto\(\)/);
  assert.match(dashboardCode, /이 사진으로 도착을 알릴까요/);
  assert.match(dashboardCode, /파일 선택만으로는 상대에게 도착 안내가 전송되지 않아요/);
});

test('약 5분 지각은 안내 문구와 발송 텍스트에서 동일하게 표현', () => {
  assert.match(serverCode, /late: "약 5분 늦어요"/);
  assert.match(serverCode, /상대방이 약 5분 늦는다고 알려왔어요/);
  assert.match(dashboardCode, /약 5분 늦어요/);
});
