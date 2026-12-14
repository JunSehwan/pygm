const {
  hasTwoWeeksMatchingIdentity,
  isReservedTwoWeeksTestPhone,
} = require("../twoWeeksTestAuth");
const EXIT_OTHER_REASON = "기타 의견";
const EXIT_REASON_GROUPS = {
  landing: [
    [
      "어떤 소개를 받을지 모르겠어요",
      "어떤 사람을 소개받을지 확신이 없어요",
      "가입할 만큼 끌리지 않아요",
    ],
    ["지역이나 가입 조건이 안 맞아요", "활동지역 또는 가입조건이 맞지 않아요"],
    ["비용이 부담되거나 잘 모르겠어요", "이용요금이 부담되거나 불명확해요"],
    [
      "서비스나 개인정보가 걱정돼요",
      "서비스가 믿음이 가지 않아요",
      "개인정보나 사진 공개가 걱정돼요",
    ],
    ["나중에 가입할게요", "지금은 연애할 생각이 없어요", "나중에 가입하려고요"],
  ],
  register: [
    [
      "가입 과정이 길거나 복잡해요",
      "가입 과정이 너무 길어요",
      "질문이 많거나 복잡해요",
    ],
    ["본인인증이 부담되거나 어려워요", "본인인증이 부담스럽거나 어려워요"],
    [
      "사진 등록이나 입력에 문제가 있어요",
      "사진 업로드가 어렵거나 오류가 있어요",
      "입력 또는 시스템 오류가 발생했어요",
    ],
    [
      "사진이나 개인정보가 걱정돼요",
      "개인정보·사진 공개가 부담돼요",
      "민감한 질문이 불편해요",
    ],
    ["나중에 가입할게요", "나중에 가입하려고요"],
  ],
};
const EXIT_REASONS = Object.fromEntries(
  Object.entries(EXIT_REASON_GROUPS).map(([surface, groups]) => [
    surface,
    groups.map(([label]) => label),
  ]),
);
function normalizeExitReason(surface, reason) {
  if (!Object.hasOwn(EXIT_REASON_GROUPS, surface)) return "";
  if (reason === EXIT_OTHER_REASON) return reason;
  if (
    surface === "register" &&
    ["매칭을 잘해줄지 확신이 없어요", "가입조건이 맞지 않아요"].includes(reason)
  )
    return reason;
  return (
    EXIT_REASON_GROUPS[surface].find((group) => group.includes(reason))?.[0] ||
    ""
  );
}

const CHARMS = {
  "다정함 장인": "작은 배려로 누군가를 기쁘게 한 적이 있나요?",
  "웃음 버튼": "친구들을 웃게 한 순간을 들려주세요.",
  "리액션 맛집": "좋은 이야기를 들으면 어떻게 반응하나요?",
  "든든한 내 편": "힘든 사람 곁에서 어떤 도움을 줬나요?",
  "직진 로맨티스트": "호감이 생기면 어떻게 표현하나요?",
  "반전 매력": "친해진 뒤에 알게 되는 모습은요?",
  "차분한 안정형": "함께 있을 때 편안하다는 말을 언제 듣나요?",
  "적극적인 리더형": "먼저 제안해서 즐거웠던 일은요?",
  "자기관리 루틴러": "오래 지켜온 나만의 루틴이 있나요?",
  "취미 부자": "요즘 함께 해보고 싶은 취미는요?",
};
const PRIORITIES = [
  "외적 호감",
  "연령",
  "성격",
  "대화 스타일",
  "생활습관",
  "학력·직업",
  "연애·결혼관",
  "애정표현",
];
const IMPRESSIONS = ["두부상", "강아지상", "고양이상", "선이 또렷한 인상"];
const COURSE_TYPES = [
  "카페·디저트", "맛집", "산책", "전시", "영화·공연", "공방", "보드게임",
  "스포츠", "서점·독서", "사진", "시장·플리마켓", "문화생활", "기타",
];
const COURSE_LIMITS = Object.freeze({ name: 30, venue: 60, address: 120, description: 100 });
const COURSE_RESERVATION_NOTE = "예약이 필요하면 데이트코스를 제안하는 분이 직접 진행해주세요.😃";

