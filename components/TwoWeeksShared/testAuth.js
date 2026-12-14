export const TWOWEEKS_TEST_CODE = "000000";

export const TWOWEEKS_TEST_PHONES = Object.freeze([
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

export function normalizeTestPhone(value = "") {
  let digits = String(value || "").replace(/[^0-9]/g, "");

  if (digits.startsWith("8210") && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  }

  if (digits.startsWith("82010") && digits.length >= 13) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("82") && digits.length >= 11 && !digits.startsWith("820")) {
    digits = `0${digits.slice(2)}`;
  }

  return digits;
}

// 테스트 번호 여부와 테스트 인증 활성화 여부를 분리합니다.
// 인증이 꺼져 있을 때 실제 인증기관으로 가상 번호를 보내지 않기 위한 식별자입니다.
export function isReservedTwoWeeksTestPhone(phone = "") {
  return TWOWEEKS_TEST_PHONES.includes(normalizeTestPhone(phone));
}

export function isTwoWeeksTestPhone(phone = "") {
  const enabled = process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_TWOWEEKS_USE_EMULATORS === "true" &&
    process.env.NEXT_PUBLIC_TWOWEEKS_ENABLE_TEST_AUTH === "true";
  return enabled && isReservedTwoWeeksTestPhone(phone);
}

export function buildTwoWeeksTestIdentityData({
  phone = "",
  name = "",
  gender = "",
  birthYear = "",
} = {}) {
  const year = /^\d{4}$/.test(String(birthYear || "")) ? String(birthYear) : "";

  return {
    verified: true,
    provider: "TEST_OTP",
    phone: normalizeTestPhone(phone),
    name: name || "",
    birth: year ? `${year}0101` : "",
    gender,
    carrier: "TEST",
    ci: `TEST_CI_${normalizeTestPhone(phone)}`,
    di: `TEST_DI_${normalizeTestPhone(phone)}`,
    testMode: true,
    verifiedAtClient: new Date().toISOString(),
  };
}
