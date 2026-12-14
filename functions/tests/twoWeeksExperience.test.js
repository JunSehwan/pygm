const test = require("node:test");
const assert = require("node:assert/strict");
const {
  storyProfile,
  strictConflicts,
  isTestMember,
  validDate,
} = require("../shared/twoWeeksExperience");
const {
  visibleBadges,
  publicExtras,
  courseValue,
  evidenceBytes,
} = require("../twoWeeksMemberExperience");
const { makeCourseOption } = require("../twoWeeksDateCourses");
const { summarize, votesFor } = require("../twoWeeksManners");
const { restriction } = require("../twoWeeksProposalRecall");

test("optional preferences keep rank and distinct values, and only explicit requirements block a pair", () => {
  assert.deepEqual(storyProfile({}).types, []);
  const p = storyProfile({
    types: ["웃음 버튼", "웃음 버튼", "잘못된 값"],
    stories: { "웃음 버튼": " 좋은 이야기 " },
    priorities: ["연령", "성격", "연령"],
    required: ["비흡연"],
  });
  assert.deepEqual(p.types, ["웃음 버튼"]);
  assert.deepEqual(p.priorities, ["연령", "성격"]);
  assert.deepEqual(
    strictConflicts(
      { communityProfile: p },
      { matchingPreferences: { smoking: "non_smoker" } },
    ),
    [],
  );
  assert.deepEqual(strictConflicts({ communityProfile: p }, {}), [
    "필수 비흡연",
  ]);
  assert.deepEqual(
    strictConflicts({ communityProfile: { priorities: ["연령"] } }, {}),
    [],
  );
  assert.ok(isTestMember({ basic: { phone: "+82 10-0000-0003" } }));
  assert.ok(!validDate("2026-02-30"));
});
test("only approved stories and valid, current, non-QA evidence become public", () => {
  const a = {
    status: "approved",
    reviewStatus: "approved",
    basic: { phoneVerified: true, phoneNormalized: "01012345678" },
    phoneIdentityVerification: { verified: true, phone: "01012345678" },
    identity: {
      verificationDocumentStoredPrivately: true,
      schoolName: "예시학교",
    },
    communityProfile: {
      revision: "one",
      types: ["웃음 버튼"],
      stories: { "웃음 버튼": "함께 웃어요" },
      required: ["비흡연"],
    },
    storyReview: { status: "approved", revision: "old" },
    trustPass: {
      education: { status: "approved", basis: "old" },
      creator: { status: "approved", expiresAt: "2020-01-01" },
    },
  };
  assert.deepEqual(
    visibleBadges(a).map((x) => x.key),
    ["basic"],
  );
  assert.deepEqual(
    visibleBadges({ ...a, verificationReview: { status: "needs_review" } }),
    [],
  );
  assert.deepEqual(visibleBadges({ ...a, testMode: true }), []);
  assert.deepEqual(publicExtras(a).stories, {});
  a.storyReview.revision = "one";
  assert.deepEqual(publicExtras(a).stories, { "웃음 버튼": "함께 웃어요" });
  assert.ok(!JSON.stringify(publicExtras(a)).includes("예시학교"));
});
test("course options require approved public places and the correct author", () => {
  const value = {
    name: "저녁 산책",
    type: "산책",
    venue: "공원",
    address: "서울 산책길",
    description: "호수 한 바퀴 걸어요",
    duration: 30,
    cost: 0,
    reservation: false,
  };
  assert.throws(() => courseValue({ ...value, venue: "자취방" }, {}));
  assert.throws(() => courseValue({ ...value, duration: 61 }, {}));
  assert.throws(() =>
    evidenceBytes({
      type: "image/png",
      base64: Buffer.from("wrong").toString("base64"),
    }),
  );
  const course = {
    ...courseValue(value, {}),
    ownerId: "a",
    revision: "r",
    status: "approved",
  };
  assert.equal(makeCourseOption({ dateCourse: course, id: "b" }), null);
  assert.equal(makeCourseOption({ dateCourse: course, id: "a" }).duration, 30);
});
test("new date courses bound user text and omit outdated fields", () => {
  const value = {
    formatVersion: 2,
    name: "가".repeat(30),
    type: "카페·디저트",
    venue: "공원 입구",
    address: "서울 중구 세종대로 1",
    description: "가".repeat(100),
  };
  const saved = courseValue({ ...value, cost: 9000, duration: 60, reservation: true }, {});
  assert.deepEqual(saved, value);
  assert.throws(() => courseValue({ ...value, name: "가".repeat(31) }, {}));
  assert.throws(() => courseValue({ ...value, description: "가".repeat(101) }, {}));
  assert.throws(() => courseValue({ ...value, venue: "우리 집" }, {}));
  assert.throws(() => courseValue({ ...value, description: "010-5555-1111" }, {}));
  const app = { id: "a", dateCourse: { ...saved, ownerId: "a", revision: "r", status: "approved" } };
  const option = makeCourseOption(app);
  assert.equal(option.meetingPoint, value.venue);
  assert.equal(option.cafeMapUrl, "https://map.naver.com/p/search/" + encodeURIComponent(value.address));
  assert.equal(option.cost, undefined);
  assert.equal(option.duration, undefined);
  assert.equal(option.reservation, undefined);
});

test("manners requires five distinct real meetings, sufficient average, and no outstanding severe report", () => {
  const m = {
    status: "completed",
    maleApplicationId: "a",
    femaleApplicationId: "b",
    finalMeeting: {},
  };
  const feedback = {
    a: { meetingResult: "met", mannerScore: 5 },
    b: { meetingResult: "met", mannerScore: 4 },
  };
  assert.equal(votesFor(m, feedback, [{}, {}], "m").length, 2);
  assert.deepEqual(votesFor(m, feedback, [{ testMode: true }, {}], "m"), []);
  assert.deepEqual(
    votesFor(
      m,
      { ...feedback, a: { meetingResult: "no_show" } },
      [{}, {}],
      "m",
    ),
    [],
  );
  const rows = [5, 5, 5, 4, 4].map((score, i) => ({
    rater: String(i),
    score,
    at: "2026-01-01",
    matchId: "first",
  }));
  assert.equal(summarize(rows).status, "approved");
  assert.equal(summarize(rows.slice(0, 4)).status, "unverified");
  assert.equal(
    summarize([
      ...rows,
      { rater: "0", score: 2, at: "2026-02-01", matchId: "other" },
    ]).status,
    "unverified",
  );
  assert.equal(summarize(rows, true).status, "held");
  assert.equal(summarize(rows, false, "revoke").status, "revoked");
});
test("proposal recall stops at dispatch, member response, billing or changed current match", () => {
  const m = {
    id: "a",
    status: "proposed",
    proposalStatus: "proposed",
    scheduleStatus: "not_started",
    proposalDispatch: "pending",
  };
  const apps = [1, 2].map(() => ({
    matchingStatus: "proposed",
    currentProposal: { matchId: "a", response: "pending" },
  }));
  assert.equal(restriction(m, apps, []), "");
  for (const change of [
    { proposalDispatch: "sending" },
    { paymentGate: {} },
    { finalMeeting: {} },
    { proposalResponseSummary: { male: { response: "accepted" } } },
  ])
    assert.ok(restriction({ ...m, ...change }, apps, []));
  assert.ok(restriction(m, [{}, apps[1]], []));
});
