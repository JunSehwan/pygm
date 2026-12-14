const MARRIAGE_SCORES = {
  within_2_years: { within_2_years: 15, within_5_years: 12, open: 10, unsure: 6, no_intent: 0 },
  within_5_years: { within_2_years: 12, within_5_years: 15, open: 12, unsure: 8, no_intent: 1 },
  open: { within_2_years: 10, within_5_years: 12, open: 15, unsure: 10, no_intent: 4 },
  unsure: { within_2_years: 6, within_5_years: 8, open: 10, unsure: 15, no_intent: 7 },
  no_intent: { within_2_years: 0, within_5_years: 1, open: 4, unsure: 7, no_intent: 15 },
};
const CHILDREN_SCORES = {
  definitely: { definitely: 15, preferably: 13, discuss: 9, no: 0, unsure: 7 },
  preferably: { definitely: 13, preferably: 15, discuss: 12, no: 2, unsure: 9 },
  discuss: { definitely: 9, preferably: 12, discuss: 15, no: 8, unsure: 12 },
  no: { definitely: 0, preferably: 2, discuss: 8, no: 15, unsure: 8 },
  unsure: { definitely: 7, preferably: 9, discuss: 12, no: 8, unsure: 15 },
};
const DRINKING_ORDER = { rarely: 0, monthly_1_2: 1, weekly_1_2: 2, weekly_3_plus: 3 };

export const MATCHING_OPTION_LABELS = {
  marriagePlan: { within_2_years: "1~2년 안에 결혼 희망", within_5_years: "3~5년 안에 결혼 희망", open: "좋은 사람을 만나면 열려 있음", unsure: "아직 잘 모르겠음", no_intent: "결혼 의향 없음" },
  childrenPlan: { definitely: "꼭 원함", preferably: "가능하면 원함", discuss: "상대방과 상의", no: "원하지 않음", unsure: "아직 모르겠음" },
  religion: { none: "무교", christian: "기독교", catholic: "천주교", buddhist: "불교", other: "기타" },
  religionPreference: { same_only: "같은 종교여야 함", respect_any: "달라도 존중하면 괜찮음", no_matter: "상관없음", low_activity: "종교 활동이 많지 않은 상대 선호" },
  smoking: { non_smoker: "비흡연", e_cigarette: "전자담배", occasional: "가끔 흡연", smoker: "흡연" },
  smokingPreference: { no_matter: "상관없음", e_cigarette_ok: "전자담배까지 가능", respect_smoking: "마음에 걸리지만 존중 가능", non_smoker_only: "비흡연자만 희망" },
  drinkingFrequency: { rarely: "거의 마시지 않음", monthly_1_2: "월 1~2회", weekly_1_2: "주 1~2회", weekly_3_plus: "주 3회 이상" },
};

