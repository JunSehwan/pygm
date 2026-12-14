import { TWOWEEKS_DEPOSIT_AMOUNT, TWOWEEKS_DEPOSIT_BANK } from "../TwoWeeksShared/depositPolicy";

export const TWOWEEKS_REGISTER_PATH = "/2weeks/register";
export const TWOWEEKS_COMPLETE_PATH = "/2weeks/complete";
export const TWOWEEKS_DASHBOARD_PATH = "/2weeks/proposal/dashboard";

export const TWOWEEKS_ROUND_ID = "twoweeks_beta_1";
export const TWOWEEKS_ROUND_LABEL = "투윅스 1기";

export const TARGET_BIRTH_YEAR_MIN = 1987;
export const TARGET_BIRTH_YEAR_MAX = 1999;

export const DEPOSIT_INFO = {
  amount: TWOWEEKS_DEPOSIT_AMOUNT,
  currency: "KRW",
  ...TWOWEEKS_DEPOSIT_BANK,
  method: "manual_bank_transfer",
};

export const TWOWEEKS_ADMIN_PHONE = "01075781252";
export const KAKAO_INQUIRY_URL = "https://open.kakao.com/o/sAJwMNCe";

export const ACTIVITY_AREAS = ["강남구", "서초구", "동작구", "관악구", "영등포구"];
export const TIME_SLOTS = ["금요일 저녁", "토요일 낮", "토요일 저녁", "일요일 낮", "일요일 저녁"];
export const JOB_CATEGORIES = ["회사원", "공무원", "전문직", "자영업", "프리랜서", "학생", "기타"];
export const COMPANY_SCALE_OPTIONS = ["대기업", "중견기업", "중소기업", "스타트업", "공기업·공공기관", "기타"];
export const MARRIAGE_PLAN_OPTIONS = [
  { label: "1~2년 안에 하고 싶어요", value: "within_2_years" },
  { label: "3~5년 안에 생각하고 있어요", value: "within_5_years" },
  { label: "좋은 사람을 만나면 시기는 열려 있어요", value: "open" },
  { label: "아직 잘 모르겠어요", value: "unsure" },
  { label: "결혼 의향이 없어요", value: "no_intent" },
];
export const CHILDREN_PLAN_OPTIONS = [
  { label: "꼭 원해요", value: "definitely" }, { label: "가능하면 원해요", value: "preferably" },
  { label: "상대방과 상의하고 싶어요", value: "discuss" }, { label: "원하지 않아요", value: "no" }, { label: "아직 모르겠어요", value: "unsure" },
];
export const RELIGION_OPTIONS = [
  { label: "무교", value: "none" }, { label: "기독교", value: "christian" }, { label: "천주교", value: "catholic" }, { label: "불교", value: "buddhist" }, { label: "기타", value: "other" },
];
export const RELIGION_PREFERENCE_OPTIONS = [
  { label: "같은 종교여야 해요", value: "same_only" }, { label: "달라도 서로 존중하면 괜찮아요", value: "respect_any" },
  { label: "종교는 상관없어요", value: "no_matter" }, { label: "종교 활동이 많지 않은 상대를 선호해요", value: "low_activity" },
];
export const SMOKING_OPTIONS = [
  { label: "비흡연", value: "non_smoker" }, { label: "전자담배", value: "e_cigarette" }, { label: "가끔 흡연", value: "occasional" }, { label: "흡연", value: "smoker" },
];
export const SMOKING_PREFERENCE_OPTIONS = [
  { label: "전자담배까지 괜찮아요", value: "e_cigarette_ok" },
  { label: "흡연은 마음에 걸리지만 존중할 수 있어요", value: "respect_smoking" }, { label: "비흡연자만 원해요", value: "non_smoker_only" },
];
export const DRINKING_FREQUENCY_OPTIONS = [
  { label: "거의 마시지 않아요", value: "rarely" }, { label: "월 1~2회", value: "monthly_1_2" }, { label: "주 1~2회", value: "weekly_1_2" }, { label: "주 3회 이상", value: "weekly_3_plus" },
];

