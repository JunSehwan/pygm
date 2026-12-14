const {test} = require("node:test");
const assert = require("node:assert/strict");
const {__testables: api} = require("../twoWeeksActivityFeed");

function member(patch = {}) {
  return {
    uid: "private-owner",
    status: "approved",
    reviewStatus: "approved",
    matchingStatus: "not_started",
    basic: {
      age: 35, name: "공개하면 안 되는 이름", phone: "01012345678",
      gender: "male", activityAreas: ["강남구"], availableTimeSlots: ["토요일 낮"],
      introduction: "연락처가 포함된 자유 입력은 공개하지 않습니다.",
    },
    identity: { jobCategory: "회사원", companyScale: "중견기업", organizationName: "비공개 회사", schoolName: "비공개 학교" },
    matchingPreferences: {
      marriagePlan: "open", preferredStyles: ["배려하는", "차분한"],
      additionalPreference: "전화번호가 포함된 비공개 자유 입력", religion: "buddhist", childrenPlan: "definitely",
    },
    profileTraits: { interests: ["산책"], mbti: "ENTJ" },
    ...patch,
  };
}

test("public member cards contain coarse company type and at most two selected value statements", () => {
  const output = api.toPublicItem(member());
  assert.deepEqual(output, {
    ageGroup: "30대 중반", gender: "남성", job: "중견기업 회사원", area: "강남구",
    status: "매칭대기", feature: "산책을 좋아해요",
    values: ["좋은 분을 만나면 결혼도 열려 있어요", "배려하는 분에게 끌려요"],
  });
  const json = JSON.stringify(output);
  for (const privateText of ["공개하면 안 되는 이름", "01012345678", "private-owner", "비공개 회사", "비공개 학교", "ENTJ", "비공개 자유 입력", "buddhist", "definitely"]) {
    assert.equal(json.includes(privateText), false);
  }
});

test("company descriptions use only recorded allowed types and never infer an employer", () => {
  for (const scale of ["대기업", "중견기업", "중소기업", "스타트업"]) {
    assert.equal(api.toJobLabel({jobCategory: "회사원", companyScale: scale}), `${scale} 회사원`);
  }
  assert.equal(api.toJobLabel({jobCategory: "회사원", companyScale: "공기업·공공기관"}), "공기업·공공기관 재직");
  for (const scale of [undefined, "", "기타", "비공개 회사명", "__proto__", "constructor"]) {
    assert.equal(api.toJobLabel({jobCategory: "회사원", companyScale: scale, organizationName: "비공개 회사명"}), "회사원");
  }
  assert.equal(api.toJobLabel({jobCategory: "공무원", companyScale: "대기업"}), "공무원");
});

test("value statements preserve recorded intentions and omit unknown or private free text", () => {
  const intentions = {
    within_2_years: "1~2년 내 결혼을 생각해요", within_5_years: "3~5년 내 결혼을 생각해요",
    open: "좋은 분을 만나면 결혼도 열려 있어요", unsure: "결혼은 천천히 생각하고 싶어요", no_intent: "결혼 의향은 없어요",
  };
  for (const [value, expected] of Object.entries(intentions)) {
    assert.deepEqual(api.toValueLabels({matchingPreferences: {marriagePlan: value}}), [expected]);
  }
  assert.deepEqual(api.toValueLabels({matchingPreferences: {
    marriagePlan: "자유 입력", preferredStyles: ["전화번호 실명", "__proto__", "constructor", "대화가 잘 통하는", "배려하는"],
    additionalPreference: "비공개 내용",
  }}), ["대화가 잘 통하는 분을 만나고 싶어요"]);
  assert.deepEqual(api.toValueLabels({matchingPreferences: {marriagePlan: "__proto__", preferredStyles: "배려하는"}}), []);
  assert.deepEqual(api.toValueLabels({}), []);
});

test("older member records have no fabricated values or company type", () => {
  const output = api.toPublicItem(member({matchingPreferences: {}, identity: {jobCategory: "회사원"}}));
  assert.equal(output.job, "회사원");
  assert.deepEqual(output.values, []);
});

test("unrecognized free text is skipped and only one known interest is described", () => {
  const app = member({ profileTraits: {interests: ["실명·연락처를 적은 임의 문구", "__proto__", "러닝", "산책"]} });
  assert.equal(api.toPublicItem(app).feature, "러닝을 좋아해요");
});

test("older profiles use a recorded time slot and never invent a hobby", () => {
  const app = member({profileTraits: {}});
  assert.equal(api.toPublicItem(app).feature, "주말에 만날 수 있어요");
  app.basic.availableTimeSlots = ["금요일 저녁"];
  assert.equal(api.toPublicItem(app).feature, "금요일 저녁에 만날 수 있어요");
  app.basic.availableTimeSlots = [];
  assert.equal(api.toPublicItem(app).feature, "강남구에서 만날 수 있어요");
});

test("legacy recorded interests remain supported", () => {
  const app = member({profileTraits: {}});
  app.basic.interests = ["독서"];
  assert.equal(api.toPublicItem(app).feature, "책 읽기를 좋아해요");
});

test("test, withdrawn and rejected applicants are excluded", () => {
  assert.equal(api.toPublicItem(member({testMode: true})), null);
  assert.equal(api.toPublicItem(member({withdrawal: {status: "completed"}})), null);
  assert.equal(api.toPublicItem(member({reviewStatus: "rejected"})), null);
  const reserved = member();
  reserved.basic.phone = "01000000001";
  assert.equal(api.toPublicItem(reserved), null);
});

test("missing job or invalid age cannot become a fabricated current member", () => {
  assert.equal(api.toPublicItem(member({identity: {jobCategory: "임의의 회사명"}})), null);
  assert.equal(api.toPublicItem(member({basic: {age: 0}})), null);
});

test("age groups stay at early, mid and late decade ranges", () => {
  assert.equal(api.toAgeGroup(25), "20대 중반");
  assert.equal(api.toAgeGroup(33), "30대 초반");
  assert.equal(api.toAgeGroup(36), "30대 중반");
  assert.equal(api.toAgeGroup(39), "30대 후반");
});
