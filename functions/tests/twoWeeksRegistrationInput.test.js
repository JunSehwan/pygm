const test = require("node:test");
const assert = require("node:assert/strict");
const { assertRequiredApplicationFields } = require("../twoWeeksRegistrationInput");
function application() {
  return {
    basic: { nickname:"산책러", maritalStatus:"single", activityAreas:["서초구"], preferredArea:"서초구", availableTimeSlots:["토요일 낮"] },
    identity: { jobCategory:"회사원", companyScale:"중견기업", organizationName:"샘플 회사", educationLevel:"4년제 대학 졸업", schoolName:"샘플 대학교" },
    matchingPreferences: { marriagePlan:"open", childrenPlan:"discuss", smoking:"non_smoker", drinkingFrequency:"rarely" },
  };
}
test("기존 필수 정보가 있으면 선택 취향·종교 없이도 접수 가능하다", () => {
  assert.doesNotThrow(() => assertRequiredApplicationFields(application()));
});
test("활동지역·가장 편한 지역·가능시간 누락 또는 허용 범위 밖 값을 차단한다", () => {
  for (const change of [{activityAreas:[]},{preferredArea:"강남구"},{availableTimeSlots:[]},{activityAreas:["미지원 지역"]}]) {
    const app=application(); Object.assign(app.basic,change);
    assert.throws(() => assertRequiredApplicationFields(app), /지역|시간/);
  }
});
test("회사원만 회사 유형을 요구하며 학생의 기존 제출 경로는 유지한다", () => {
  const app=application();app.identity.companyScale="";
  assert.throws(() => assertRequiredApplicationFields(app), /회사 유형/);
  app.identity.jobCategory="학생";
  assert.doesNotThrow(() => assertRequiredApplicationFields(app));
});
test("닉네임·싱글 확인·직업 상세·학교·필수 생활 기준은 서버에서도 거부한다", () => {
  const app=application();app.basic.maritalStatus="";
  assert.throws(() => assertRequiredApplicationFields(app), /미혼/);
  for (const key of ["organizationName","educationLevel","schoolName"]) {
    const candidate=application();candidate.identity[key]="";
    assert.throws(() => assertRequiredApplicationFields(candidate));
  }
  for(const key of ["marriagePlan","childrenPlan","smoking","drinkingFrequency"]) {
    const candidate=application();candidate.matchingPreferences[key]="";
    assert.throws(() => assertRequiredApplicationFields(candidate));
  }
});