export const EDUCATION_OPTIONS = ["고등학교 졸업", "전문대 졸업", "4년제 대학 졸업", "대학원 재학·졸업", "기타"];
export const MBTI_OPTIONS = ["모름", "ISTJ", "ISFJ", "INFJ", "INTJ", "ISTP", "ISFP", "INFP", "INTP", "ESTP", "ESFP", "ENFP", "ENTP", "ESTJ", "ESFJ", "ENFJ", "ENTJ"];
// 저장 형식은 기존 interests: string[] 그대로 유지합니다.
export const INTEREST_GROUPS = [
  { name: "운동·스포츠", items: ["헬스", "러닝", "요가·필라테스", "수영", "등산", "자전거", "테니스", "배드민턴", "골프", "축구", "야구", "클라이밍"] },
  { name: "여행·야외", items: ["국내여행", "해외여행", "캠핑", "차박", "드라이브", "산책", "트레킹", "바다", "사진 촬영", "피크닉"] },
  { name: "문화·취미", items: ["영화·드라마", "뮤지컬", "연극", "콘서트", "전시·미술관", "독서", "웹툰", "애니메이션", "게임", "보드게임", "악기 연주", "노래·음악"] },
  { name: "맛집·일상", items: ["맛집 탐방", "카페", "요리", "베이킹", "와인", "커피", "디저트", "인테리어", "쇼핑", "패션", "홈카페"] },
  { name: "성장·관계", items: ["자기계발", "외국어", "재테크", "봉사활동", "반려동물", "식물 키우기", "명상", "글쓰기", "새로운 경험", "독서모임", "소모임", "심리·상담"] },
  { name: "활동·소셜", items: ["러닝크루", "댄스", "원데이클래스", "공연 관람", "전시투어", "와인클래스", "보드게임 모임", "봉사모임", "쿠킹클래스", "플리마켓", "공방 체험", "베이커리 투어"] },
];
export const INTEREST_OPTIONS = INTEREST_GROUPS.flatMap((group) => group.items);
export const DEFAULT_ACTIVITY_AREAS = [...ACTIVITY_AREAS];
export const DEFAULT_TIME_SLOTS = [...TIME_SLOTS];
export const PREFERRED_STYLE_OPTIONS = ["대화가 잘 통하는", "자기관리하는", "자기 일을 좋아하는", "가까운 곳에 사는", "진지하게 다가오는", "밝고 유쾌한", "차분한", "배려하는", "활동적인"];
export const DRINKING_PREFERENCE_OPTIONS = [
  { label: "상관없어요", value: "no_matter" },
  { label: "가끔 마시는 분까지", value: "moderate_ok" },
  { label: "자주 마시더라도 서로 존중할 수 있어요", value: "respect_drinking" },
  { label: "술을 거의 안 마시는 분", value: "rarely_only" },
];

export const SELF_REPORTED_SOURCE_OPTIONS = [
  { value: "instagram_facebook", label: "인스타그램/페이스북" },
  { value: "naver_cafe", label: "네이버 카페" },
  { value: "munto", label: "문토" },
  { value: "frip", label: "프립" },
  { value: "danggeun", label: "당근" },
  { value: "open_chat", label: "오픈채팅" },
  { value: "referral", label: "지인 추천" },
  { value: "offline_qr", label: "오프라인 카드/QR" },
  { value: "search", label: "검색" },
  { value: "other", label: "기타" },
];

export const STEP_LABELS = [
  "기본정보 입력",
  "프로필, 재직증명",
  "약관동의",
  "신청현황 확인",
];

