const { HttpsError } = require("firebase-functions/v2/https");
const AREAS = new Set(["강남구", "서초구", "동작구", "관악구", "영등포구"]);
const TIMES = new Set(["금요일 저녁", "토요일 낮", "토요일 저녁", "일요일 낮", "일요일 저녁"]);
const JOBS = new Set(["회사원", "공무원", "전문직", "자영업", "프리랜서", "학생", "기타"]);
const SCALES = new Set(["대기업", "중견기업", "중소기업", "스타트업", "공기업·공공기관", "기타"]);
const EDUCATION = new Set(["고등학교 졸업", "전문대 졸업", "4년제 대학 졸업", "대학원 재학·졸업", "기타"]);
const VALUES = {
  marriagePlan: new Set(["within_2_years", "within_5_years", "open", "unsure", "no_intent"]),
  childrenPlan: new Set(["definitely", "preferably", "discuss", "no", "unsure"]),
  smoking: new Set(["non_smoker", "e_cigarette", "occasional", "smoker"]),
  drinkingFrequency: new Set(["rarely", "monthly_1_2", "weekly_1_2", "weekly_3_plus"]),
};
function text(value) { return typeof value === "string" ? value.trim() : ""; }
function fail(message) { throw new HttpsError("invalid-argument", message); }
function validList(value, allowed) {
  return Array.isArray(value) && value.length > 0 && value.every(item => typeof item === "string" && allowed.has(item));
}
// Mirror the existing required registration fields. Identity, photos, private
// documents, height and required consents retain their separate server checks.
function assertRequiredApplicationFields(application = {}) {
  const basic = application.basic || {};
  const identity = application.identity || {};
  const preferences = application.matchingPreferences || {};
  if (Array.from(text(basic.nickname)).length < 2) fail("닉네임은 2자 이상 입력해주세요.");
  if (basic.maritalStatus !== "single") fail("미혼·싱글 여부를 확인해주세요.");
  if (!validList(basic.activityAreas, AREAS)) fail("실제로 가능한 활동지역을 선택해주세요.");
  if (!basic.activityAreas.includes(basic.preferredArea)) fail("가장 편한 지역은 활동지역 안에서 골라주세요.");
  if (!validList(basic.availableTimeSlots, TIMES)) fail("실제로 가능한 시간대를 선택해주세요.");
  if (!JOBS.has(identity.jobCategory)) fail("직업군을 선택해주세요.");
  if (identity.jobCategory === "회사원" && !SCALES.has(identity.companyScale)) fail("회사 유형을 선택해주세요.");
  if (!text(identity.organizationName)) fail("회사·기관·직업 상세를 입력해주세요.");
  if (!EDUCATION.has(identity.educationLevel)) fail("최종학력을 선택해주세요.");
  if (!text(identity.schoolName)) fail("학교명을 입력해주세요.");
  for (const [key, allowed] of Object.entries(VALUES)) {
    if (!allowed.has(preferences[key])) fail("결혼·자녀·흡연·음주 정보를 모두 선택해주세요.");
  }
}
module.exports = { assertRequiredApplicationFields };
