// Existing SMS tab params stay valid. Discard link access tokens after server authentication.
export const MY_TAB_TITLES = {
  overview: "마이페이지",
  profile: "내 프로필",
  preferences: "내 취향",
  conditions: "나의 소개조건",
  availability: "활동지역·가능시간",
  status: "신청·인증현황",
  trust: "신뢰패스",
  deposit: "만남 보증금",
  invite: "친구 초대",
  withdrawal: "회원 탈퇴",
};
export const DETAIL_TABS = ["candidate", "schedule", "result", ...Object.keys(MY_TAB_TITLES)];
export const DASHBOARD_SECTIONS = ["home", "intro", "my"];
export const sectionForTab = (tab) => ["candidate", "schedule", "result"].includes(tab) ? "intro" : "my";
function firstQueryValue(value) {return Array.isArray(value) ? value[0] || "" : String(value || "");}
export function safeDashboardTargetQuery(query = {}) {
  const tab = firstQueryValue(query.tab);
  const section = firstQueryValue(query.section);
  return {
    ...(DETAIL_TABS.includes(tab) ? { tab } : {}),
    ...(DASHBOARD_SECTIONS.includes(section) ? { section } : {}),
  };
}