function courseMapUrl(address) {
  const query = typeof address === "string" ? address.trim() : "";
  return query ? "https://map.naver.com/p/search/" + encodeURIComponent(query) : "";
}
const BADGES = {
  basic: "본인·직업 확인",
  marriage: "혼인상태 서류 확인",
  education: "학력 확인",
  manners: "매너우수",
  profession: "전문자격 확인",
  creator: "공개 계정 확인",
};
const PROOFS = {
  marriage: "혼인관계증명서(일반). 본인 이름·발급일·혼인 상태만 남겨주세요.",
  education: "졸업증명서 또는 학위증명서. 이름·학교·학위·발급일을 확인해요.",
  profession:
    "의사·변호사·공인회계사 면허 또는 등록증. 운영자가 현재 등록 상태도 확인해요.",
  creator:
    "팔로워 5만 이상인 공개 계정의 소유자 관리 화면과 팔로워 수를 함께 제출해주세요.",
};
const unique = (input, allowed, max) =>
  [...new Set(Array.isArray(input) ? input : [])]
    .filter((x) => allowed.includes(x))
    .slice(0, max);
function storyProfile(input = {}) {
  const types = unique(input.types, Object.keys(CHARMS), 3);
  const stories = Object.fromEntries(
    types
      .filter(
        (k) =>
          typeof input.stories?.[k] === "string" && input.stories[k].trim(),
      )
      .map((k) => [k, input.stories[k].trim().slice(0, 180)]),
  );
  return {
    types,
    stories,
    priorities: unique(input.priorities, PRIORITIES, 3),
    impressions: unique(input.impressions, IMPRESSIONS, 3),
    required: unique(input.required, ["연령 범위", "비흡연"], 2),
  };
}
function strictConflicts(member, other) {
  const required = member.communityProfile?.required || [];
  const result = [];
  const range = member.matchingPreferences?.preferredAgeRange;
  const age =
    Number(other.basic?.age) ||
    (other.basic?.birthYear
      ? new Date().getFullYear() - Number(other.basic.birthYear)
      : 0);
  if (
    required.includes("연령 범위") &&
    (!range || !age || age < range.min || age > range.max)
  )
    result.push("필수 연령 범위");
  if (
    required.includes("비흡연") &&
    other.matchingPreferences?.smoking !== "non_smoker"
  )
    result.push("필수 비흡연");
  return result;
}
function isTestMember(a = {}) {
  return (
    a.testMode === true ||
    a.isTest === true ||
    a.phoneIdentityVerification?.provider === "TEST_OTP" ||
    String(a.uid || "").startsWith("twqa_") ||
    [
      a.basic?.phoneNormalized,
      a.basic?.phone,
      a.phoneIdentityVerification?.phone,
      a.phone,
    ].some(isReservedTwoWeeksTestPhone)
  );
}
function basicBadge(app = {}) {
  const verifiedJob =
    !app.verificationReview?.status ||
    app.verificationReview.status === "approved";
  const pendingJob =
    app.profileReview?.status === "needs_review" &&
    (app.profileEdit?.reviewRequiredFields || []).some((k) =>
      ["jobCategory", "companyScale", "organizationName"].includes(k),
    );
  return (
    app.status === "approved" &&
    app.reviewStatus === "approved" &&
    verifiedJob &&
    !pendingJob &&
    !isTestMember(app) &&
    hasTwoWeeksMatchingIdentity(app) &&
    Boolean(
      app.identity?.verificationDocumentStoredPrivately === true ||
        app.identity?.verificationDocument,
    )
  );
}
const DEFAULT_END_DATE = "2026-12-20";
function validDate(value) {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value))
    return false;
  const time = Date.parse(value + "T00:00:00Z");
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}
module.exports = {
  EXIT_REASONS,
  EXIT_OTHER_REASON,
  normalizeExitReason,
  CHARMS,
  PRIORITIES,
  IMPRESSIONS,
  COURSE_TYPES,
  COURSE_LIMITS,
  COURSE_RESERVATION_NOTE,
  courseMapUrl,
  BADGES,
  PROOFS,
  storyProfile,
  strictConflicts,
  isTestMember,
  basicBadge,
  DEFAULT_END_DATE,
  validDate,
};
