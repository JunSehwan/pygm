import { normalizePhone } from "./helpers";

export const TWOWEEKS_IDENTITY_SOURCE = "twoweeks_register";
export const TWOWEEKS_DRAFT_KEY = "twoweeks_register_draft_v1";
export const TWOWEEKS_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function safeSetStorage(storage, key, value) {
  try {
    storage?.setItem(key, value);
  } catch {
    // storage 사용 불가 환경에서는 무시
  }
}

export function safeGetStorage(storage, key) {
  try {
    return storage?.getItem(key) || "";
  } catch {
    return "";
  }
}

export function safeRemoveStorage(storage, key) {
  try {
    storage?.removeItem(key);
  } catch {
    // storage 사용 불가 환경에서는 무시
  }
}

export function normalizeBirthDate(value = "") {
  return String(value || "").replace(/[^0-9]/g, "").slice(0, 8);
}

export function birthYearFromIdentityBirth(value = "") {
  const birth = normalizeBirthDate(value);
  if (birth.length < 4) return "";
  return birth.slice(0, 4);
}

export function normalizeGender(value = "") {
  const raw = String(value || "").trim();
  const lower = raw.toLowerCase();

  if (["1", "3", "m", "male", "man", "남", "남자", "남성"].includes(lower) || raw === "남" || raw === "남자" || raw === "남성") {
    return "male";
  }

  if (["2", "4", "f", "female", "woman", "여", "여자", "여성"].includes(lower) || raw === "여" || raw === "여자" || raw === "여성") {
    return "female";
  }

  return "";
}

export function buildIdentityData(payload = {}, fallbackPhone = "") {
  if (!payload?.verified) {
    return {
      verified: false,
      message: payload?.message || "본인인증 결과가 유효하지 않습니다.",
    };
  }

  const verifiedPhone = normalizePhone(payload?.phone || fallbackPhone || "");

  if (!verifiedPhone) {
    return {
      verified: false,
      message: "본인인증 결과에서 연락처를 확인하지 못했습니다.",
    };
  }

  return {
    verified: true,
    provider: payload?.provider || "PORTONE",
    phone: verifiedPhone,
    name: payload?.name || "",
    birth: normalizeBirthDate(payload?.birth || ""),
    gender: normalizeGender(payload?.gender || ""),
    carrier: payload?.carrier || "",
    identityVerificationId: payload?.identityVerificationId || "",
    ci: payload?.ci || "",
    di: payload?.di || "",
    verifiedAtClient: new Date().toISOString(),
  };
}

// Personal drafts are server-owned. Browser storage retains only region/time choices.
export { writeTwoWeeksDraft, readTwoWeeksDraft, clearTwoWeeksDraft } from "./registrationDraftClient";
