export const REGISTER_FLOW_VERSION = "safe_20261124";
export const REGISTER_SCREENS = [
  "meeting", "availability", "identity", "basic", "introduction", "profile",
  "occupation", "values", "optional", "consent", "review",
];
export const REGISTER_STAGES = [
  { label: "원하는 만남", screens: ["meeting", "availability"] },
  { label: "본인확인", screens: ["identity"] },
  { label: "필수 프로필", screens: ["basic", "introduction", "profile", "occupation", "values"] },
  { label: "확인·접수", screens: ["optional", "consent", "review"] },
];
export const SCREEN_FIELDS = {
  meeting: ["activityAreas", "preferredArea"], availability: ["availableTimeSlots"],
  identity: ["phone", "phoneVerify"],
  basic: ["name", "gender", "birthYear", "height", "maritalStatus"],
  introduction: ["nickname", "introduction"], profile: ["representativePhoto", "additionalPhotos"],
  occupation: ["jobCategory", "companyScale", "organizationName", "verificationDocument", "educationLevel", "schoolName"],
  values: ["marriagePlan", "childrenPlan", "smoking", "drinkingFrequency"], consent: ["consents"],
};
const COFFEE_SCREENS = ["meeting","availability","identity","basic","introduction","profile","occupation","values","consent","review"];
const OLD_SCREENS = ["welcome", "identity", "basic", "profile", "job", "education", "meeting", "midpoint", "marriage", "children", "smoking", "religion", "drinking", "traits", "preference", "source", "consent", "review"];
const ALIASES = {
  welcome: "meeting", job: "occupation", jobProof: "occupation", education: "occupation",
  marriage: "values", children: "values", smoking: "values", drinking: "values",
  midpoint: "availability", traits: "consent", religion: "optional", preference: "consent",
  preferenceLifestyle: "consent", preferenceReligion: "consent", preferenceStyle: "consent", source: "optional",
};
export function normalizeRegisterScreen(value) {
  if (REGISTER_SCREENS.includes(value)) return value;
  return Object.hasOwn(ALIASES, value) ? ALIASES[value] : "";
}
export function restoreRegisterScreen(draft = {}, requested = "") {
  const saved = draft.screenName || (draft.flowVersion === REGISTER_FLOW_VERSION
    ? REGISTER_SCREENS[draft.screenIndex] : draft.flowVersion === "coffee_20261121" ? COFFEE_SCREENS[draft.screenIndex] : OLD_SCREENS[draft.screenIndex]);
  const target = normalizeRegisterScreen(requested) || normalizeRegisterScreen(saved) || "meeting";
  const index = REGISTER_SCREENS.indexOf(target);
  const verified = draft.form?.phoneVerified === true && draft.form?.identityVerifiedData?.verified === true;
  if (index > REGISTER_SCREENS.indexOf("identity") && !verified) return "identity";
  // File objects cannot survive a full reload. Text selections are kept.
  if (index > REGISTER_SCREENS.indexOf("profile")) return "profile";
  return target;
}

export function registerNavigationScreen(form, requested, { qa = false } = {}) {
  const target = normalizeRegisterScreen(requested) || "meeting";
  const index = REGISTER_SCREENS.indexOf(target);
  const identityIndex = REGISTER_SCREENS.indexOf("identity");

  if (!qa && index > 0 && !form.activityAreas?.includes(form.preferredArea)) return "meeting";
  if (!qa && index >= identityIndex && !form.availableTimeSlots?.length) return "availability";
  if (index > identityIndex && !(form.phoneVerified && form.identityVerifiedData?.verified)) return "identity";
  return target;
}

export function resolveRegisterEntry({ draft, form, stage, qa = false, identityReturn = false }) {
  if (identityReturn) return { screen: "identity", resumeScreen: "" };

  if (normalizeRegisterScreen(stage) || qa) {
    const requested = restoreRegisterScreen({ ...draft, form }, stage || (draft ? "" : "identity"));
    return { screen: registerNavigationScreen(form, requested, { qa }), resumeScreen: "" };
  }

  // A landing CTA or plain signup URL starts at the meeting choices. An explicit
  // continue action, refresh or history entry can take the user to a saved step.
  const saved = draft ? registerNavigationScreen(form, restoreRegisterScreen({ ...draft, form })) : "meeting";
  return { screen: "meeting", resumeScreen: saved === "meeting" ? "" : saved };
}

export function nextRegisterScreen(screen, form = {}) {
  const verified = form.phoneVerified === true && form.identityVerifiedData?.verified === true;
  if (screen === "identity" && verified) {
    if (!form.activityAreas?.includes(form.preferredArea)) return "meeting";
    if (!form.availableTimeSlots?.length) return "availability";
    return "basic";
  }
  if (screen === "availability" && verified) return "basic";
  return REGISTER_SCREENS[Math.min(REGISTER_SCREENS.indexOf(screen) + 1, REGISTER_SCREENS.length - 1)];
}