export const REQUIRED_CONSENTS = [
  {
    key: "privacy",
    title: "[필수] 개인정보 수집·이용 동의",
    summary:
      "회원가입·본인확인, 프로필 심사, 이성 소개, 만남 일정 조율, 만남 보증금 정산 및 고객문의에 필요한 정보를 처리합니다.",
    detail:
      "수집·이용 목적: 가입자 확인, 동일 회사 재직자 매칭 제외 및 매칭 적합성 검토, 상대 프로필 제안, 만남 일정 조율, 서비스 품질 개선을 위한 항목별 비식별 집계 통계 분석(예: 선택 조건에 따른 제안·수락 비율), 본인확인 및 중복·부정가입 방지, 만남 보증금 입금·반환 관리, 회원 문의 대응. 수집 항목: 이름, 휴대전화번호, 성별, 출생연도/생년월일, 본인확인 결과(CI·DI 등 제공 항목), 키, 혼인 여부, 닉네임, 활동지역·시간대, 자기소개, 프로필 사진, 직업·회사/학교·증빙 이미지, 취미·관심사, 상대 선호 조건, 결혼·자녀 계획, 음주·흡연, 가입경로·추천인 정보(입력 시), 매칭 수락·거절/일정·후기·제재 이력, 안전 신고 내용·선택 증빙과 운영자 검토·조치 이력, 7일 이내 가입 임시작성본, 이용료 결제·이월·면제·환불 및 보증금 입금·차감·반환 이력, 외부 플랫폼 결제 승인 내역 및 환급 계좌(반환 요청 시). 보유: 원칙적으로 회원 탈퇴 또는 목적 달성 시까지. 단, 법령상 보존 의무가 있는 거래·결제·분쟁기록은 법정 기간 별도 보존. 자세한 기간과 권리행사는 개인정보처리방침을 참조하세요. 필수정보 제공을 거절하면 투윅스 가입·매칭 신청이 제한됩니다.",
  },
  {
    key: "profileContact",
    title: "[필수] 프로필 및 연락처 공개 동의",
    summary: "매칭 진행을 위해 일부 프로필이 상대방에게 공개될 수 있습니다.",
    detail:
      "매칭 제안 시 대표사진·추가 프로필 사진과 나이·키·직업군·활동지역·일정 등 제한된 프로필 정보가 상대 회원에게 표시될 수 있습니다(등록 사진은 3장 이상). 정확한 회사명·학교명과 인증자료는 상대방에게 공개하지 않습니다. 직업군·회사 유형·학력 수준만 공개하며 회사명은 운영자의 동일 회사 매칭 제외 검토에 활용합니다. 연락처는 신청 직후 공개되지 않으며 실제 만남 이후 양측이 모두 연락처 공개에 동의한 경우에만 공개합니다. 상대 회원이 제안된 정보를 열람할 수 있다는 점에 동의하지 않으면 매칭에 참여할 수 없습니다.",
  },
  {
    key: "noShowDeposit",
    title: "[필수] 만남 이용료·보증금 및 취소·노쇼 정책 동의",
    summary: "가입과 소개 확인·수락까지 무료예요. 두 사람이 모두 수락하면 적용 요금과 보증금을 안내해요.",
    detail:
      "적용 이용료·보증금은 가입 시 공개된 요금 안내와 회원별 약정·혜택을 기준으로 확인하며, 기존 사용 가능 보증금·이월 이용료·승인된 면제 혜택을 반영해 실제 금액을 안내합니다. 가입·프로필 심사·소개 확인·수락은 무료이며, 두 사람이 소개를 수락한 뒤 일정 조율 전에 입금 필요액을 안내하고 운영자가 실제 입금을 승인해야 일정 조율이 가능합니다. 보증금은 이용료와 별도 관리하며 정상 만남 후 잔액 반환을 신청하거나 다음 만남에 재사용할 수 있습니다. 이용료는 정상 만남 완료 시 사용 처리되며, 만남이 진행되지 않아 사용하지 않은 금액은 정책에 따라 이월 또는 환불할 수 있습니다. 제안 단계의 패스·일정 확정 전 취소 및 만남 시작 정확히 24시간 이상 전 취소는 보증금 차감이 없습니다. 24시간 미만 일방 귀책 취소는 해당 만남의 기준 보증금 50%, 무단 노쇼는 100%까지 관리자 귀책 검토 후 차감될 수 있습니다. 양측 합의나 사고·질병 등 정당한 사유는 관리자 검토 후 면제·조정할 수 있고, 보증금 면제 대상에게는 가상 금전 차감이 발생하지 않습니다. 프립 등 별도 플랫폼에서 5,000원을 선결제하고 운영자가 승인한 첫 만남은 이용료 추가 결제 및 보증금이 면제됩니다. 기존 가입자의 약속된 혜택과 과거 거래에는 신규 정책을 소급 적용하지 않습니다. 자세한 반환·제재 기준은 서비스 이용약관 및 환불정책에서 확인할 수 있습니다.",
  },
  {
    key: "falseInfo",
    title: "[필수] 허위정보 및 인증자료 도용 제재 동의",
    summary: "허위 정보 입력, 타인 자료 도용, 기혼/교제 사실 은폐 시 이용 제한될 수 있습니다.",
    detail:
      "기혼자, 사실혼 관계, 교제 중인 상대가 있는 경우 이용할 수 없습니다. 타인의 인증자료 도용 또는 허위 서류 제출 시 이용 제한 및 법적 책임이 발생할 수 있습니다.",
  },
];

