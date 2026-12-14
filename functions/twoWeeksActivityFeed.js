const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");

const TEST_PHONES = new Set([
  "01000000001",
  "01000000002",
  "01000000003",
  "01000000004",
  "01000000005",
  "01000000006",
  "01000000007",
  "01000000008",
  "01000000009",
]);
const MAX_PUBLIC_ITEMS = 14;
const FETCH_LIMIT = 50;
const PUBLIC_JOB_CATEGORIES = new Set([
  "회사원",
  "공무원",
  "전문직",
  "자영업",
  "프리랜서",
  "학생",
  "기타",
]);
const PUBLIC_COMPANY_LABELS = Object.freeze({
  "대기업": "대기업 회사원",
  "중견기업": "중견기업 회사원",
  "중소기업": "중소기업 회사원",
  "스타트업": "스타트업 회사원",
  "공기업·공공기관": "공기업·공공기관 재직",
});
const PUBLIC_MARRIAGE_VALUES = Object.freeze({
  within_2_years: "1~2년 내 결혼을 생각해요",
  within_5_years: "3~5년 내 결혼을 생각해요",
  open: "좋은 분을 만나면 결혼도 열려 있어요",
  unsure: "결혼은 천천히 생각하고 싶어요",
  no_intent: "결혼 의향은 없어요",
});
const PUBLIC_PREFERRED_STYLE_VALUES = Object.freeze({
  "대화가 잘 통하는": "대화가 잘 통하는 분을 만나고 싶어요",
  "자기관리하는": "자기관리하는 분에게 끌려요",
  "자기 일을 좋아하는": "자기 일을 좋아하는 분에게 끌려요",
  "가까운 곳에 사는": "가까운 곳에 사는 분을 만나고 싶어요",
  "진지하게 다가오는": "진지한 만남을 바라고 있어요",
  "밝고 유쾌한": "밝고 유쾌한 분에게 끌려요",
  "차분한": "차분한 분에게 끌려요",
  "배려하는": "배려하는 분에게 끌려요",
  "활동적인": "활동적인 분에게 끌려요",
});
const PUBLIC_INTEREST_FEATURES = Object.freeze({
  "헬스": "운동을 좋아해요",
  "러닝": "러닝을 좋아해요",
  "러닝크루": "함께 달리는 걸 좋아해요",
  "요가·필라테스": "요가·필라테스를 좋아해요",
  "수영": "수영을 좋아해요",
  "등산": "등산을 좋아해요",
  "자전거": "자전거 타기를 좋아해요",
  "테니스": "테니스를 좋아해요",
  "클라이밍": "클라이밍을 좋아해요",
  "국내여행": "여행을 좋아해요",
  "해외여행": "여행을 좋아해요",
  "여행": "여행을 좋아해요",
  "캠핑": "캠핑을 좋아해요",
  "드라이브": "드라이브를 좋아해요",
  "산책": "산책을 좋아해요",
  "사진 촬영": "사진 찍기를 좋아해요",
  "영화·드라마": "영화·드라마를 즐겨요",
  "영화": "영화를 즐겨요",
  "뮤지컬": "뮤지컬을 좋아해요",
  "공연 관람": "공연 보는 걸 좋아해요",
  "전시·미술관": "전시를 즐겨요",
  "전시투어": "전시를 즐겨요",
  "독서": "책 읽기를 좋아해요",
  "독서모임": "책 이야기를 좋아해요",
  "보드게임": "보드게임을 좋아해요",
  "게임": "게임을 즐겨요",
  "악기 연주": "악기 연주를 좋아해요",
  "노래·음악": "음악을 즐겨요",
  "맛집 탐방": "맛집 탐방을 좋아해요",
  "카페": "카페 가는 걸 좋아해요",
  "커피": "커피를 좋아해요",
  "요리": "요리를 좋아해요",
  "베이킹": "베이킹을 좋아해요",
  "반려동물": "반려동물에 관심이 있어요",
  "새로운 경험": "새로운 경험을 좋아해요",
  "원데이클래스": "새로운 취미를 배우고 싶어요",
});

function clean(value = "", max = 40) {
  return String(value || "").trim().slice(0, max);
}

function onlyDigits(value = "") {
  return clean(value, 30).replace(/[^0-9]/g, "");
}

