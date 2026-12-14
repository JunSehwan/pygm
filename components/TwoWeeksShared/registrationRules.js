// Register presentation and client validation. The server independently verifies real identity/age.
export const MALE_BIRTH_YEAR_MIN = 1987;
export const MALE_BIRTH_YEAR_MAX = 1999;
export const FEMALE_MIN_YEAR = 1900; // Dropdown covers adult birth years without a female recruitment-age cap.
export const MIN_ADULT_AGE = 18;
export const MIN_INTRO_LENGTH = 20;
export const MAX_INTRO_LENGTH = 80;
export const MIN_HEIGHT = 145;
export const MAX_HEIGHT = 200;
export function eligibleBirthYears(gender, currentYear = new Date().getFullYear()) {
  const maxAdultYear = currentYear - MIN_ADULT_AGE;
  const max = gender === 'male' ? MALE_BIRTH_YEAR_MAX : maxAdultYear;
  const min = gender === 'male' ? MALE_BIRTH_YEAR_MIN : FEMALE_MIN_YEAR;
  return Array.from({length:Math.max(0,max-min+1)},(_,i)=>max-i);
}
export function birthYearError(gender, birthYear, currentYear = new Date().getFullYear()) {
 const year = Number(birthYear);
 if (!Number.isInteger(year) || !year) return '출생연도를 선택해주세요.';
 if (gender === 'male' && (year < MALE_BIRTH_YEAR_MIN || year > MALE_BIRTH_YEAR_MAX))
   return `남성은 ${MALE_BIRTH_YEAR_MIN}~${MALE_BIRTH_YEAR_MAX}년생만 신청할 수 있습니다.`;
 if (gender === 'female' && (year < FEMALE_MIN_YEAR || year > currentYear - MIN_ADULT_AGE))
   return '여성은 연령 상한이 없으며 성인만 신청할 수 있습니다. 출생연도를 확인해주세요.';
 return '';
}
export const introCharacterCount = text => Array.from(String(text||'').trim()).length;