export const OPTIONAL_CONSENTS = [
  {
    key: "religionSensitive",
    title: "[선택] 종교 정보 수집·매칭 활용 동의",
    summary: "종교·종교 선호는 선택사항입니다. 동의하지 않으면 입력해도 저장·매칭에 사용하지 않아요.",
    detail: "수집 항목: 선택한 종교 및 상대 종교에 대한 선호. 목적: 본인 프로필·상대방과의 매칭 적합성 검토 및 매칭 상대에게 공개되는 프로필 중 해당 내용 표시. 보유기간: 회원 탈퇴·목적 달성 시까지(관계 법령에 따른 보존 예외). 동의 거부 시 해당 항목을 저장하거나 매칭에 사용하지 않으며 다른 가입·소개 기능은 이용할 수 있습니다. 종교는 민감정보로서 일반 개인정보 동의와 별도로 동의받습니다. 동의 철회나 수정은 고객센터를 통해 요청할 수 있습니다.",
  },
  {
    key: "marketing",
    title: "[선택] 이벤트 및 마케팅 알림 수신 동의",
    summary: "이벤트 및 프로모션 소식을 문자·이메일 등으로 수신할 수 있습니다. 선택 동의입니다.",
    detail:
      "수집·이용 항목: 연락처, 이메일(등록된 경우), 서비스 이용·신청 이력. 이용 목적: 이벤트·혜택·프로모션 안내. 보유·이용 기간: 동의 철회 또는 회원탈퇴 시까지(관련 법령에 따른 보존 제외). 수신 채널: 문자·이메일 등. 동의하지 않아도 신청·매칭에는 불이익이 없으며 언제든 고객센터를 통해 철회할 수 있습니다. 별도 동의 없이 식별 가능한 프로필 또는 개별 매칭 성향을 광고주 등 제3자에게 제공하지 않습니다.",
  },
];

export const INITIAL_FORM = {
  gender: "",
  selectionDefaultsVersion: 2,
  name: "",
  nickname: "",
  birthYear: "",
  phone: "",
  phoneVerified: false,
  phoneVerificationSkipped: false,
  identityVerifiedData: null,
  activityAreas: [],
  preferredArea: "",
  maritalStatus: "",
  availableTimeSlots: [],
  height: "",
  introduction: "",
  marriagePlan: "",
  childrenPlan: "",
  religion: "",
  religionPreference: "",
  smoking: "",
  smokingPreference: "",
  drinkingFrequency: "",
  jobCategory: "",
  companyScale: "",
  organizationName: "",
  representativePhoto: null,
  additionalPhotos: [],
  verificationDocument: null,
  educationLevel: "",
  schoolName: "",
  mbti: "",
  mbtiDraft: "",
  interests: [],
  preferredAgeMin: "",
  preferredAgeMax: "",
  preferredDrinking: "",
  preferredStyles: [],
  preferredJobCategories: [],
  additionalPreference: "",
  selfReportedSource: "",
  selfReportedSourceDetail: "",
  referrerName: "",
  referrerPhoneLast4: "",
  hasReferrer: false,
  consents: {
    privacy: false,
    profileContact: false,
    noShowDeposit: false,
    falseInfo: false,
    marketing: false,
    religionSensitive: false,
  },
};

export const PROFILE_EXAMPLE = {
  title: "여성 / 만 34세 / 직장인",
  subtitle: "강남·서초 가능 / 주말 오후 가능",
  rows: [
    ["직업", "직장인"],
    ["활동 지역", "강남·서초 가능"],
    ["가능 요일", "금요일 또는 주말"],
    ["가능 시간대", "오후"],
  ],
};