function getFullAge(basic = {}) {
  const birthDate = onlyDigits(basic?.birthDate).slice(0, 8);
  const birthYear = Number(birthDate.slice(0, 4) || basic?.birthYear);
  if (Number.isInteger(birthYear) && birthYear >= 1940 && birthYear <= 2010) {
    // Cloud Functions의 UTC 실행시간을 한국 날짜 기준으로 바꿔 경계일 오차를 막는다.
    const koreaNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const currentYear = koreaNow.getUTCFullYear();
    let age = currentYear - birthYear;

    if (birthDate.length === 8) {
      const currentMonthDay = Number(
        `${String(koreaNow.getUTCMonth() + 1).padStart(2, "0")}${String(
          koreaNow.getUTCDate()
        ).padStart(2, "0")}`
      );
      const birthMonthDay = Number(birthDate.slice(4));
      if (currentMonthDay < birthMonthDay) age -= 1;
    }

    if (age >= 18 && age <= 80) return age;
  }

  const storedAge = Number(basic?.age);
  if (Number.isFinite(storedAge) && storedAge >= 18 && storedAge <= 80) {
    return Math.floor(storedAge);
  }

  return null;
}

function toAgeGroup(age) {
  if (!Number.isFinite(age)) return "";
  const decade = Math.floor(age / 10) * 10;
  const lastDigit = age % 10;
  const range = lastDigit <= 3 ? "초반" : lastDigit <= 6 ? "중반" : "후반";
  return `${decade}대 ${range}`;
}

function toGenderLabel(value = "") {
  const normalized = clean(value, 20).toLowerCase();
  if (["female", "f", "woman", "여성", "여자"].includes(normalized)) return "여성";
  if (["male", "m", "man", "남성", "남자"].includes(normalized)) return "남성";
  return "";
}

function toJobLabel(identity = {}) {
  const category = clean(identity?.jobCategory, 20);
  if (!PUBLIC_JOB_CATEGORIES.has(category)) return "";
  const company = PUBLIC_COMPANY_LABELS[clean(identity?.companyScale, 20)];
  return category === "회사원" && typeof company === "string" ? company : category;
}

function toAreaLabel(basic = {}) {
  const values = [
    basic?.preferredArea,
    ...(Array.isArray(basic?.activityAreas) ? basic.activityAreas : []),
  ];

  for (const value of values) {
    const candidate = clean(value, 30);
    if (!candidate) continue;

    const district = candidate.match(/[가-힣]{1,8}(?:구|시|군)/)?.[0];
    if (district) return district;

    const safe = candidate.replace(/[^가-힣0-9 ]/g, "").trim().slice(0, 10);
    if (safe) return safe;
  }

  return "";
}

function toStatusLabel(application = {}) {
  const reviewStatus = clean(application?.reviewStatus, 30).toLowerCase();
  const matchingStatus = clean(application?.matchingStatus, 30).toLowerCase();
  const status = clean(application?.status, 30).toLowerCase();

  if (
    [reviewStatus, matchingStatus, status].some((value) =>
      ["withdrawn", "rejected", "deleted", "blocked", "declined"].includes(value)
    )
  ) {
    return "";
  }

  if (["pending", "reviewing"].includes(reviewStatus)) return "신청완료";
  if (reviewStatus !== "approved" && status !== "approved") return "";

  if (
    ["confirmed", "completed"].includes(matchingStatus) ||
    status === "confirmed"
  ) {
    return "만남확정";
  }
  if (
    [
      "matched",
      "matcheddraft",
      "proposed",
      "accepted",
      "bothaccepted",
      "mutualaccepted",
      "scheduling",
    ].includes(matchingStatus) ||
    status === "proposed" ||
    application?.currentProposal?.candidateApplicationId
  ) {
    return "매칭진행";
  }
  if (matchingStatus === "not_started") return "매칭대기";
  if (["not_ready", ""].includes(matchingStatus)) return "승인완료";

  return "";
}

function isTestApplication(application = {}) {
  const phones = [
    application?.basic?.phoneNormalized,
    application?.basic?.phone,
    application?.phoneIdentityVerification?.phone,
  ].map(onlyDigits);

  return application?.testMode === true || phones.some((phone) => TEST_PHONES.has(phone));
}