function arr(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
function basic(app = {}) { return app?.basic || {}; }
function prefs(app = {}) {
  const preferences = app?.matchingPreferences || app?.basic?.matchingPreferences || {};
  if (app?.consents?.religionSensitive === true) return preferences;
  // Legacy records without explicit sensitive-information consent may exist.
  // Preserve storage, but do not use these values for recommendations.
  return { ...preferences, religion: "", religionPreference: "" };
}
function overlap(a, b) { const right = arr(b); return arr(a).filter((item) => right.includes(item)); }
function ageFromBasic(value = {}) { const y = Number(value.birthYear || 0); return Number(value.age || 0) || (y ? new Date().getFullYear() - y : null); }
function ageScore(a = {}, b = {}) {
  const ba = basic(a); const bb = basic(b); const aa = ageFromBasic(ba); const ab = ageFromBasic(bb);
  if (!aa || !ab) return { score: 0, diff: null, mutualPreference: false };
  const pa = prefs(a).preferredAgeRange;
  const pb = prefs(b).preferredAgeRange;
  const hasRange = (r) => r && Number.isFinite(Number(r.min)) && Number.isFinite(Number(r.max)) && Number(r.min) > 0 && Number(r.max) >= Number(r.min);
  const permits = (r, age) => !hasRange(r) || (age >= Number(r.min) && age <= Number(r.max));
  const firstFits = permits(pa, ab);
  const secondFits = permits(pb, aa);
  // Both stated ranges take precedence over assumed age-gap ideals.
  const hasPreferences = hasRange(pa) || hasRange(pb);
  const diff = ba.gender === "male" ? aa - ab : bb.gender === "male" ? ab - aa : aa - ab;
  if (hasPreferences) {
    return { score: firstFits && secondFits ? 15 : firstFits || secondFits ? 6 : 1,
      diff, mutualPreference: Boolean(hasRange(pa) && hasRange(pb) && firstFits && secondFits), agePreferenceMismatch: !firstFits || !secondFits };
  }
  // Earlier members may not have stated an age preference. Use a neutral
  // age-gap fallback, without a gender-specific preference assumption.
  return { score: Math.max(5, 15 - Math.abs(diff) * 2), diff, mutualPreference: false };
}
function preferredDrinkingAllows(preference, frequency) {
  if (!preference || !frequency || ["no_matter", "respect_drinking"].includes(preference)) return true;
  if (preference === "rarely_only") return frequency === "rarely";
  if (preference === "moderate_ok") return ["rarely", "monthly_1_2"].includes(frequency);
  return true;
}
function getOptionalFit(a = {}, b = {}, pa = {}, pb = {}) {
  const interestsA = arr(a?.profileTraits?.interests);
  const interestsB = arr(b?.profileTraits?.interests);
  const sharedInterests = overlap(interestsA, interestsB);
  const availableInterests = interestsA.length > 0 && interestsB.length > 0;
  const interestsMax = availableInterests ? 5 : 0;
  const interests = availableInterests ? (sharedInterests.length >= 2 ? 5 : sharedInterests.length ? 3 : 0) : 0;

  const jobA = a?.identity?.jobCategory;
  const jobB = b?.identity?.jobCategory;
  const wantsJobA = arr(pa.preferredJobCategories);
  const wantsJobB = arr(pb.preferredJobCategories);
  const jobsAvailable = (wantsJobA.length && jobB) || (wantsJobB.length && jobA);
  const jobAOk = !wantsJobA.length || !jobB || wantsJobA.includes(jobB);
  const jobBOk = !wantsJobB.length || !jobA || wantsJobB.includes(jobA);
  const jobs = jobsAvailable ? (jobAOk && jobBOk ? 3 : jobAOk || jobBOk ? 1 : 0) : 0;
  const jobsMax = jobsAvailable ? 3 : 0;

  const drinkingAvailable = (pa.preferredDrinking && pb.drinkingFrequency) || (pb.preferredDrinking && pa.drinkingFrequency);
  const drinkingAOk = preferredDrinkingAllows(pa.preferredDrinking, pb.drinkingFrequency);
  const drinkingBOk = preferredDrinkingAllows(pb.preferredDrinking, pa.drinkingFrequency);
  const drinking = drinkingAvailable ? (drinkingAOk && drinkingBOk ? 2 : drinkingAOk || drinkingBOk ? 1 : 0) : 0;
  const drinkingMax = drinkingAvailable ? 2 : 0;
  return { sharedInterests, interests, jobs, preferredDrinking: drinking,
    availableMax: interestsMax + jobsMax + drinkingMax,
    jobPreferenceConflict: Boolean(jobsAvailable && (!jobAOk || !jobBOk)),
    drinkingPreferenceConflict: Boolean(drinkingAvailable && (!drinkingAOk || !drinkingBOk)) };
}
function smokingAllows(pref, smoking) {
  if (!pref || !smoking) return true;
  if (pref === "no_matter" || pref === "respect_smoking") return true;
  if (pref === "e_cigarette_ok") return ["non_smoker", "e_cigarette"].includes(smoking);
  if (pref === "non_smoker_only") return smoking === "non_smoker";
  return true;
}
function religionAllows(owner = {}, other = {}) {
  if (!owner.religionPreference || !other.religion) return true;
  if (owner.religionPreference === "no_matter" || owner.religionPreference === "respect_any") return true;
  if (owner.religionPreference === "same_only") return owner.religion === other.religion;
  if (owner.religionPreference === "low_activity") return true;
  return true;
}

// Customer-facing explanations are evidence from both profiles, not a claim of
// personality compatibility. Keep separate topics and never show internal ratings.
function buildPublicMatchingReasons({
  age, areaOverlap, timeOverlap, pa, pb, optionalFit,
  marriageScore, childrenScore, drinkingScore,
}) {
  const candidates = [];
  const add = (code, label) => candidates.push({ code, label });
  const sharedInterests = optionalFit.sharedInterests
    .filter((value) => typeof value === "string" && value.trim())
    .slice(0, 2)
    .map((value) => value.trim().slice(0, 24));

  if (sharedInterests.length) {
    add("SHARED_INTEREST", `공통 관심사인 ${sharedInterests.join("·")}가 있어 대화 소재를 찾기 좋아요.`);
  }

  // Meeting convenience should be one reason, not duplicate area/time bullets.
  if (areaOverlap.length && timeOverlap.length) {
    add("MEETING_CONVENIENCE", `${areaOverlap.slice(0, 2).join("·")} 생활권과 ${timeOverlap[0]} 시간대가 겹쳐 약속 잡기 편리해요.`);
  } else if (areaOverlap.length) {
    add("AREA_OVERLAP", `${areaOverlap.slice(0, 2).join("·")} 활동지역이 겹쳐 가까운 곳에서 만나기 좋아요.`);
  } else if (timeOverlap.length) {
    add("TIME_OVERLAP", `${timeOverlap[0]}에 두 분 모두 시간을 낼 수 있어요.`);
  }

  // Combine verified two-sided preferences with longer-term values when both
  // are supported; one stronger insight is better than two generic bullets.
  // One missing age range is neutral in the score, not a mutual preference.
  const valuesAlign = marriageScore >= 12 && childrenScore >= 12;
  if (age.mutualPreference && valuesAlign) {
    add("AGE_AND_VALUES_FIT", "서로 희망하는 연령대에 들어가고, 결혼·자녀 계획의 방향도 비슷해요.");
  } else {
    if (age.mutualPreference) {
      add("MUTUAL_AGE_PREFERENCE", "두 분 모두 서로 희망하는 연령대에 들어가요.");
    }
    if (valuesAlign) {
      add("VALUES_FIT", "결혼과 자녀 계획에 대한 생각이 비슷해요.");
    } else if (marriageScore >= 12) {
      add("MARRIAGE_FIT", "결혼에 대한 생각이 비슷해요.");
    } else if (childrenScore >= 12) {
      add("CHILDREN_FIT", "자녀 계획에 대한 방향이 비슷해요.");
    }
  }

  if (pa.smoking === "non_smoker" && pb.smoking === "non_smoker") {
    if (pa.drinkingFrequency && pb.drinkingFrequency && drinkingScore >= 2) {
      add("LIFESTYLE_FIT", "두 분 모두 비흡연자이고 음주 빈도도 비슷해요.");
    } else {
      add("LIFESTYLE_FIT", "두 분 모두 비흡연자라 흡연 습관이 잘 맞아요.");
    }
  } else if (pa.drinkingFrequency && pb.drinkingFrequency && drinkingScore >= 2) {
    add("DRINKING_FIT", "음주 빈도가 비슷해 생활 습관에도 공통점이 있어요.");
  }

  return candidates.slice(0, 3);
}

export function calculateMatchingCompatibility(a = {}, b = {}) {
  const ba = basic(a); const bb = basic(b); const pa = prefs(a); const pb = prefs(b);
  const areaOverlap = overlap(ba.activityAreas, bb.activityAreas);
  const timeOverlap = overlap(ba.availableTimeSlots, bb.availableTimeSlots);
  const age = ageScore(a, b);
  const optionalFit = getOptionalFit(a, b, pa, pb);
  // 종교·신념 응답은 별도 동의가 있는 경우에만 수집하므로 매칭 필수값으로 요구하지 않는다.
  const complete = ["marriagePlan", "childrenPlan", "smoking", "drinkingFrequency"].every((key) => pa[key] && pb[key]);

  const blockers = [];
  if (!areaOverlap.length) blockers.push({ code: "NO_COMMON_AREA", label: "공통 활동지역 없음" });
  if (!timeOverlap.length) blockers.push({ code: "NO_COMMON_TIME", label: "공통 가능시간 없음" });
  if (
    (pa.marriagePlan === "no_intent" && ["within_2_years", "within_5_years"].includes(pb.marriagePlan)) ||
    (pb.marriagePlan === "no_intent" && ["within_2_years", "within_5_years"].includes(pa.marriagePlan))
  ) blockers.push({ code: "MARRIAGE_CONFLICT", label: "결혼 의향 핵심 충돌" });
  if ((pa.childrenPlan === "definitely" && pb.childrenPlan === "no") || (pb.childrenPlan === "definitely" && pa.childrenPlan === "no")) blockers.push({ code: "CHILDREN_CONFLICT", label: "자녀 계획 핵심 충돌" });
  if (!smokingAllows(pa.smokingPreference, pb.smoking) || !smokingAllows(pb.smokingPreference, pa.smoking)) blockers.push({ code: "SMOKING_CONFLICT", label: "흡연 조건 충돌" });
  if (!religionAllows(pa, pb) || !religionAllows(pb, pa)) blockers.push({ code: "RELIGION_CONFLICT", label: "종교 조건 충돌" });

  const areaScore = areaOverlap.length >= 3 ? 20 : areaOverlap.length === 2 ? 16 : areaOverlap.length === 1 ? 12 : 0;
  const timeScore = timeOverlap.length >= 3 ? 20 : timeOverlap.length === 2 ? 16 : timeOverlap.length === 1 ? 12 : 0;
  const marriageScore = MARRIAGE_SCORES[pa.marriagePlan]?.[pb.marriagePlan] ?? 0;
  const childrenScore = CHILDREN_SCORES[pa.childrenPlan]?.[pb.childrenPlan] ?? 0;
  const smokingScore = pa.smoking && pb.smoking && smokingAllows(pa.smokingPreference, pb.smoking) && smokingAllows(pb.smokingPreference, pa.smoking) ? (pa.smoking === pb.smoking ? 7 : 5) : 0;
  const religionScore = pa.religion && pb.religion && religionAllows(pa, pb) && religionAllows(pb, pa) ? (pa.religion === pb.religion ? 5 : 4) : 0;
  const da = DRINKING_ORDER[pa.drinkingFrequency]; const db = DRINKING_ORDER[pb.drinkingFrequency];
  const drinkingScore = Number.isInteger(da) && Number.isInteger(db) ? Math.max(0, 3 - Math.abs(da - db)) : 0;
  // 90 points of core factors, up to 10 optional points. Missing optional
  // responses are not treated as a negative preference.
  const scaledCore = areaScore + timeScore + age.score +
    Math.round(marriageScore * 12 / 15) + Math.round(childrenScore * 10 / 15) +
    Math.round(smokingScore * 6 / 7) + Math.round(religionScore * 4 / 5) + drinkingScore;
  const optionalScore = optionalFit.interests + optionalFit.jobs + optionalFit.preferredDrinking;
  const religionAvailable = Boolean(pa.religion && pb.religion);
  const total = Math.max(0, Math.min(100, Math.round((scaledCore + optionalScore) * 100 / (90 - (religionAvailable ? 0 : 4) + optionalFit.availableMax))));

  const reasonDetails = buildPublicMatchingReasons({
    age, areaOverlap, timeOverlap, pa, pb, optionalFit,
    marriageScore, childrenScore, drinkingScore,
  });

  return {
    total,
    complete,
    eligible: blockers.length === 0,
    blockers,
    reasons: reasonDetails.map((item) => item.label),
    reasonDetails,
    reasonVersion: "public_v4",
    preferenceFit: { mutualAge: age.mutualPreference, agePreferenceMismatch: Boolean(age.agePreferenceMismatch), sharedInterests: optionalFit.sharedInterests, jobPreferenceConflict: optionalFit.jobPreferenceConflict, drinkingPreferenceConflict: optionalFit.drinkingPreferenceConflict },
    areaOverlap,
    timeOverlap,
    ageDiff: age.diff,
    breakdown: { area: areaScore, time: timeScore, age: age.score, marriage: Math.round(marriageScore * 12 / 15), children: Math.round(childrenScore * 10 / 15), smoking: Math.round(smokingScore * 6 / 7), religion: Math.round(religionScore * 4 / 5), drinking: drinkingScore, interests: optionalFit.interests, jobs: optionalFit.jobs, preferredDrinking: optionalFit.preferredDrinking },
  };
}