function toFeatureLabel(application = {}, area = "") {
  const interests = application.profileTraits?.interests || application.basic?.interests;
  if (Array.isArray(interests)) {
    for (const interest of interests) {
      const feature = PUBLIC_INTEREST_FEATURES[clean(interest)];
      if (typeof feature === "string") return feature;
    }
  }
  const slots = application.basic?.availableTimeSlots;
  if (Array.isArray(slots)) {
    if (slots.some((slot) => ["토요일 낮", "토요일 저녁", "일요일 낮", "일요일 저녁"].includes(slot))) {
      return "주말에 만날 수 있어요";
    }
    if (slots.includes("금요일 저녁")) return "금요일 저녁에 만날 수 있어요";
  }
  return area ? `${area}에서 만날 수 있어요` : "";
}

function toValueLabels(application = {}) {
  const preferences = application.matchingPreferences || {};
  const values = [];
  const marriage = PUBLIC_MARRIAGE_VALUES[clean(preferences.marriagePlan)];
  if (typeof marriage === "string") values.push(marriage);
  if (Array.isArray(preferences.preferredStyles)) {
    for (const style of preferences.preferredStyles) {
      const value = PUBLIC_PREFERRED_STYLE_VALUES[clean(style)];
      if (typeof value === "string") {
        values.push(value);
        break;
      }
    }
  }
  return values;
}

function toPublicItem(application = {}) {
  if (isTestApplication(application) || application.withdrawal?.status === "completed") return null;

  const ageGroup = toAgeGroup(getFullAge(application?.basic || {}));
  const gender = toGenderLabel(application?.basic?.gender);
  const job = toJobLabel(application?.identity || {});
  const area = toAreaLabel(application?.basic || {});
  const status = toStatusLabel(application);

  if (!ageGroup || !gender || !job || !area || !status) return null;
  return {
    ageGroup, gender, job, area, status,
    feature: toFeatureLabel(application, area), values: toValueLabels(application),
  };
}

exports.getTwoWeeksActivityFeed = onRequest(
  {
    region: "asia-northeast3",
    cors: true,
    maxInstances: 10,
  },
  async (request, response) => {
    response.set("Access-Control-Allow-Origin", "*");
    response.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    response.set("Access-Control-Allow-Headers", "Content-Type");
    response.set("Cache-Control", "public, max-age=180, s-maxage=300");

    if (request.method === "OPTIONS") {
      response.status(204).send("");
      return;
    }

    if (request.method !== "GET") {
      response.status(405).json({ error: "Method not allowed" });
      return;
    }

    try {
      const snapshot = await admin
        .firestore()
        .collection("twoweeksApplications")
        .orderBy("createdAt", "desc")
        .limit(FETCH_LIMIT)
        .select(
          "uid",
          "testMode",
          "status",
          "reviewStatus",
          "matchingStatus",
          "withdrawal.status",
          "createdAt",
          "basic.age",
          "basic.birthDate",
          "basic.birthYear",
          "basic.gender",
          "basic.preferredArea",
          "basic.activityAreas",
          "basic.availableTimeSlots",
          "basic.interests",
          "basic.phoneNormalized",
          "basic.phone",
          "phoneIdentityVerification.phone",
          "identity.jobCategory",
          "identity.companyScale",
          "profileTraits.interests",
          "matchingPreferences.marriagePlan",
          "matchingPreferences.preferredStyles",
          "currentProposal.candidateApplicationId"
        )
        .get();

      const items = [];
      const seenOwners = new Set();

      for (const document of snapshot.docs) {
        const application = document.data() || {};
        const ownerKey = clean(application?.uid || document.id, 160);
        if (!ownerKey || seenOwners.has(ownerKey)) continue;

        const publicItem = toPublicItem(application);
        if (!publicItem) continue;

        seenOwners.add(ownerKey);
        items.push(publicItem);
        if (items.length >= MAX_PUBLIC_ITEMS) break;
      }

      response.status(200).json({ items });
    } catch (error) {
      console.error("[getTwoWeeksActivityFeed] failed", error);
      response.status(500).json({ error: "Failed to load activity feed" });
    }
  }
);

exports.__testables = {
  getFullAge,
  toAgeGroup,
  toGenderLabel,
  toJobLabel,
  toAreaLabel,
  toStatusLabel,
  isTestApplication,
  toFeatureLabel,
  toValueLabels,
  toPublicItem,
};
